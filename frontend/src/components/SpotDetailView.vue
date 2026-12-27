<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Spot } from '../api/types';
import { useDiaryStore } from '../stores/diary';
import { useTripStore } from '../stores/trip';
import { isGuestVisible } from '../utils/guestVisibility';
import { imageDisplayUrl } from '../utils/imageDisplayUrl';
import { formatTravelDuration } from '../utils/travelDuration';
import type { SpotAccommodationDistanceInfo } from '../utils/spotAccommodationDistance';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import AppIcon from './AppIcon.vue';
import CategoryBadge from './CategoryBadge.vue';
import EditButton from './EditButton.vue';
import PendingSyncBadge from './PendingSyncBadge.vue';
import SpotLocationBadge from './SpotLocationBadge.vue';
import SpotVeganBadge from './SpotVeganBadge.vue';
import SpotWheelchairBadge from './SpotWheelchairBadge.vue';
import SpotDoneStatus from './SpotDoneStatus.vue';
import SocialRow from './SocialRow.vue';
import Comments, { type CommentItem } from './Comments.vue';
import MapsAppPicker from './MapsAppPicker.vue';
import RichTextDisplay from './RichTextDisplay.vue';
import SpotDetails from './SpotDetails.vue';
import EntityRemindersControl from './EntityRemindersControl.vue';
import FileAttachments from './FileAttachments.vue';
import LinkedDiaryPills from './LinkedDiaryPills.vue';
import Accordion from './primitives/Accordion.vue';
import Badge from './primitives/Badge.vue';
import Button from './primitives/Button.vue';
import IconButton from './primitives/IconButton.vue';
import { GUEST_VISIBILITY_BADGE_LABEL } from '../utils/guestVisibility';

const props = withDefaults(
  defineProps<{
    spot: Spot;
    creatorLabel: string | null;
    payerLabel?: string | null;
    hasMultipleMembers?: boolean;
    likeCount: number;
    liked: boolean;
    comments: CommentItem[];
    scheduledDate: string | null;
    accommodationDistance?: SpotAccommodationDistanceInfo | null;
    layoverMinutes?: number | null;
    headingTag?: 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
    readOnly?: boolean;
    canManageGuestVisibility?: boolean;
    highlightedFields?: string[];
  }>(),
  {
    payerLabel: null,
    hasMultipleMembers: false,
    accommodationDistance: null,
    layoverMinutes: null,
    headingTag: 'h2',
    readOnly: false,
    canManageGuestVisibility: false,
    highlightedFields: () => [],
  }
);

const emit = defineEmits<{
  (e: 'edit', spot: Spot): void;
  (e: 'toggle-like'): void;
  (e: 'submit-comment', content: string): void;
  (e: 'remove-comment', id: number): void;
  (e: 'update-comment', id: number, content: string): void;
  (e: 'toggle-comment-like', id: number): void;
  (e: 'show-on-map'): void;
  (e: 'update-note', note: string): void;
  (e: 'toggle-guest-visibility', spot: Spot): void;
}>();

const diaryStore = useDiaryStore();
const tripStore = useTripStore();
const showComments = ref(false);

function isFieldHighlighted(field: string): boolean {
  return props.highlightedFields.includes(field);
}

watch(
  () => props.highlightedFields,
  (fields) => {
    if (fields.includes('comments')) {
      showComments.value = true;
    }
  },
  { immediate: true }
);

const isAccommodation = computed(() => props.spot.category === 'Unterkunft');
const hasCoordinates = computed(() => props.spot.lat != null && props.spot.lng != null);
const showRegularSpotReminders = computed(
  () =>
    !isAccommodation.value &&
    props.spot.id > 0 &&
    props.spot.trip_id > 0 &&
    (props.spot.dates?.some((entry) => !entry.done) ?? false)
);

const linkedDiaryEntries = computed(() =>
  diaryStore.entries.filter(
    (entry) =>
      !entry.is_draft &&
      (entry.spot_ids ?? []).includes(props.spot.id) &&
      (!tripStore.guestPreview || isGuestVisible(entry.guest_visible))
  )
);
</script>

<template>
  <article class="spot-detail-view">
    <div
      v-if="spot.image_url"
      class="spot-detail-hero"
      :class="{
        'detail-field-highlight detail-field-highlight--inset': isFieldHighlighted('image'),
      }"
    >
      <img :src="imageDisplayUrl(spot.image_url)" :alt="spot.title" class="spot-detail-hero-img" />
    </div>

    <header class="spot-detail-header">
      <div class="spot-detail-heading-group">
        <div class="spot-detail-header-top">
          <div class="spot-detail-title-group">
            <component
              :is="headingTag"
              class="spot-detail-title"
              :class="{
                'detail-field-highlight detail-field-highlight--inline':
                  isFieldHighlighted('title'),
              }"
              :title="spot.title"
            >
              {{ spot.title }}
            </component>
            <CategoryBadge
              :category="spot.category"
              :icon-only="false"
              :class="{
                'detail-field-highlight detail-field-highlight--inline':
                  isFieldHighlighted('category'),
              }"
            />
            <SpotVeganBadge
              v-if="spot.vegan"
              :vegan="spot.vegan"
              :class="{
                'detail-field-highlight detail-field-highlight--inline':
                  isFieldHighlighted('attributes'),
              }"
            />
            <SpotWheelchairBadge
              v-if="spot.wheelchair"
              :wheelchair="spot.wheelchair"
              :class="{
                'detail-field-highlight detail-field-highlight--inline':
                  isFieldHighlighted('attributes'),
              }"
            />
            <SpotLocationBadge
              v-if="!readOnly && !hasCoordinates"
              :spot="spot"
              :expanded="true"
              @edit="emit('edit', spot)"
            />
            <Badge
              v-if="canManageGuestVisibility && spot.guest_visible"
              variant="primary"
              size="sm"
              class="guest-visibility-badge"
              :class="{
                'detail-field-highlight detail-field-highlight--inline':
                  isFieldHighlighted('guest_visible'),
              }"
              :title="GUEST_VISIBILITY_BADGE_LABEL"
            >
              <AppIcon :icon="ACTION_ICONS.guestVisible" :size="12" group="actions" />
              <span>{{ GUEST_VISIBILITY_BADGE_LABEL }}</span>
            </Badge>
            <PendingSyncBadge v-if="spot._pending" />
          </div>

          <div v-if="!readOnly" class="spot-detail-header-actions">
            <IconButton
              v-if="canManageGuestVisibility"
              size="md"
              shape="squircle"
              variant="ghost"
              :icon="spot.guest_visible ? ACTION_ICONS.guestVisible : ACTION_ICONS.guestHidden"
              :title="
                spot.guest_visible
                  ? 'Für Gäste sichtbar – klicken zum Ausblenden'
                  : 'Nur Reisegruppe – klicken um für Gäste freizugeben'
              "
              :aria-label="
                spot.guest_visible
                  ? `${spot.title}: für Gäste ausblenden`
                  : `${spot.title}: für Gäste sichtbar machen`
              "
              :aria-pressed="Boolean(spot.guest_visible)"
              class="guest-visibility-toggle-btn"
              :class="{
                'is-guest-visible': Boolean(spot.guest_visible),
                'detail-field-highlight detail-field-highlight--inline':
                  isFieldHighlighted('guest_visible'),
              }"
              @click="emit('toggle-guest-visibility', spot)"
            />
            <EditButton
              size="md"
              shape="squircle"
              variant="ghost"
              class="spot-edit-btn"
              @click="emit('edit', spot)"
            />
          </div>
        </div>

        <div v-if="creatorLabel || layoverMinutes != null" class="spot-detail-meta-row">
          <span v-if="creatorLabel" class="spot-detail-author">Von {{ creatorLabel }}</span>
          <Badge
            v-if="layoverMinutes != null"
            variant="default"
            size="sm"
            class="spot-layover-badge"
            :title="`Umsteigezeit an dieser Station: ${formatTravelDuration(layoverMinutes)}`"
          >
            <AppIcon :icon="ACTION_ICONS.duration" :size="12" group="actions" />
            <span class="spot-layover-text"
              >{{ formatTravelDuration(layoverMinutes) }} Umstieg</span
            >
          </Badge>
        </div>
      </div>

      <div class="spot-detail-header-controls">
        <div
          v-if="!isAccommodation"
          class="spot-detail-status"
          :class="{
            'detail-field-highlight detail-field-highlight--inline':
              isFieldHighlighted('date') || isFieldHighlighted('done'),
          }"
        >
          <SpotDoneStatus
            :spot="spot"
            :scheduled-date="scheduledDate"
            :expanded="true"
            :read-only="readOnly"
          />
          <EntityRemindersControl
            v-if="showRegularSpotReminders"
            size="md"
            :trip-id="spot.trip_id"
            domain="spots"
            :entity-id="spot.id"
            :has-time="false"
            :has-date="true"
          />
        </div>

        <SocialRow
          :readonly="false"
          :like-count="likeCount"
          :liked="liked"
          :comment-count="comments.length"
          :comments-open="showComments"
          @toggle-like="emit('toggle-like')"
          @toggle-comments="showComments = !showComments"
        />
      </div>
    </header>

    <Accordion
      class="spot-detail-comments-accordion"
      :class="{ 'detail-field-highlight': isFieldHighlighted('comments') }"
      :expanded="showComments"
    >
      <Comments
        :comments="comments"
        @submit="(content) => emit('submit-comment', content)"
        @remove="(id) => emit('remove-comment', id)"
        @update="(id, content) => emit('update-comment', id, content)"
        @toggle-like="(id) => emit('toggle-comment-like', id)"
      />
    </Accordion>

    <div
      v-if="hasCoordinates"
      class="map-actions"
      :class="{
        'detail-field-highlight detail-field-highlight--inline': isFieldHighlighted('location'),
      }"
    >
      <Button
        variant="tonal"
        size="sm"
        class="show-on-map-btn"
        aria-label="Auf Karte anzeigen"
        title="Auf Karte anzeigen"
        @click="emit('show-on-map')"
      >
        <AppIcon :icon="FORM_FIELD_ICONS.maps" :size="14" group="formFields" />
        <span class="btn-label">Auf Karte anzeigen</span>
      </Button>
      <MapsAppPicker
        :lat="spot.lat!"
        :lng="spot.lng!"
        :title="spot.title"
        :maps-link="spot.maps_link"
      />
    </div>
    <div
      v-else-if="!readOnly"
      class="map-actions map-actions--missing"
      :class="{
        'detail-field-highlight detail-field-highlight--inline': isFieldHighlighted('location'),
      }"
    >
      <Button
        variant="tonal"
        size="sm"
        class="set-location-btn"
        aria-label="Standort festlegen"
        title="Standort jetzt im Bearbeiten-Dialog festlegen"
        @click="emit('edit', spot)"
      >
        <AppIcon
          :icon="ACTION_ICONS.mapPinExclamation"
          :size="14"
          group="actions"
          class="map-action-warning-icon"
        />
        <span class="btn-label">Standort festlegen</span>
      </Button>
    </div>

    <div
      v-if="spot.note"
      class="spot-detail-note-wrap"
      :class="{ 'detail-field-highlight': isFieldHighlighted('note') }"
    >
      <RichTextDisplay
        class="spot-detail-note"
        :content="spot.note"
        :format="spot.note_format"
        :interactive="!readOnly"
        @update:content="(html) => !readOnly && emit('update-note', html)"
      />
    </div>

    <SpotDetails
      :spot="spot"
      :is-accommodation="isAccommodation"
      :payer-label="payerLabel"
      :has-multiple-members="hasMultipleMembers"
      :accommodation-distance="accommodationDistance"
      :hide-sensitive-fields="readOnly"
      :highlighted-fields="highlightedFields"
    />

    <FileAttachments
      v-if="!readOnly"
      class="spot-detail-attachments"
      :class="{ 'detail-field-highlight': isFieldHighlighted('attachments') }"
      domain="spots"
      :entity-id="spot.id"
      :editable="false"
    />

    <LinkedDiaryPills
      v-if="linkedDiaryEntries.length"
      :class="{
        'detail-field-highlight detail-field-highlight--inline': isFieldHighlighted('diary'),
      }"
      :entries="linkedDiaryEntries"
    />
  </article>
</template>

<style scoped lang="scss">
.spot-detail-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-lg);
  padding: var(--space-lg) 0 0;
  min-width: 0;
}

.spot-detail-hero {
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  overflow: hidden;
  border: 1px solid var(--color-border);
  background: var(--color-surface-sunken);
}

.spot-detail-hero-img {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  max-height: 220px;
  object-fit: cover;
}

.spot-detail-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  padding-bottom: var(--space-lg);
  @include divider-engraved('bottom');
}

.spot-detail-heading-group {
  --spot-meta-row-height: 1.25rem;

  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  min-width: 0;
}

.spot-detail-header-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-sm);
  min-width: 0;
}

.spot-detail-title-group {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
  padding-top: var(--space-1);
}

.spot-detail-title-group :deep(.category-badge) {
  max-width: 100%;
}

.spot-detail-title {
  margin: 0;
  min-width: 0;
  max-width: 100%;
  font-size: var(--font-size-lg);
  font-weight: 700;
  line-height: var(--line-height-snug);
  color: var(--color-text);
  overflow-wrap: break-word;
}

.spot-detail-header-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

.spot-edit-btn {
  flex-shrink: 0;
}

.spot-detail-meta-row {
  display: flex;
  align-items: safe center;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-md);
  min-width: 0;
  min-height: var(--spot-meta-row-height);
  font-size: var(--font-size-sm);
  line-height: var(--spot-meta-row-height);
  color: var(--color-text-muted);
}

.spot-detail-author {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.spot-layover-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  max-width: 100%;
}

.spot-layover-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.spot-detail-header-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-sm);
}

.spot-detail-header-controls > :deep(.social-row) {
  margin-left: auto;
}

.spot-detail-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-sm);
  min-width: 0;
}

.spot-detail-comments-accordion {
  margin-top: calc(-1 * var(--space-lg));
}

.spot-detail-comments-accordion.is-expanded {
  margin-top: 0;
}

.spot-detail-comments-accordion :deep(.comments) {
  margin-top: 0;
  padding-top: 0;
  padding-bottom: var(--space-lg);
  border-top: none;
  box-shadow: none;
  @include divider-engraved('bottom');
}

.map-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.map-action-warning-icon {
  color: var(--color-warning);
}

.spot-detail-note-wrap {
  min-width: 0;
}

.spot-detail-note {
  overflow-wrap: anywhere;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-text);
}
</style>
