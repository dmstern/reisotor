<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { PhotoLinkDomain, TripPhoto } from '../../api/types';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import type { IconDef } from '../../utils/icon';
import AppIcon from '../AppIcon.vue';

const props = withDefaults(
  defineProps<{
    photo: TripPhoto;
    selected?: boolean;
    selectionMode?: boolean;
    isGuestView?: boolean;
    currentUserId?: number;
    highlighted?: boolean;
    focused?: boolean;
    disabled?: boolean;
    disabledLabel?: string;
  }>(),
  {
    selected: false,
    selectionMode: false,
    isGuestView: false,
    currentUserId: undefined,
    highlighted: false,
    focused: false,
    disabled: false,
    disabledLabel: '',
  }
);

const emit = defineEmits<{
  (e: 'open', photo: TripPhoto): void;
  (e: 'toggle-select', photo: TripPhoto, shiftKey: boolean): void;
}>();

const imgFailed = ref(false);

watch(
  () => props.photo.thumb_url,
  () => {
    imgFailed.value = false;
  }
);

const showUploaderAvatar = computed(
  () =>
    !props.isGuestView &&
    props.photo.uploaded_by != null &&
    props.photo.uploaded_by !== props.currentUserId &&
    Boolean(props.photo.uploader_avatar)
);

const isOwnPhoto = computed(
  () =>
    !props.isGuestView &&
    props.photo.uploaded_by != null &&
    props.photo.uploaded_by === props.currentUserId
);

const downloadedBadgeLabel = computed(() =>
  isOwnPhoto.value ? 'Eigenes Foto' : 'Heruntergeladen'
);

const LINK_ICON_MAP: Record<PhotoLinkDomain, { icon: IconDef; label: string }> = {
  diary: { icon: SECTION_ICON_DEFS.diary, label: 'Tagebuch' },
  spots: { icon: SECTION_ICON_DEFS.map, label: 'Spot' },
  schedule: { icon: SECTION_ICON_DEFS.calendar, label: 'Termin' },
  notes: { icon: SECTION_ICON_DEFS.notes, label: 'Notiz' },
  ideas: { icon: SECTION_ICON_DEFS.excursions, label: 'Tour' },
};

const MAX_VISIBLE_LINK_ICONS = 3;

const distinctLinkBadges = computed(() => {
  const seen = new Set<PhotoLinkDomain>();
  const result: { domain: PhotoLinkDomain; icon: IconDef; label: string }[] = [];

  for (const link of props.photo.links) {
    if (seen.has(link.domain)) {
      continue;
    }

    seen.add(link.domain);
    const meta = LINK_ICON_MAP[link.domain];

    if (meta) {
      result.push({ domain: link.domain, icon: meta.icon, label: meta.label });
    }

    if (result.length >= MAX_VISIBLE_LINK_ICONS) {
      break;
    }
  }

  return result;
});

const photoAriaLabel = computed(() => {
  const name = props.photo.caption?.trim() || props.photo.original_name || 'Foto';

  if (props.disabled) {
    return props.disabledLabel ? `${name} (${props.disabledLabel})` : name;
  }

  return props.selectionMode
    ? `${name} ${props.selected ? 'abwählen' : 'auswählen'}`
    : `${name} öffnen`;
});

function onTileClick(event: MouseEvent) {
  if (props.disabled) {
    return;
  }

  if (props.selectionMode && !props.isGuestView) {
    emit('toggle-select', props.photo, event.shiftKey);
    return;
  }

  emit('open', props.photo);
}

function onSelectClick(event: MouseEvent) {
  event.stopPropagation();

  if (props.disabled) {
    return;
  }

  emit('toggle-select', props.photo, event.shiftKey);
}
</script>

<template>
  <article
    :id="`photo-${photo.id}`"
    class="photo-tile"
    :class="{
      'is-selected': selected,
      'is-selection-mode': selectionMode,
      'is-highlighted': highlighted,
      'is-focused': focused,
      'is-disabled': disabled,
    }"
  >
    <button
      type="button"
      class="photo-open-btn"
      :aria-label="photoAriaLabel"
      :disabled="disabled"
      @click="onTileClick"
    >
      <img
        v-if="!imgFailed"
        :src="photo.thumb_url"
        :alt="photo.caption || photo.original_name"
        class="photo-img"
        loading="lazy"
        decoding="async"
        @error="imgFailed = true"
      />
      <div v-else class="photo-fallback" aria-hidden="true">
        <AppIcon :icon="SECTION_ICON_DEFS.photos" :size="28" group="navigation" />
      </div>
    </button>

    <!-- Obere Aktions-/Badge-Zeile (links Auswahl-Checkbox, rechts Status-Pillen) -->
    <div class="tile-top-bar">
      <button
        v-if="!isGuestView && !disabled"
        type="button"
        class="select-btn"
        :class="{ 'is-checked': selected }"
        :aria-label="selected ? 'Foto abwählen' : 'Foto auswählen'"
        :aria-pressed="selected"
        @click="onSelectClick"
      >
        <AppIcon v-if="selected" :icon="ACTION_ICONS.check" :size="14" group="actions" />
      </button>

      <div class="status-badges">
        <span
          v-if="disabled && disabledLabel"
          class="status-pill status-pill--disabled"
          :title="disabledLabel"
        >
          <AppIcon :icon="ACTION_ICONS.check" :size="12" group="actions" />
          <span class="status-pill-text">{{ disabledLabel }}</span>
        </span>
        <span
          v-if="!isGuestView && photo.downloaded"
          class="status-pill status-pill--downloaded"
          :title="downloadedBadgeLabel"
          :aria-label="downloadedBadgeLabel"
        >
          <AppIcon :icon="ACTION_ICONS.done" :size="12" group="actions" />
          <span class="status-pill-text">{{ downloadedBadgeLabel }}</span>
        </span>
        <span
          v-if="!isGuestView && photo.guest_visible"
          class="status-pill status-pill--guest"
          title="Für Gäste sichtbar"
          aria-label="Für Gäste sichtbar"
        >
          <AppIcon :icon="ACTION_ICONS.guestVisible" :size="12" group="actions" />
        </span>
      </div>
    </div>

    <!-- Unterer Scrim mit Meta- & Social-Indikatoren -->
    <div
      v-if="
        showUploaderAvatar ||
        distinctLinkBadges.length > 0 ||
        photo.date_source === 'upload' ||
        photo.like_count > 0 ||
        photo.comment_count > 0
      "
      class="tile-bottom-bar"
      aria-hidden="true"
    >
      <div class="bottom-left">
        <span
          v-if="showUploaderAvatar"
          class="uploader-avatar"
          :title="photo.uploader_username || ''"
        >
          {{ photo.uploader_avatar }}
        </span>
        <span
          v-for="badge in distinctLinkBadges"
          :key="badge.domain"
          class="meta-icon-pill"
          :title="badge.label"
        >
          <AppIcon :icon="badge.icon" :size="11" group="navigation" />
        </span>
        <span v-if="photo.date_source === 'upload'" class="upload-date-pill">Upload-Datum</span>
      </div>

      <div v-if="photo.like_count > 0 || photo.comment_count > 0" class="bottom-right">
        <span v-if="photo.like_count > 0" class="social-pill">
          <AppIcon :icon="ACTION_ICONS.liked" :size="11" group="actions" />
          {{ photo.like_count }}
        </span>
        <span v-if="photo.comment_count > 0" class="social-pill">
          <AppIcon :icon="ACTION_ICONS.comment" :size="11" group="actions" />
          {{ photo.comment_count }}
        </span>
      </div>
    </div>
  </article>
</template>

<style lang="scss" scoped>
.photo-tile {
  position: relative;
  aspect-ratio: 1 / 1;
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  overflow: hidden;
  background: var(--color-hover);
  border: 2px solid transparent;
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast),
    background-color var(--transition-fast);
}

.photo-tile.is-selected {
  border-color: var(--color-primary);
  background: var(--color-primary-tint);
}

.photo-tile.is-highlighted {
  border-color: var(--color-success);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-success) 35%, transparent);
}

.photo-tile.is-focused {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-primary) 35%, transparent);
}

.photo-tile.is-disabled {
  opacity: 0.62;
}

.photo-tile.is-disabled .photo-open-btn {
  cursor: not-allowed;
}

.status-pill--disabled {
  background: rgba(0, 0, 0, 0.72);
}

.photo-open-btn {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  box-shadow: none;
}

.photo-open-btn:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: -3px;
}

.photo-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform var(--transition-fast);
}

.photo-tile.is-selected .photo-img {
  transform: scale(0.9);
  border-radius: var(--radius-xs);
}

.photo-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-muted);
}

.tile-top-bar {
  position: absolute;
  top: var(--space-1-5);
  left: var(--space-1-5);
  right: var(--space-1-5);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-xs);
  pointer-events: none;
  z-index: 2;
}

.select-btn {
  width: 26px;
  height: 26px;
  border-radius: var(--radius-pill);
  border: 2px solid rgba(255, 255, 255, 0.92);
  background: rgba(0, 0, 0, 0.34);
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  cursor: pointer;
  pointer-events: auto;
  opacity: 0;
  transform: scale(0.92);
  transition:
    opacity var(--transition-fast),
    transform var(--transition-fast),
    background-color var(--transition-fast),
    border-color var(--transition-fast);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
}

.select-btn.is-checked {
  opacity: 1;
  transform: scale(1);
  background: var(--color-primary);
  border-color: var(--color-primary-contrast, #ffffff);
}

.photo-tile.is-selection-mode .select-btn,
.photo-tile:focus-within .select-btn {
  opacity: 1;
  transform: scale(1);
}

@include can-hover {
  .photo-tile:hover .select-btn {
    opacity: 1;
    transform: scale(1);
  }
}

.status-badges {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2xs);
  margin-left: auto;
  min-width: 0;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  border-radius: var(--radius-pill);
  font-size: 0.68rem;
  font-weight: 700;
  line-height: 1.2;
  color: #ffffff;
  background: rgba(0, 0, 0, 0.56);
  backdrop-filter: blur(6px);
  max-width: 100%;
}

.status-pill--downloaded {
  background: color-mix(in srgb, var(--color-success) 88%, rgba(0, 0, 0, 0.35));
}

.status-pill--guest {
  background: color-mix(
    in srgb,
    var(--color-warning-dark, var(--color-accent)) 85%,
    rgba(0, 0, 0, 0.35)
  );
}

.status-pill-text {
  display: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@include media-up('tablet-sm') {
  .status-pill-text {
    display: inline;
  }
}

.tile-bottom-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-xs);
  padding: var(--space-md) var(--space-1-5) var(--space-1-5);
  background: linear-gradient(to top, rgba(0, 0, 0, 0.62) 0%, transparent 100%);
  pointer-events: none;
  z-index: 2;
}

.bottom-left,
.bottom-right {
  display: flex;
  align-items: center;
  gap: 3px;
  min-width: 0;
  flex-wrap: wrap;
}

.uploader-avatar {
  font-size: 0.8rem;
  line-height: 1;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5));
}

.meta-icon-pill,
.upload-date-pill,
.social-pill {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 5px;
  border-radius: var(--radius-pill);
  font-size: 0.64rem;
  font-weight: 600;
  color: #ffffff;
  background: rgba(0, 0, 0, 0.42);
}

.upload-date-pill {
  opacity: 0.9;
}

@media (prefers-reduced-motion: reduce) {
  .photo-tile,
  .photo-img,
  .select-btn {
    transition: none;
  }
}
</style>
