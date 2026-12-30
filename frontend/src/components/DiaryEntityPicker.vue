<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Excursion, Spot } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useTripStore } from '../stores/trip';
import { useExcursionsStore } from '../stores/excursions';
import { useSpotsStore } from '../stores/spots';
import { useDiaryEntityLinks } from '../composables/useDiaryEntityLinks';
import { useToast } from '../composables/useToast';
import {
  addDismissedMismatchKeys,
  loadDismissedMismatchKeys,
  removeDismissedMismatchKeys,
} from '../utils/dismissedMismatchAlerts';
import { spotCategoryMeta } from '../utils/spotCategory';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { formatDate } from '../utils/dateFormat';
import AppIcon from './AppIcon.vue';
import Alert from './primitives/Alert.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import Checkbox from './primitives/Checkbox.vue';
import CollapsibleFieldset from './primitives/CollapsibleFieldset.vue';
import DropdownMenuItem from './primitives/DropdownMenuItem.vue';
import IconButton from './primitives/IconButton.vue';
import QuickRecommendationBar, {
  type QuickRecommendationItem,
} from './primitives/QuickRecommendationBar.vue';

const BADGE_ICON_SIZE = 13;
const SPOT_ICON_SIZE = 14;
const DISMISS_TOAST_DURATION_MS = 8000;

const props = defineProps<{
  date: string;
}>();

const excursionIds = defineModel<number[]>('excursionIds', { default: () => [] });
const spotIds = defineModel<number[]>('spotIds', { default: () => [] });
const moveSpotIds = defineModel<number[]>('moveSpotIds', { default: () => [] });

const auth = useAuthStore();
const tripStore = useTripStore();
const excursionsStore = useExcursionsStore();
const spotsStore = useSpotsStore();
const links = useDiaryEntityLinks();
const { showToast } = useToast();

const showExcursionPicker = ref(excursionIds.value.length > 0);
const showSpotPicker = ref(spotIds.value.length > 0);
const dismissedKeys = ref<Set<string>>(new Set());
const initialLinkedKeys = ref<Set<string>>(new Set());
const dismissedMismatchKeys = ref<Set<string>>(loadDismissedMismatchKeys(auth.user?.id));

function mismatchCaseKey(kind: 'ex' | 'spot', id: number): string {
  return `diary-link:${tripStore.currentTripId ?? 0}:${props.date}|${kind}:${id}`;
}

function captureInitialLinks() {
  const keys = new Set<string>();

  for (const id of excursionIds.value) {
    keys.add(`idea:${id}`);
  }

  for (const id of spotIds.value) {
    keys.add(`spot:${id}`);
  }

  initialLinkedKeys.value = keys;
}

captureInitialLinks();

watch(
  () => props.date,
  () => {
    dismissedKeys.value = new Set();
    dismissedMismatchKeys.value = loadDismissedMismatchKeys(auth.user?.id);
    captureInitialLinks();
  }
);

// Wenn initial IDs vorhanden sind (z. B. beim Bearbeiten), Fieldsets automatisch öffnen
watch(
  () => excursionIds.value.length,
  (len) => {
    if (len > 0) {
      showExcursionPicker.value = true;
    }
  }
);
watch(
  () => spotIds.value.length,
  (len) => {
    if (len > 0) {
      showSpotPicker.value = true;
    }
  }
);
watch(
  () => spotIds.value,
  (currentSpotIds) => {
    if (moveSpotIds.value.some((id) => !currentSpotIds.includes(id))) {
      moveSpotIds.value = moveSpotIds.value.filter((id) => currentSpotIds.includes(id));
    }
  }
);

const excursions = computed(() => links.pickerExcursions(props.date));
const spots = computed(() => links.pickerSpots(props.date));

const quickRecommendationItems = computed<QuickRecommendationItem[]>(() => {
  if (!props.date) {
    return [];
  }

  const items: QuickRecommendationItem[] = [];

  for (const ex of excursionsStore.excursions) {
    if (ex.date !== props.date) {
      continue;
    }

    const key = `idea:${ex.id}`;

    if (initialLinkedKeys.value.has(key) || dismissedKeys.value.has(key)) {
      continue;
    }

    items.push({
      key,
      label: ex.title,
      reason: 'Geplant am Tag',
      icon: SECTION_ICON_DEFS.excursions,
      iconGroup: 'navigation',
      accepted: excursionIds.value.includes(ex.id),
    });
  }

  for (const spot of spotsStore.spots) {
    if (!links.spotAlreadyPlanned(spot.id, props.date)) {
      continue;
    }

    const key = `spot:${spot.id}`;

    if (initialLinkedKeys.value.has(key) || dismissedKeys.value.has(key)) {
      continue;
    }

    items.push({
      key,
      label: spot.title,
      reason: 'Geplant am Tag',
      icon: spotCategoryMeta(spot.category).tabler,
      iconGroup: 'categories',
      accepted: spotIds.value.includes(spot.id),
    });
  }

  return items;
});

function toggleQuickRecommendation(key: string) {
  const [kind, rawId] = key.split(':');
  const id = Number(rawId);

  if (kind === 'idea') {
    excursionIds.value = toggleId(excursionIds.value, id, !excursionIds.value.includes(id));
  } else if (kind === 'spot') {
    spotIds.value = toggleId(spotIds.value, id, !spotIds.value.includes(id));
  }
}

function dismissQuickRecommendation(key: string) {
  const next = new Set(dismissedKeys.value);
  next.add(key);
  dismissedKeys.value = next;
  const [kind, rawId] = key.split(':');
  const id = Number(rawId);

  if (kind === 'idea') {
    excursionIds.value = toggleId(excursionIds.value, id, false);
  } else if (kind === 'spot') {
    spotIds.value = toggleId(spotIds.value, id, false);
  }
}

function acceptAllQuickRecommendations() {
  for (const item of quickRecommendationItems.value) {
    if (item.accepted) {
      continue;
    }

    const [kind, rawId] = item.key.split(':');
    const id = Number(rawId);

    if (kind === 'idea') {
      excursionIds.value = toggleId(excursionIds.value, id, true);
    } else if (kind === 'spot') {
      spotIds.value = toggleId(spotIds.value, id, true);
    }
  }
}

function formatSpotScheduled(spotId: number): string {
  const dates = links.getSpotScheduledDates(spotId);

  if (dates.length === 1) {
    return `Geplant am ${formatDate(dates[0])}`;
  }

  if (dates.length === 2) {
    return `Geplant (${formatDate(dates[0], { includeYear: false })}, ${formatDate(dates[1], { includeYear: false })})`;
  }

  if (dates.length > 2) {
    return `Geplant (${formatDate(dates[0], { includeYear: false })}, ${formatDate(dates[1], { includeYear: false })}, +${dates.length - 2})`;
  }

  return '';
}

function formatSpotScheduledFull(spotId: number): string {
  const dates = links.getSpotScheduledDates(spotId);

  if (dates.length === 1) {
    return `Geplant am ${formatDate(dates[0])}`;
  }

  if (dates.length > 1) {
    return `Geplant (${dates.map((entryDate) => formatDate(entryDate, { includeYear: false })).join(', ')})`;
  }

  return '';
}

const mismatchedExcursions = computed(() => {
  if (!props.date) {
    return [];
  }

  return excursionIds.value
    .map((id) => excursionsStore.excursions.find((e) => e.id === id))
    .filter((e): e is Excursion => !!e && links.excursionDateMismatch(e, props.date));
});

const mismatchedSpots = computed(() => {
  if (!props.date) {
    return [];
  }

  return spotIds.value
    .map((id) => spotsStore.spots.find((spot) => spot.id === id))
    .filter((spot): spot is Spot => !!spot && links.spotDateMismatch(spot.id, props.date));
});

const visibleMismatchedExcursions = computed(() =>
  mismatchedExcursions.value.filter(
    (ex) => !dismissedMismatchKeys.value.has(mismatchCaseKey('ex', ex.id))
  )
);

const visibleMismatchedSpots = computed(() =>
  mismatchedSpots.value.filter(
    (spot) => !dismissedMismatchKeys.value.has(mismatchCaseKey('spot', spot.id))
  )
);

const hasDateMismatch = computed(() => {
  return visibleMismatchedExcursions.value.length > 0 || visibleMismatchedSpots.value.length > 0;
});

const visibleMismatchCount = computed(
  () => visibleMismatchedExcursions.value.length + visibleMismatchedSpots.value.length
);

function unselectMismatchedExcursion(excursionId: number) {
  excursionIds.value = toggleId(excursionIds.value, excursionId, false);
}

function unselectMismatchedSpot(spotId: number) {
  spotIds.value = toggleId(spotIds.value, spotId, false);
}

function unselectAllMismatched() {
  const removeExIds = new Set(visibleMismatchedExcursions.value.map((ex) => ex.id));
  const removeSpotIds = new Set(visibleMismatchedSpots.value.map((spot) => spot.id));

  if (removeExIds.size > 0) {
    excursionIds.value = excursionIds.value.filter((id) => !removeExIds.has(id));
  }

  if (removeSpotIds.size > 0) {
    spotIds.value = spotIds.value.filter((id) => !removeSpotIds.has(id));
  }
}

function handleDismissMismatchAlert() {
  const keysToDismiss = [
    ...visibleMismatchedExcursions.value.map((ex) => mismatchCaseKey('ex', ex.id)),
    ...visibleMismatchedSpots.value.map((spot) => mismatchCaseKey('spot', spot.id)),
  ];

  if (keysToDismiss.length === 0) {
    return;
  }

  dismissedMismatchKeys.value = addDismissedMismatchKeys(keysToDismiss, auth.user?.id);
  showToast({
    message: 'Datums-Hinweis für diese Zuordnung ausgeblendet.',
    type: 'info',
    duration: DISMISS_TOAST_DURATION_MS,
    action: {
      label: 'Wieder anzeigen',
      onClick: () => {
        dismissedMismatchKeys.value = removeDismissedMismatchKeys(keysToDismiss, auth.user?.id);
      },
    },
  });
}

function toggleId(list: number[], id: number, checked: boolean): number[] {
  if (checked) {
    return list.includes(id) ? list : [...list, id];
  }

  return list.filter((item) => item !== id);
}
</script>

<template>
  <div class="diary-entity-pickers">
    <QuickRecommendationBar
      v-if="quickRecommendationItems.length > 0"
      title="Empfehlungen für diesen Tag"
      :items="quickRecommendationItems"
      @toggle="toggleQuickRecommendation"
      @dismiss="dismissQuickRecommendation"
      @accept-all="acceptAllQuickRecommendations"
    />

    <CollapsibleFieldset
      v-if="excursionsStore.excursions.length"
      v-model="showExcursionPicker"
      label="Touren zuordnen"
      :count="excursionIds.length ? `(${excursionIds.length} ausgewählt)` : undefined"
      :icon="SECTION_ICON_DEFS.excursions"
      icon-group="navigation"
    >
      <div class="diary-picker-list">
        <DropdownMenuItem
          v-for="ex in excursions"
          :key="ex.id"
          multiselect
          :input-id="`diary-excursion-${ex.id}`"
          :checked="excursionIds.includes(ex.id)"
          :active="excursionIds.includes(ex.id)"
          :value="ex.id"
          :label="ex.title"
          class="excursion-option"
          @update:checked="excursionIds = toggleId(excursionIds, ex.id, $event)"
        >
          <template v-if="ex.date === date || links.excursionDateMismatch(ex, date)" #trailing>
            <Badge
              v-if="ex.date === date"
              variant="primary"
              size="sm"
              class="excursion-option-badge recommended"
            >
              <AppIcon :icon="ACTION_ICONS.recommended" :size="BADGE_ICON_SIZE" group="actions" />
              Empfohlen – an diesem Tag geplant
            </Badge>
            <Badge
              v-else-if="links.excursionDateMismatch(ex, date)"
              variant="warning"
              size="sm"
              class="excursion-option-badge warning"
            >
              <AppIcon :icon="ACTION_ICONS.warning" :size="BADGE_ICON_SIZE" group="actions" />
              Geplant am {{ formatDate(ex.date!) }}
            </Badge>
          </template>
        </DropdownMenuItem>
      </div>
    </CollapsibleFieldset>

    <CollapsibleFieldset
      v-if="spotsStore.spots.length"
      v-model="showSpotPicker"
      label="Spots zuordnen"
      :count="spotIds.length ? `(${spotIds.length} ausgewählt)` : undefined"
      :icon="FORM_FIELD_ICONS.location"
      icon-group="formFields"
    >
      <div class="diary-picker-list">
        <DropdownMenuItem
          v-for="spot in spots"
          :key="spot.id"
          multiselect
          :input-id="`diary-spot-${spot.id}`"
          :icon="spotCategoryMeta(spot.category).tabler"
          icon-group="categories"
          :icon-size="SPOT_ICON_SIZE"
          :checked="spotIds.includes(spot.id)"
          :active="spotIds.includes(spot.id)"
          :value="spot.id"
          :label="spot.title"
          class="excursion-option spot-option-item spot-option-btn"
          @update:checked="spotIds = toggleId(spotIds, spot.id, $event)"
        >
          <template
            v-if="links.spotAlreadyPlanned(spot.id, date) || links.spotDateMismatch(spot.id, date)"
            #trailing
          >
            <Badge
              v-if="links.spotAlreadyPlanned(spot.id, date)"
              variant="primary"
              size="sm"
              class="excursion-option-badge recommended"
            >
              <AppIcon :icon="ACTION_ICONS.recommended" :size="BADGE_ICON_SIZE" group="actions" />
              Empfohlen – an diesem Tag geplant
            </Badge>
            <Badge
              v-else-if="links.spotDateMismatch(spot.id, date)"
              variant="warning"
              size="sm"
              class="excursion-option-badge warning"
              :title="formatSpotScheduledFull(spot.id)"
            >
              <AppIcon :icon="ACTION_ICONS.warning" :size="BADGE_ICON_SIZE" group="actions" />
              {{ formatSpotScheduled(spot.id) }}
            </Badge>
          </template>
        </DropdownMenuItem>
      </div>
    </CollapsibleFieldset>

    <Alert
      v-if="hasDateMismatch"
      variant="warning"
      size="sm"
      :icon="ACTION_ICONS.warning"
      dismissible
      dismiss-label="Datums-Hinweis ausblenden"
      class="diary-mismatch-alert"
      data-testid="diary-date-mismatch-alert"
      @dismiss="handleDismissMismatchAlert"
    >
      <div class="mismatch-alert-content">
        <span class="mismatch-alert-header"
          >Folgende ausgewählte Elemente sind für andere Tage geplant:</span
        >
        <ul class="mismatch-list">
          <li v-for="ex in visibleMismatchedExcursions" :key="`ex-${ex.id}`">
            <div class="mismatch-item-row">
              <span>
                <strong>{{ ex.title }}</strong> (geplant am {{ formatDate(ex.date!) }})
              </span>
              <IconButton
                variant="ghost"
                size="xs"
                :icon="ACTION_ICONS.close"
                :title="`Zuordnung zu ${ex.title} aufheben`"
                :aria-label="`Zuordnung zu ${ex.title} aufheben`"
                class="mismatch-item-remove"
                @click="unselectMismatchedExcursion(ex.id)"
              />
            </div>
          </li>
          <li
            v-for="spot in visibleMismatchedSpots"
            :key="`spot-${spot.id}`"
            class="mismatch-spot-item"
          >
            <div class="mismatch-item-row">
              <div class="mismatch-spot-info">
                <strong>{{ spot.title }}</strong> ({{ formatSpotScheduledFull(spot.id) }})
              </div>
              <IconButton
                variant="ghost"
                size="xs"
                :icon="ACTION_ICONS.close"
                :title="`Zuordnung zu ${spot.title} aufheben`"
                :aria-label="`Zuordnung zu ${spot.title} aufheben`"
                class="mismatch-item-remove"
                @click="unselectMismatchedSpot(spot.id)"
              />
            </div>
            <!-- eslint-disable-next-line vuejs-accessibility/label-has-for -->
            <label :for="`diary-move-spot-${spot.id}`" class="mismatch-opt-in-label">
              <Checkbox
                :id="`diary-move-spot-${spot.id}`"
                :value="spot.id"
                v-model="moveSpotIds"
                size="sm"
              />
              <span class="mismatch-opt-in-text">
                Geplantes Datum im Reiseplan auf den {{ formatDate(date) }} verschieben
              </span>
            </label>
          </li>
        </ul>
        <div class="mismatch-alert-actions">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            :icon="ACTION_ICONS.close"
            @click="unselectAllMismatched"
          >
            {{
              visibleMismatchCount > 1
                ? `Alle ${visibleMismatchCount} Zuordnungen aufheben`
                : 'Zuordnung aufheben'
            }}
          </Button>
        </div>
      </div>
    </Alert>
  </div>
</template>

<style lang="scss" scoped>
.diary-entity-pickers {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  min-width: 0;
  max-width: 100%;
}

.diary-picker-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
}

.diary-mismatch-alert {
  margin: 0;
}

.mismatch-alert-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  font-size: var(--font-size-xs);
}

.mismatch-alert-header {
  font-weight: 600;
}

.mismatch-list {
  margin: 0;
  padding-left: var(--space-lg);
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.mismatch-spot-item {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
}

.mismatch-item-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs);
}

.mismatch-item-remove {
  flex-shrink: 0;
  color: inherit;
}

.mismatch-alert-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xs);
  margin-top: var(--space-2xs);
}

.mismatch-opt-in-label {
  display: inline-flex;
  align-items: center;
  gap: var(--space-sm);
  cursor: pointer;
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  user-select: none;
  margin-top: var(--space-2xs);
}

@include can-hover {
  .mismatch-opt-in-label:hover {
    color: var(--color-text);
  }
}

.mismatch-opt-in-text {
  line-height: var(--line-height-snug);
}
</style>
