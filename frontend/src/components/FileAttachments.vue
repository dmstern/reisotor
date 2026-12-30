<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { api } from '../api/client';
import type { Attachment, AttachmentDomain, PhotoLinkDomain, TripPhoto } from '../api/types';
import { compressImage, isHeicFile } from '../utils/imageCompression';
import { readAsDataUrl, isImageFile } from '../utils/fileUpload';
import Button from './primitives/Button.vue';
import Alert from './primitives/Alert.vue';
import CollapsibleFieldset from './primitives/CollapsibleFieldset.vue';
import FileDropZone from './primitives/FileDropZone.vue';
import PolaroidStack from './primitives/PolaroidStack.vue';
import AppIcon from './AppIcon.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useSpotsStore } from '../stores/spots';
import { useExcursionsStore } from '../stores/excursions';
import { useScheduleStore } from '../stores/schedule';
import { usePhotosStore } from '../stores/photos';
import { expandDateRange, type PhotoRecommendContext } from '../utils/photoLinkRecommendations';
import { useAccountTierModal } from '../composables/useAccountTierModal';
import AttachmentPreviewModal from './AttachmentPreviewModal.vue';
import AttachmentThumbnails from './AttachmentThumbnails.vue';
import TripPhotoPickerModal from './photos/TripPhotoPickerModal.vue';
import { useErrorNotifier } from '../composables/useErrorNotifier';

const PHOTO_LINK_DOMAINS: ReadonlySet<string> = new Set<PhotoLinkDomain>([
  'spots',
  'schedule',
  'notes',
  'ideas',
]);

function isPhotoLinkDomain(
  domain: AttachmentDomain
): domain is Extract<PhotoLinkDomain, AttachmentDomain> {
  return PHOTO_LINK_DOMAINS.has(domain);
}

const auth = useAuthStore();
const tripStore = useTripStore();
const spotsStore = useSpotsStore();
const excursionsStore = useExcursionsStore();
const scheduleStore = useScheduleStore();
const photosStore = usePhotosStore();
const { notifyError } = useErrorNotifier();

const emit = defineEmits<{
  (e: 'update:uploading', value: boolean): void;
}>();

// Wiederverwendbare Datei-Anhänge (Tickets/Dokumente) für Reise/Unterkunft/Notizen/Termine/Budget
// (siehe backend/src/routes/attachments.ts) – kapselt GET/POST/DELETE /attachments komplett, damit
// sie 1:1 per <FileAttachments domain="..." :entity-id="item.id" /> in mehrere Views eingebunden
// werden kann, analog zum uploadFiles()-Muster in DiaryView.vue (dort images-Array statt eigener
// Anhang-Tabelle, da Tagebuch-Bilder inline im Beitrag gerendert werden statt als Anhangsliste).
const props = withDefaults(
  defineProps<{
    domain: AttachmentDomain;
    entityId: number;
    /** Steuert, ob Hinzufügen/Löschen von Anhängen möglich ist - Standard AN, damit bestehende
     *  Einbindungen ohne diese Prop unverändert funktionieren. Detail-/Ansichts-Dialoge (kein
     *  Bearbeiten-Kontext, z. B. TravelDetailDialog.vue) setzen das explizit
     *  aus: Anhänge bleiben dort weiterhin sichtbar/herunterladbar, nur eben nicht änderbar - der
     *  Datei-Upload-Button gehört ins jeweilige Bearbeiten-Formular, nicht in die reine Ansicht. */
    editable?: boolean;
    /** Kompakte Badge-Ansicht für eingeklappte Spot-Karten: Zeigt anstelle des vollen
     *  Polaroid-Stapels ein dezentes Büroklammer-Badge mit der Anzahl der Anhänge. Klick auf das
     *  Badge öffnet direkt die Datei-Vorschau. */
    collapsed?: boolean;
    /** Ermöglicht das direkte Übergeben von Anhängen (z. B. für Unit-Tests oder Preloading) */
    initialAttachments?: Attachment[];
  }>(),
  { editable: true, collapsed: false }
);

const attachments = ref<Attachment[]>(props.initialAttachments ?? []);
const attachmentsOpen = ref(attachments.value.length > 0);
watch(
  () => attachments.value.length,
  (len) => {
    if (len > 0) {
      attachmentsOpen.value = true;
    }
  }
);
const uploading = ref(false);
const currentFile = ref(1);
const totalFiles = ref(0);
const currentFileName = ref('');
const progressPercent = ref(0);
let abortController: AbortController | null = null;

const error = ref('');
const previewOpen = ref(false);
const previewIndex = ref(0);
const showPhotoPicker = ref(false);
const linkingFromAlbum = ref(false);

const canPickFromAlbum = computed(
  () =>
    isPhotoLinkDomain(props.domain) &&
    !tripStore.isGuestView &&
    typeof tripStore.currentTripId === 'number' &&
    tripStore.currentTripId > 0
);

const photoRecommendContext = computed<PhotoRecommendContext | undefined>(() => {
  if (!isPhotoLinkDomain(props.domain)) {
    return undefined;
  }

  if (props.domain === 'spots') {
    const spot = spotsStore.spots.find((item) => item.id === props.entityId);

    if (!spot) {
      return undefined;
    }

    const dates = new Set((spot.dates ?? []).map((entry) => entry.date).filter(Boolean));

    for (const excursion of excursionsStore.excursions) {
      if (excursion.date && (excursion.spot_ids ?? []).includes(spot.id)) {
        dates.add(excursion.date);
      }
    }

    return { dates: [...dates], lat: spot.lat, lng: spot.lng };
  }

  if (props.domain === 'ideas') {
    const excursion = excursionsStore.excursions.find((item) => item.id === props.entityId);

    if (!excursion) {
      return undefined;
    }

    const firstSpot =
      excursion.spot_ids.length > 0
        ? spotsStore.spots.find((spot) => spot.id === excursion.spot_ids[0])
        : undefined;

    return {
      dates: excursion.date ? [excursion.date] : [],
      lat: firstSpot?.lat,
      lng: firstSpot?.lng,
    };
  }

  if (props.domain === 'schedule') {
    const item = scheduleStore.items.find((entry) => entry.id === props.entityId);

    if (!item) {
      return undefined;
    }

    const linkedSpot =
      item.spot_id != null ? spotsStore.spots.find((spot) => spot.id === item.spot_id) : undefined;
    const hasOwnCoords = typeof item.lat === 'number' && typeof item.lng === 'number';

    return {
      dates: expandDateRange(item.date, item.end_date),
      lat: hasOwnCoords ? item.lat : linkedSpot?.lat,
      lng: hasOwnCoords ? item.lng : linkedSpot?.lng,
    };
  }

  return undefined;
});

function setUploading(value: boolean) {
  uploading.value = value;
  emit('update:uploading', value);
}

function abortUpload() {
  if (abortController) {
    abortController.abort();
    abortController = null;
  }

  setUploading(false);
  currentFile.value = 1;
  totalFiles.value = 0;
  currentFileName.value = '';
  progressPercent.value = 0;
}

const badgeTooltip = computed(() => {
  const count = attachments.value.length;

  if (!count) {
    return '';
  }

  return `${count} ${count === 1 ? 'Anhang' : 'Anhänge'} (Klicken für Vorschau)`;
});

function openPreview(index?: number) {
  previewIndex.value = typeof index === 'number' ? index : 0;
  previewOpen.value = true;
}

async function load() {
  if (props.initialAttachments) {
    return;
  }

  if (tripStore.isGuestRole) {
    attachments.value = [];
    return;
  }

  if (!props.entityId || props.entityId <= 0 || Number.isNaN(props.entityId)) {
    return;
  }

  try {
    attachments.value = await api.get<Attachment[]>(
      `/attachments?domain=${props.domain}&entity_id=${props.entityId}`
    );
  } catch (err) {
    // Fehler beim Laden (z. B. Server kurzzeitig nicht erreichbar oder offline ohne Cache)
    // abfangen, um unhandledrejection zu verhindern (#527).
    console.debug(
      `[FileAttachments] Konnte Anhänge für ${props.domain}:${props.entityId} nicht laden:`,
      err
    );
  }
}

function onAttachmentsChanged(e: Event) {
  if (props.initialAttachments) {
    return;
  }

  const custom = e as CustomEvent<{ domain: string; entityId: number }>;

  if (
    custom.detail &&
    custom.detail.domain === props.domain &&
    custom.detail.entityId === props.entityId
  ) {
    load();
  }
}

onMounted(() => {
  load();

  if (typeof window !== 'undefined') {
    window.addEventListener('attachments-changed', onAttachmentsChanged);
  }
});

onUnmounted(() => {
  abortUpload();

  if (typeof window !== 'undefined') {
    window.removeEventListener('attachments-changed', onAttachmentsChanged);
  }
});

watch(
  () => props.collapsed,
  () => {
    load();
  }
);

function isAllowedAttachmentFile(file: File): boolean {
  return isImageFile(file) || file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

async function uploadFiles(rawFiles: File[]) {
  const files = rawFiles.filter(isAllowedAttachmentFile);

  if (!files.length) {
    if (rawFiles.length > 0) {
      error.value = 'Nur Bilder oder PDF-Dateien können angehängt werden.';
    }

    return;
  }

  abortController = new AbortController();
  totalFiles.value = files.length;
  currentFile.value = 1;
  currentFileName.value = files[0].name;
  progressPercent.value = 0;
  setUploading(true);
  error.value = '';

  try {
    for (let i = 0; i < files.length; i++) {
      if (abortController.signal.aborted) {
        break;
      }

      const file = files[i];
      currentFile.value = i + 1;
      currentFileName.value = file.name;
      progressPercent.value = Math.round((i / files.length) * 100);

      const data = isImageFile(file) ? await compressImage(file) : await readAsDataUrl(file);

      if (abortController.signal.aborted) {
        break;
      }

      progressPercent.value = Math.round(((i + 0.5) / files.length) * 100);

      const filename = isHeicFile(file) ? file.name.replace(/\.(heic|heif)$/i, '.jpg') : file.name;
      const created = await api.post<Attachment>(
        '/attachments',
        {
          domain: props.domain,
          entity_id: props.entityId,
          data,
          filename,
        },
        { signal: abortController.signal }
      );

      if (abortController.signal.aborted) {
        break;
      }

      attachments.value.push(created);
      progressPercent.value = Math.round(((i + 1) / files.length) * 100);
    }

    if (!abortController.signal.aborted && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('attachments-changed', {
          detail: { domain: props.domain, entityId: props.entityId },
        })
      );
    }
  } catch (err) {
    if (abortController?.signal.aborted) {
      return;
    }

    error.value = 'Datei-Upload fehlgeschlagen. Bitte erneut versuchen.';
    notifyError(err, {
      context: 'Datei-Anhang',
      componentInfo: `FileAttachments (${props.domain}:${props.entityId})`,
      silent: true,
    });
  } finally {
    setUploading(false);
    abortController = null;
  }
}

async function remove(attachment: Attachment) {
  if (!attachment) {
    return;
  }

  const previous = [...attachments.value];
  attachments.value = attachments.value.filter((a) => a.id !== attachment.id);

  try {
    await api.delete(`/attachments/${attachment.id}`);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('attachments-changed', {
          detail: { domain: props.domain, entityId: props.entityId },
        })
      );
    }
  } catch (err) {
    attachments.value = previous;
    error.value = 'Fehler beim Löschen des Anhangs.';
    notifyError(err, {
      context: 'Datei-Anhang',
      componentInfo: `FileAttachments (${props.domain}:${props.entityId})`,
      silent: true,
    });
  }
}

const { openAccountTierModal } = useAccountTierModal();

function handleRestrictedUpload() {
  openAccountTierModal('uploads');
}

async function onAlbumPhotosSelected(selected: TripPhoto[]) {
  if (!isPhotoLinkDomain(props.domain) || !tripStore.currentTripId || selected.length === 0) {
    return;
  }

  linkingFromAlbum.value = true;
  error.value = '';

  try {
    await photosStore.bulkLinkPhotos(
      tripStore.currentTripId,
      selected.map((photo) => photo.id),
      props.domain,
      props.entityId
    );
    await load();
  } catch (err) {
    error.value = 'Fotos konnten nicht zugeordnet werden.';
    notifyError(err, {
      context: 'Foto-Zuordnung',
      componentInfo: `FileAttachments (${props.domain}:${props.entityId})`,
      silent: true,
    });
  } finally {
    linkingFromAlbum.value = false;
  }
}
</script>

<template>
  <!-- Im reinen Ansichtsmodus (editable=false) ohne jeden Anhang komplett weglassen statt einer
       leeren "Anhänge"-Überschrift ohne Inhalt und ohne Möglichkeit, etwas hinzuzufügen. -->
  <div
    v-if="editable || attachments.length"
    class="file-attachments"
    :class="{ 'is-collapsed': collapsed }"
  >
    <!-- Im eingeklappten Ansichtsmodus (z. B. auf Spots): dezentes Büroklammer-Badge mit Anzahl -->
    <div v-if="collapsed && !editable" class="attachments-badge-wrap">
      <Button
        variant="overlay"
        shape="pill"
        size="xs"
        class="attachments-badge"
        :title="badgeTooltip"
        :aria-label="badgeTooltip"
        @click.stop="openPreview(0)"
      >
        <AppIcon :icon="ACTION_ICONS.attachment" :size="13" group="actions" />
        <span class="attachments-badge-count">{{ attachments.length }}</span>
      </Button>
    </div>

    <!-- Im regulären Ansichtsmodus: verspielter Polaroid-Stapel mit Büroklammer -->
    <template v-else>
      <template v-if="!editable">
        <h4 class="heading">Anhänge</h4>
        <div v-if="attachments.length" class="attachments-polaroid-wrap">
          <PolaroidStack :items="attachments" clipped @click="(idx) => openPreview(idx)" />
        </div>
      </template>
      <!-- Im Bearbeiten-Modus: einklappbares Fieldset, damit der Dialog nicht überladen wirkt -->
      <CollapsibleFieldset
        v-else
        label="Anhänge"
        :icon="ACTION_ICONS.attachment"
        :count="attachments.length || undefined"
        v-model="attachmentsOpen"
      >
        <!-- Thumbnails mit Direkt-Löschen-Badges -->
        <AttachmentThumbnails
          v-if="attachments.length"
          :items="attachments"
          :editable="editable"
          remove-title="Anhang löschen"
          remove-aria-label="Anhang löschen"
          @click="openPreview"
          @remove="(index) => remove(attachments[index])"
        />

        <FileDropZone
          accept="image/*,.heic,.heif,application/pdf"
          multiple
          :restricted="Boolean(auth.user?.restricted)"
          :uploading="uploading"
          :upload-current="currentFile"
          :upload-total="totalFiles"
          :upload-percent="progressPercent"
          :upload-filename="currentFileName"
          button-label="Datei hinzufügen"
          :button-icon="ACTION_ICONS.filePlus"
          drop-hint="Bilder oder PDFs hierher ziehen oder auswählen"
          input-aria-label="Datei auswählen"
          @select="uploadFiles"
          @cancel="abortUpload"
          @restricted-click="handleRestrictedUpload"
        >
          <template v-if="canPickFromAlbum" #actions>
            <Button
              type="button"
              variant="secondary"
              size="md"
              :icon="SECTION_ICON_DEFS.photos"
              icon-group="navigation"
              :disabled="linkingFromAlbum"
              @click="showPhotoPicker = true"
            >
              Aus Foto-Album
            </Button>
          </template>
        </FileDropZone>
        <Alert
          v-if="error"
          variant="danger"
          size="sm"
          reportable
          :description="error"
          error-context="Datei-Anhang"
          class="error"
        />
      </CollapsibleFieldset>
    </template>

    <AttachmentPreviewModal
      v-model="previewOpen"
      :attachments="attachments"
      :initial-index="previewIndex"
      :editable="!auth.user?.restricted"
      @remove="(index) => remove(attachments[index])"
    />

    <TripPhotoPickerModal
      v-if="canPickFromAlbum && tripStore.currentTripId"
      v-model="showPhotoPicker"
      :trip-id="tripStore.currentTripId"
      :multiple="true"
      :already-selected-urls="attachments.map((att) => att.url)"
      :recommend-context="photoRecommendContext"
      @select="onAlbumPhotosSelected"
    />
  </div>
</template>

<style lang="scss" scoped>
.file-attachments {
  margin-top: 0;
}

.attachments-badge-wrap {
  display: inline-flex;
}

.heading {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  margin: 0 0 var(--space-sm);
}

.attachments-polaroid-wrap {
  padding: var(--space-xs) 0 var(--space-1-5) var(--space-xs);
}

.file-input-hidden {
  display: none;
}

.hint {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  margin: 0;
}

.error {
  margin-top: var(--space-sm);
}

@include media-down('mobile') {
  :deep(.drop-actions) {
    flex-direction: column;
    align-items: stretch;
  }

  :deep(.drop-actions .btn) {
    width: 100%;
    justify-content: center;
  }
}
</style>
