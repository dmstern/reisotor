<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { DiaryEntry } from '../api/types';
import { useAuthStore } from '../stores/auth';
import { useDiaryStore } from '../stores/diary';
import { useTripStore } from '../stores/trip';
import { useToast } from '../composables/useToast';
import {
  addDismissedMismatchKeys,
  loadDismissedMismatchKeys,
  removeDismissedMismatchKeys,
} from '../utils/dismissedMismatchAlerts';
import { isDateInRanges, type DateRange } from '../utils/dateMismatch';
import { ACTION_ICONS } from '../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { formatDate } from '../utils/dateFormat';
import AppIcon from './AppIcon.vue';
import DateMismatchAlert, { type DateMismatchItem } from './DateMismatchAlert.vue';
import Badge from './primitives/Badge.vue';
import CollapsibleFieldset from './primitives/CollapsibleFieldset.vue';
import DropdownMenuItem from './primitives/DropdownMenuItem.vue';
import QuickRecommendationBar, {
  type QuickRecommendationItem,
} from './primitives/QuickRecommendationBar.vue';

const BADGE_ICON_SIZE = 13;
const DISMISS_TOAST_DURATION_MS = 8000;

const props = withDefaults(
  defineProps<{
    dates?: string[];
    allowedDateRanges?: DateRange[];
    idPrefix: string;
    showRecommendations?: boolean;
    showMismatchAlert?: boolean;
    mismatchScope?: string;
  }>(),
  {
    dates: () => [],
    allowedDateRanges: () => [],
    showRecommendations: true,
    showMismatchAlert: true,
    mismatchScope: '',
  }
);

const modelValue = defineModel<number[]>({ default: () => [] });

const auth = useAuthStore();
const diaryStore = useDiaryStore();
const tripStore = useTripStore();
const { showToast } = useToast();

const expanded = ref(modelValue.value.length > 0);
const initialLinkedIds = ref<Set<number>>(new Set(modelValue.value));
const dismissedRecIds = ref<Set<number>>(new Set());
const dismissedMismatchKeys = ref<Set<string>>(loadDismissedMismatchKeys(auth.user?.id));

onMounted(() => {
  if (!diaryStore.loaded) {
    void diaryStore.load();
  }
});

watch(
  () => modelValue.value.length,
  (length) => {
    if (length > 0) {
      expanded.value = true;
    }
  }
);

const normalizedDates = computed(() => {
  const validDates = new Set<string>();

  for (const dateValue of props.dates) {
    const trimmed = dateValue?.trim();

    if (trimmed) {
      validDates.add(trimmed);
    }
  }

  return Array.from(validDates).sort();
});

const normalizedDatesKey = computed(() => normalizedDates.value.join(','));
const referenceDateSet = computed(() => new Set(normalizedDates.value));

watch([normalizedDatesKey, () => props.mismatchScope], () => {
  dismissedRecIds.value = new Set();
  dismissedMismatchKeys.value = loadDismissedMismatchKeys(auth.user?.id);
  initialLinkedIds.value = new Set(modelValue.value);
});

watch(
  () => auth.user?.id,
  (userId) => {
    dismissedMismatchKeys.value = loadDismissedMismatchKeys(userId);
  }
);

function compareEntriesNewestFirst(first: DiaryEntry, second: DiaryEntry): number {
  if (first.date !== second.date) {
    return second.date.localeCompare(first.date);
  }

  return second.id - first.id;
}

const publishedEntries = computed(() => {
  const published = diaryStore.entries.filter((entry) => !entry.is_draft);
  const matching: DiaryEntry[] = [];
  const remaining: DiaryEntry[] = [];

  for (const entry of published) {
    if (referenceDateSet.value.has(entry.date)) {
      matching.push(entry);
    } else {
      remaining.push(entry);
    }
  }

  matching.sort(compareEntriesNewestFirst);
  remaining.sort(compareEntriesNewestFirst);
  return [...matching, ...remaining];
});

function isMatchingDate(entry: DiaryEntry): boolean {
  return referenceDateSet.value.has(entry.date);
}

function hasDateMismatch(entry: DiaryEntry): boolean {
  if (referenceDateSet.value.size === 0 || !entry.date) {
    return false;
  }

  if (referenceDateSet.value.has(entry.date)) {
    return false;
  }

  return !isDateInRanges(entry.date, props.allowedDateRanges);
}

function entryLabel(entry: DiaryEntry): string {
  return entry.title?.trim() || formatDate(entry.date);
}

function toggleEntry(entryId: number, checked: boolean) {
  if (checked) {
    if (!modelValue.value.includes(entryId)) {
      modelValue.value = [...modelValue.value, entryId];
    }

    return;
  }

  modelValue.value = modelValue.value.filter((id) => id !== entryId);
}

const quickRecommendationItems = computed<QuickRecommendationItem[]>(() => {
  if (!props.showRecommendations || normalizedDates.value.length === 0) {
    return [];
  }

  const items: QuickRecommendationItem[] = [];

  for (const entry of publishedEntries.value) {
    if (!isMatchingDate(entry)) {
      continue;
    }

    if (initialLinkedIds.value.has(entry.id) || dismissedRecIds.value.has(entry.id)) {
      continue;
    }

    items.push({
      key: String(entry.id),
      label: entryLabel(entry),
      reason: 'Gleicher Tag',
      icon: SECTION_ICON_DEFS.diary,
      iconGroup: 'navigation',
      accepted: modelValue.value.includes(entry.id),
    });
  }

  return items;
});

const recommendationTitle = computed(() =>
  normalizedDates.value.length > 1
    ? 'Empfehlungen für diese Termine'
    : 'Empfehlungen für diesen Tag'
);

function toggleQuickRecommendation(key: string) {
  const entryId = Number(key);
  toggleEntry(entryId, !modelValue.value.includes(entryId));
}

function dismissQuickRecommendation(key: string) {
  const entryId = Number(key);
  const next = new Set(dismissedRecIds.value);
  next.add(entryId);
  dismissedRecIds.value = next;
  toggleEntry(entryId, false);
}

function acceptAllQuickRecommendations() {
  for (const item of quickRecommendationItems.value) {
    if (item.accepted) {
      continue;
    }

    toggleEntry(Number(item.key), true);
  }
}

function mismatchCaseKey(entryId: number): string {
  const scope = props.mismatchScope || `${props.idPrefix}:${tripStore.currentTripId ?? 0}`;
  return `diary-entry-link:${scope}:${normalizedDatesKey.value}|diary:${entryId}`;
}

const mismatchedSelectedEntries = computed(() => {
  if (!props.showMismatchAlert || normalizedDates.value.length === 0) {
    return [];
  }

  const byId = new Map(publishedEntries.value.map((entry) => [entry.id, entry]));
  const result: DiaryEntry[] = [];

  for (const entryId of modelValue.value) {
    const entry = byId.get(entryId);

    if (entry && hasDateMismatch(entry)) {
      result.push(entry);
    }
  }

  return result;
});

const visibleMismatchedEntries = computed(() =>
  mismatchedSelectedEntries.value.filter(
    (entry) => !dismissedMismatchKeys.value.has(mismatchCaseKey(entry.id))
  )
);

const mismatchAlertHeader = computed(() =>
  normalizedDates.value.length > 1
    ? 'Folgende ausgewählte Tagebucheinträge passen nicht zu den Terminen:'
    : 'Folgende ausgewählte Tagebucheinträge stammen von anderen Tagen:'
);

const mismatchRemoveAllLabel = computed(() =>
  visibleMismatchedEntries.value.length > 1
    ? `Alle ${visibleMismatchedEntries.value.length} Zuordnungen aufheben`
    : 'Zuordnung aufheben'
);

const mismatchAlertItems = computed<DateMismatchItem[]>(() =>
  visibleMismatchedEntries.value.map((entry) => ({
    key: String(entry.id),
    label: entryLabel(entry),
    meta: `vom ${formatDate(entry.date)}`,
    removeLabel: `Zuordnung zu ${entryLabel(entry)} aufheben`,
  }))
);

function removeMismatchByKey(key: string) {
  toggleEntry(Number(key), false);
}

function unselectAllMismatched() {
  const removeIds = new Set(visibleMismatchedEntries.value.map((entry) => entry.id));

  if (removeIds.size === 0) {
    return;
  }

  modelValue.value = modelValue.value.filter((id) => !removeIds.has(id));
}

function handleDismissMismatchAlert() {
  const keysToDismiss = visibleMismatchedEntries.value.map((entry) => mismatchCaseKey(entry.id));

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
</script>

<template>
  <div v-if="publishedEntries.length" class="diary-entry-picker">
    <QuickRecommendationBar
      v-if="showRecommendations && quickRecommendationItems.length > 0"
      :title="recommendationTitle"
      :items="quickRecommendationItems"
      @toggle="toggleQuickRecommendation"
      @dismiss="dismissQuickRecommendation"
      @accept-all="acceptAllQuickRecommendations"
    />

    <CollapsibleFieldset
      v-model="expanded"
      label="Tagebucheinträge"
      :icon="SECTION_ICON_DEFS.diary"
      icon-group="navigation"
      :count="modelValue.length ? `(${modelValue.length} zugeordnet)` : undefined"
    >
      <div class="diary-picker-list">
        <DropdownMenuItem
          v-for="entry in publishedEntries"
          :key="entry.id"
          multiselect
          :input-id="`${idPrefix}-${entry.id}`"
          :checked="modelValue.includes(entry.id)"
          :active="modelValue.includes(entry.id)"
          :value="entry.id"
          :label="entryLabel(entry)"
          @update:checked="toggleEntry(entry.id, $event)"
        >
          <template #trailing>
            <Badge v-if="isMatchingDate(entry)" variant="primary" size="sm">
              <AppIcon :icon="ACTION_ICONS.recommended" :size="BADGE_ICON_SIZE" group="actions" />
              Empfohlen – gleicher Tag
            </Badge>
            <Badge
              v-else-if="hasDateMismatch(entry)"
              variant="warning"
              size="sm"
              :title="`Eintrag vom ${formatDate(entry.date)}`"
            >
              <AppIcon :icon="ACTION_ICONS.warning" :size="BADGE_ICON_SIZE" group="actions" />
              Vom {{ formatDate(entry.date) }}
            </Badge>
            <Badge v-else size="sm">
              {{ formatDate(entry.date) }}
            </Badge>
          </template>
        </DropdownMenuItem>
      </div>
    </CollapsibleFieldset>

    <DateMismatchAlert
      v-if="showMismatchAlert && visibleMismatchedEntries.length > 0"
      :header="mismatchAlertHeader"
      :items="mismatchAlertItems"
      :remove-all-label="mismatchRemoveAllLabel"
      data-testid="diary-entry-date-mismatch-alert"
      @remove="removeMismatchByKey"
      @remove-all="unselectAllMismatched"
      @dismiss="handleDismissMismatchAlert"
    />
  </div>
</template>

<style lang="scss" scoped>
.diary-entry-picker {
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
</style>
