<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type ComponentPublicInstance } from 'vue';
import type { Spot, SpotViewMode } from '../api/types';
import { useDrawersStore } from '../stores/drawers';
import { useDiaryStore } from '../stores/diary';
import { imageDisplayUrl } from '../utils/imageDisplayUrl';
import { spotCategoryMeta } from '../utils/spotCategory';
import CategoryChip from './CategoryChip.vue';
import EditButton from './EditButton.vue';
import RichTextDisplay from './RichTextDisplay.vue';
import Comments, { type CommentItem } from './Comments.vue';
import MapsAppPicker from './MapsAppPicker.vue';
import FileAttachments from './FileAttachments.vue';
import PendingSyncBadge from './PendingSyncBadge.vue';
import SpotLocationBadge from './SpotLocationBadge.vue';
import SocialRow from './SocialRow.vue';
import AppIcon from './AppIcon.vue';
import Accordion from './primitives/Accordion.vue';
import Button from './primitives/Button.vue';
import Badge from './primitives/Badge.vue';
import Card from './primitives/Card.vue';
import DisclosurePill from './primitives/DisclosurePill.vue';
import SpotCoverImage from './SpotCoverImage.vue';
import SpotDetails from './SpotDetails.vue';
import SpotDoneStatus from './SpotDoneStatus.vue';
import LinkedDiaryPills from './LinkedDiaryPills.vue';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { ACTION_ICONS } from '../utils/actionIcons';
import { travelTypeIconDef } from '../utils/travelTypeIcon';
import { formatTravelDuration } from '../utils/travelDuration';
import { formatEuroAmount } from '../utils/tourCosts';
import {
  formatSpotDistance,
  type SpotAccommodationDistanceInfo,
} from '../utils/spotAccommodationDistance';

const props = withDefaults(
  defineProps<{
    spot: Spot;
    creatorLabel: string | null;
    likeCount: number;
    liked: boolean;
    comments: CommentItem[];
    // Liegt beim Elternteil (ExcursionsView.vue), nicht lokal hier: dieselbe Information steuert dort
    // gleichzeitig, welcher Pin auf der direkt danebenliegenden Karte vergrößert wird (siehe
    // onCardClick unten) – ein Pin-Klick auf der Karte muss diese Karte hier aufklappen können, ohne
    // dass TripMap.vue direkten Zugriff auf SpotCard-Instanzen bräuchte.
    expanded: boolean;
    // Frühestes Datum, an dem dieser Spot über einen Kalender-Termin (schedule_items.spot_id)
    // eingeplant ist, oder null falls (noch) nicht geplant – vom Elternteil aus dem scheduleStore
    // abgeleitet (analog zu Excursion.date), da mehrere Karten sich denselben Stand teilen müssen.
    scheduledDate: string | null;
    highlighted?: boolean;
    focused?: boolean;
    /** Anzeigename der Person, die den Spot bezahlt hat (bei gesetztem paid_by_user_id). */
    payerLabel?: string | null;
    hasMultipleMembers?: boolean;
    /** Umsteige-/Aufenthaltszeit in Minuten, wenn die Station Teil einer Tour ist (#396) */
    layoverMinutes?: number | null;
    /** Reduziert das Kategorie-Badge optional explizit auf sein Icon */
    iconOnlyCategory?: boolean;
    /** Semantisches HTML-Überschriften-Tag für den Card-Titel (Standard: 'h4') */
    headingTag?: 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
    /** Berechnete Distanz zur zugehörigen Unterkunft */
    accommodationDistance?: SpotAccommodationDistanceInfo | null;
    /** Darstellungsmodus in der Spot-Liste ('cards' | 'list') */
    layout?: SpotViewMode;
  }>(),
  {
    highlighted: false,
    focused: false,
    headingTag: 'h4',
    layout: 'cards',
  }
);

const isListRow = computed(() => props.layout === 'list' && !props.expanded);
const isListExpanded = computed(() => props.layout === 'list' && props.expanded);

const isAccommodation = computed(() => props.spot.category === 'Unterkunft');
const hasSpotCost = computed(() => props.spot.amount != null && props.spot.amount > 0);
const hasSpotDistance = computed(
  () => !isAccommodation.value && Boolean(props.accommodationDistance)
);
const spotDistanceTooltip = computed(() => {
  const distance = props.accommodationDistance;

  if (!distance) {
    return undefined;
  }

  const formattedDistance = formatSpotDistance(distance.distanceMeters, distance.isFallback);

  if (distance.durationSeconds != null) {
    const minutes = Math.max(1, Math.round(distance.durationSeconds / 60));
    const modeLabel = distance.profile === 'foot-walking' ? 'dem Fußweg' : 'dem Auto';
    return `Entfernung zu ${distance.accommodationTitle}: ${formattedDistance} (ca. ${formatTravelDuration(minutes)} mit ${modeLabel})`;
  }

  return `Entfernung zu ${distance.accommodationTitle}: ${formattedDistance}`;
});
const spotCostTooltip = computed(() => {
  if (!hasSpotCost.value) {
    return undefined;
  }

  const formatted = formatEuroAmount(props.spot.amount!);

  if (props.spot.paid_by_user_id && props.payerLabel && props.hasMultipleMembers !== false) {
    return `Kosten: ${formatted} (bezahlt von ${props.payerLabel})`;
  }

  if (props.spot.paid_by_user_id) {
    return `Kosten: ${formatted} (im Budget)`;
  }

  return `Kosten: ${formatted}`;
});

const emit = defineEmits<{
  (e: 'edit', spot: Spot): void;
  (e: 'toggle-like'): void;
  (e: 'submit-comment', content: string): void;
  (e: 'remove-comment', id: number): void;
  (e: 'update-comment', id: number, content: string): void;
  (e: 'toggle-comment-like', id: number): void;
  (e: 'open', spot: Spot, el?: HTMLElement | null): void;
  (e: 'close'): void;
  (e: 'show-on-map'): void;
  (e: 'update-note', note: string): void;
}>();

const showComments = ref(false);
const drawers = useDrawersStore();
const diaryStore = useDiaryStore();

const linkedDiaryEntries = computed(() =>
  diaryStore.entries.filter(
    (entry) => !entry.is_draft && (entry.spot_ids ?? []).includes(props.spot.id)
  )
);

// Klick auf die Karte klappt sie nur auf-/zu, statt einen Modal-Dialog zu öffnen
const cardRoot = ref<ComponentPublicInstance | HTMLElement | null>(null);

function getCardDomElement(event?: MouseEvent): HTMLElement | null {
  if (event?.currentTarget instanceof HTMLElement) {
    return event.currentTarget;
  }

  const root = cardRoot.value;

  if (!root) {
    return null;
  }

  if (root instanceof HTMLElement) {
    return root;
  }

  if ('$el' in root && root.$el instanceof HTMLElement) {
    return root.$el;
  }

  return null;
}

function onCardClick(event?: MouseEvent) {
  const target = event?.target as HTMLElement | null;

  if (target?.closest('.spot-edit-btn, .spot-location-badge, .pending-sync-badge, a, button')) {
    return;
  }

  if (props.expanded) {
    if (target && !target.closest('.image')) {
      return;
    }

    emit('close');

    if (drawers.mapFocusKey === `spot-${props.spot.id}`) {
      drawers.mapFocusKey = null;
    }
  } else {
    emit('open', props.spot, getCardDomElement(event));
  }
}

function onShowOnMap() {
  emit('show-on-map');
}

const isMapFocused = computed(() => drawers.mapFocusKey === `spot-${props.spot.id}`);

const LIST_ANIMATION_FALLBACK_MS = 340;
let listAnimToken = 0;
let listAnimTimer: ReturnType<typeof setTimeout> | null = null;
let listAnimEndHandler: ((event: TransitionEvent) => void) | null = null;
let listAnimCardEl: HTMLElement | null = null;

function cleanupListAnimation() {
  if (listAnimTimer !== null) {
    clearTimeout(listAnimTimer);
    listAnimTimer = null;
  }

  if (listAnimCardEl && listAnimEndHandler) {
    listAnimCardEl.removeEventListener('transitionend', listAnimEndHandler);
  }

  if (listAnimCardEl) {
    listAnimCardEl.classList.remove('is-list-animating');
    listAnimCardEl.style.height = '';
  }

  listAnimEndHandler = null;
  listAnimCardEl = null;
}

watch(
  () => props.expanded,
  async (newExpanded, oldExpanded) => {
    if (props.layout !== 'list' || newExpanded === oldExpanded) {
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      cleanupListAnimation();
      return;
    }

    const cardEl = getCardDomElement();

    if (!cardEl) {
      return;
    }

    const fromHeight = Math.round(cardEl.getBoundingClientRect().height);
    cleanupListAnimation();
    const token = ++listAnimToken;

    await nextTick();

    if (token !== listAnimToken) {
      return;
    }

    const currentEl = getCardDomElement();

    if (!currentEl) {
      return;
    }

    const toHeight = Math.round(currentEl.getBoundingClientRect().height);

    if ((fromHeight === 0 && toHeight === 0) || fromHeight === toHeight) {
      return;
    }

    listAnimCardEl = currentEl;
    currentEl.style.height = `${fromHeight}px`;
    currentEl.classList.add('is-list-animating');
    // Reflow erzwingen, damit die Browser-Transition von fromHeight nach toHeight startet
    void currentEl.offsetHeight;
    currentEl.style.height = `${toHeight}px`;

    const finish = () => {
      if (token !== listAnimToken) {
        return;
      }

      cleanupListAnimation();
    };

    listAnimEndHandler = (event: TransitionEvent) => {
      if (event.target === currentEl && event.propertyName === 'height') {
        finish();
      }
    };

    currentEl.addEventListener('transitionend', listAnimEndHandler);
    listAnimTimer = setTimeout(finish, LIST_ANIMATION_FALLBACK_MS);
  },
  { flush: 'pre' }
);

watch(
  () => props.layout,
  () => {
    listAnimToken++;
    cleanupListAnimation();
  }
);

onBeforeUnmount(() => {
  listAnimToken++;
  cleanupListAnimation();
});
</script>

<template>
  <Card
    ref="cardRoot"
    :variant="isListRow ? undefined : 'polaroid'"
    class="spot-card"
    :class="{
      expanded,
      'new-highlight': highlighted,
      'has-layover': layoverMinutes != null,
      'is-list-item': isListRow,
      'is-list-expanded': isListExpanded,
    }"
    :highlight="highlighted"
    :map-focused="isMapFocused"
    :focused="focused"
    @click="onCardClick"
  >
    <div v-if="isListRow" class="spot-list-row">
      <div
        class="spot-list-thumb"
        :style="
          spot.image_url ? { backgroundImage: `url(${imageDisplayUrl(spot.image_url)})` } : {}
        "
      >
        <AppIcon
          v-if="!spot.image_url"
          class="spot-list-thumb-icon"
          :size="22"
          :icon="spotCategoryMeta(spot.category).tabler"
          group="categories"
        />
      </div>

      <div class="spot-list-body">
        <div class="spot-list-top">
          <div class="spot-list-title-wrap">
            <component :is="headingTag" class="card-title" :title="spot.title">
              {{ spot.title }}
            </component>
            <CategoryChip :category="spot.category" :icon-only="iconOnlyCategory" />
            <SpotLocationBadge
              v-if="spot.lat == null || spot.lng == null"
              :spot="spot"
              :expanded="false"
              @edit="emit('edit', spot)"
            />
            <PendingSyncBadge v-if="spot._pending" />
          </div>

          <div class="spot-list-actions">
            <EditButton
              size="sm"
              shape="squircle"
              variant="ghost"
              class="spot-edit-btn"
              @click="emit('edit', spot)"
            />
            <AppIcon
              :icon="ACTION_ICONS.chevronDown"
              :size="15"
              group="actions"
              class="spot-list-chevron"
              aria-hidden="true"
            />
          </div>
        </div>

        <div v-if="spot.note" class="spot-list-note">
          <RichTextDisplay
            class="note is-clamped-single"
            compact
            :content="spot.note"
            :format="spot.note_format"
          />
        </div>

        <div
          v-if="hasSpotCost || hasSpotDistance || likeCount > 0 || comments.length > 0"
          class="spot-list-meta"
        >
          <Badge
            v-if="hasSpotCost"
            variant="default"
            size="sm"
            class="spot-cost-badge"
            :title="spotCostTooltip"
          >
            <AppIcon
              :icon="FORM_FIELD_ICONS.amount"
              :size="12"
              group="formFields"
              aria-hidden="true"
            />
            <span class="spot-cost-text">{{ formatEuroAmount(spot.amount!) }}</span>
          </Badge>

          <Badge
            v-if="hasSpotDistance && accommodationDistance"
            variant="default"
            size="sm"
            class="spot-distance-badge"
            :title="spotDistanceTooltip"
          >
            <AppIcon :icon="ACTION_ICONS.distance" :size="12" group="actions" />
            <span class="spot-distance-text">
              {{
                formatSpotDistance(
                  accommodationDistance.distanceMeters,
                  accommodationDistance.isFallback
                )
              }}<template v-if="accommodationDistance.durationSeconds != null">
                ·
                <AppIcon
                  :icon="
                    travelTypeIconDef(
                      accommodationDistance.profile === 'foot-walking' ? 'zu Fuß' : 'Auto'
                    )
                  "
                  :size="12"
                  group="actions"
                  force-style="icons"
                />
                {{
                  formatTravelDuration(
                    Math.max(1, Math.round(accommodationDistance.durationSeconds / 60))
                  )
                }}</template
              >
            </span>
          </Badge>

          <SocialRow
            v-if="likeCount > 0 || comments.length > 0"
            class="spot-list-social"
            readonly
            :like-count="likeCount"
            :liked="liked"
            :comment-count="comments.length"
          />
        </div>
      </div>
    </div>

    <template v-else>
      <SpotCoverImage
        :spot="spot"
        :expanded="expanded"
        :creator-label="creatorLabel"
        :is-accommodation="isAccommodation"
        :heading-tag="headingTag"
        @update-note="(html) => emit('update-note', html)"
      />

      <div class="body">
        <!-- Dynamischer Flex-Header im Body (Titel + Badges inline links, Edit-Button rechts) -->
        <div class="card-header-row" :class="{ 'is-expanded': expanded }">
          <div v-if="!expanded" class="card-title-block">
            <component :is="headingTag" class="card-title" :title="spot.title">
              {{ spot.title }}
            </component>
            <CategoryChip :category="spot.category" :icon-only="iconOnlyCategory" />
            <SpotLocationBadge
              v-if="spot.lat == null || spot.lng == null"
              :spot="spot"
              :expanded="false"
              @edit="emit('edit', spot)"
            />
            <PendingSyncBadge v-if="spot._pending" />
          </div>

          <div
            v-else-if="spot.lat == null || spot.lng == null || spot._pending"
            class="card-status-badges"
          >
            <SpotLocationBadge
              v-if="spot.lat == null || spot.lng == null"
              :spot="spot"
              :expanded="true"
              @edit="emit('edit', spot)"
            />
            <PendingSyncBadge v-if="spot._pending" />
          </div>

          <div class="card-header-actions">
            <EditButton
              size="md"
              shape="squircle"
              :variant="expanded ? 'overlay' : 'ghost'"
              class="spot-edit-btn"
              @click="emit('edit', spot)"
            />
          </div>
        </div>

        <!-- Spot-Notiz: Trunkiert mit Ellipsis im collapsed Zustand (#235) -->
        <div v-if="!expanded && spot.note" class="spot-note-container">
          <RichTextDisplay
            class="note is-clamped"
            compact
            :content="spot.note"
            :format="spot.note_format"
          />
        </div>

        <!-- Eigene, explizite Aktionen (#109, #381) – nur im aufgeklappten Zustand sichtbar -->
        <div class="map-actions" v-if="expanded && spot.lat != null && spot.lng != null">
          <Button
            variant="tonal"
            size="sm"
            class="show-on-map-btn"
            aria-label="Auf Karte anzeigen"
            title="Auf Karte anzeigen"
            @click.stop="onShowOnMap"
          >
            <AppIcon :icon="FORM_FIELD_ICONS.maps" :size="14" group="formFields" />
            <span class="btn-label">Auf Karte anzeigen</span>
          </Button>
          <MapsAppPicker
            :lat="spot.lat"
            :lng="spot.lng"
            :title="spot.title"
            :maps-link="spot.maps_link"
            @click.stop
          />
        </div>
        <div class="map-actions map-actions--missing" v-else-if="expanded">
          <Button
            variant="tonal"
            size="sm"
            class="set-location-btn"
            aria-label="Standort festlegen"
            title="Standort jetzt im Bearbeiten-Dialog festlegen"
            @click.stop="emit('edit', spot)"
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

        <SpotDetails
          :spot="spot"
          :expanded="expanded"
          :is-accommodation="isAccommodation"
          :payer-label="payerLabel"
          :has-multiple-members="hasMultipleMembers"
          :accommodation-distance="accommodationDistance"
        />

        <LinkedDiaryPills
          v-if="expanded && linkedDiaryEntries.length"
          :entries="linkedDiaryEntries"
        />

        <div class="card-actions-wrapper" :class="{ 'is-expanded': expanded }">
          <div class="actions-accordion" :class="{ 'is-expanded': expanded }">
            <div class="actions-accordion-inner accordion-stagger">
              <div class="card-actions">
                <!-- Verschmolzener Status-Button (Geplant-Status + Gemacht-Checkbox) -->
                <SpotDoneStatus
                  v-if="!isAccommodation"
                  :spot="spot"
                  :scheduled-date="scheduledDate"
                  :expanded="expanded"
                  @card-click="onCardClick"
                />

                <!-- Expanded Social Actions: Fließt nahtlos im Aktionen-Raster mit (schließt Leerräume bei Umbrüchen) -->
                <SocialRow
                  v-if="expanded"
                  class="is-expanded"
                  :like-count="likeCount"
                  :liked="liked"
                  :comment-count="comments.length"
                  :comments-open="showComments"
                  @toggle-like="emit('toggle-like')"
                  @toggle-comments="showComments = !showComments"
                />
              </div>
            </div>
          </div>
        </div>

        <!-- Untere Zeile (Footer): Umsteigezeit/Anhänge links, Social Actions & Aufklapp-Hinweis im collapsed Zustand -->
        <div
          class="card-footer-row"
          :class="{ 'is-expanded': expanded, 'has-layover': layoverMinutes != null }"
        >
          <div class="card-footer-left" :class="{ 'is-expanded': expanded }">
            <div class="card-attachments-wrap" :class="{ 'is-expanded': expanded }">
              <FileAttachments
                domain="spots"
                :entity-id="spot.id"
                :editable="false"
                :collapsed="!expanded"
              />
            </div>

            <Badge
              v-if="!expanded && hasSpotCost"
              variant="default"
              size="sm"
              class="spot-cost-badge"
              :title="spotCostTooltip"
            >
              <AppIcon
                :icon="FORM_FIELD_ICONS.amount"
                :size="12"
                group="formFields"
                aria-hidden="true"
              />
              <span class="spot-cost-text">{{ formatEuroAmount(spot.amount!) }}</span>
            </Badge>

            <Badge
              v-if="layoverMinutes != null"
              variant="default"
              size="sm"
              class="spot-layover-badge"
              :class="{ 'is-expanded': expanded }"
              :title="`Umsteigezeit an dieser Station: ${formatTravelDuration(layoverMinutes)}`"
            >
              <AppIcon :icon="ACTION_ICONS.duration" :size="12" group="actions" />
              <span class="spot-layover-text"
                >{{ formatTravelDuration(layoverMinutes) }} Umstieg</span
              >
            </Badge>

            <Badge
              v-if="hasSpotDistance && accommodationDistance && !expanded"
              variant="default"
              size="sm"
              class="spot-distance-badge"
              :title="spotDistanceTooltip"
            >
              <AppIcon :icon="ACTION_ICONS.distance" :size="12" group="actions" />
              <span class="spot-distance-text">
                {{
                  formatSpotDistance(
                    accommodationDistance.distanceMeters,
                    accommodationDistance.isFallback
                  )
                }}<template v-if="accommodationDistance.durationSeconds != null">
                  ·
                  <AppIcon
                    :icon="
                      travelTypeIconDef(
                        accommodationDistance.profile === 'foot-walking' ? 'zu Fuß' : 'Auto'
                      )
                    "
                    :size="12"
                    group="actions"
                    force-style="icons"
                  />
                  {{
                    formatTravelDuration(
                      Math.max(1, Math.round(accommodationDistance.durationSeconds / 60))
                    )
                  }}</template
                >
              </span>
            </Badge>
          </div>

          <div v-if="!expanded" class="card-footer-right">
            <SocialRow
              readonly
              :like-count="likeCount"
              :liked="liked"
              :comment-count="comments.length"
            />
            <DisclosurePill
              :compact="
                likeCount > 0 || comments.length > 0 || layoverMinutes != null || hasSpotCost
              "
            />
          </div>
        </div>

        <Accordion class="comments-accordion" :expanded="expanded && showComments">
          <Comments
            :comments="comments"
            @click.stop
            @submit="(content) => emit('submit-comment', content)"
            @remove="(id) => emit('remove-comment', id)"
            @update="(id, content) => emit('update-comment', id, content)"
            @toggle-like="(id) => emit('toggle-comment-like', id)"
          />
        </Accordion>
      </div>
    </template>
  </Card>
</template>

<style scoped lang="scss">
.spot-card {
  --spot-cover-height: 120px;
  --spot-card-pad: var(--space-md);
  container: spot-card / inline-size;
  position: relative;
  z-index: var(--z-card);
  isolation: isolate;
  padding: var(--spot-card-pad);
  display: flex;
  flex-direction: column;
  cursor: pointer;
  scroll-margin-top: calc(var(--space-2) + var(--category-nav-clearance));
  box-sizing: border-box;
  width: 100%;
}

@include can-hover {
  .spot-card:hover {
    z-index: var(--z-card-elevated);
  }
}

.spot-card:not(.expanded) {
  height: auto;
  min-height: 0;
}

.spot-card.expanded {
  border-color: var(--color-primary);
  transform: translateY(0) scale(1);
  cursor: default;
}

/* Dynamischer Flex-Header im eingeklappten Zustand (Titel + Badges links, Edit-Button rechts) */
.card-header-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
}

.card-header-row.is-expanded {
  display: contents;
}

.card-header-actions {
  flex-shrink: 0;
  z-index: var(--z-card-elevated);
  display: flex;
  align-items: center;
  pointer-events: auto;
}

.spot-card.expanded .card-header-actions {
  position: absolute;
  top: calc(var(--spot-card-pad) + var(--space-2));
  right: calc(var(--spot-card-pad) + var(--space-2));
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.card-status-badges {
  position: absolute;
  top: calc(var(--spot-card-pad) + var(--space-2));
  left: calc(var(--spot-card-pad) + var(--space-2));
  max-width: calc(
    100% - 2 *
      (var(--spot-card-pad) + var(--space-2)) - var(--control-height-sm, 36px) - var(--space-2)
  );
  z-index: var(--z-card-elevated);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  pointer-events: none;
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.card-status-badges > * {
  pointer-events: auto;
}

.card-status-badges :deep(.spot-location-badge),
.card-status-badges :deep(.pending-sync-badge) {
  box-shadow:
    0 1px 4px rgba(0, 0, 0, 0.4),
    0 0 0 1px rgba(255, 255, 255, 0.15);
}

.body {
  display: flex;
  flex-direction: column;
  padding: var(--spot-card-pad) 0 0 0;
  gap: var(--space-2);
  min-width: 0;
  transition: padding 0.3s cubic-bezier(0.32, 0.72, 0, 1);
  box-sizing: border-box;
}

.spot-card.expanded .body > :not(.card-header-row, .spot-accordion, .accordion) {
  transition:
    transform 0.2s cubic-bezier(0.16, 1, 0.3, 1),
    opacity 0.2s ease;
}

@include can-hover {
  .spot-card.expanded:has(.image.is-expanded:hover:not(:has(a:hover)))
    .body
    > :not(.card-header-row, .accordion:not(.is-expanded)) {
    transform: translateY(-2px);
    opacity: 0.84;
  }

  .spot-card.expanded:has(.image.is-expanded:hover:not(:has(a:hover)))
    :is(.card-status-badges, .card-header-actions) {
    transform: translateY(-1px);
  }

  .spot-card.expanded:has(.image.is-expanded:active:not(:has(a:active)))
    :is(.card-status-badges, .card-header-actions) {
    transform: translateY(1px);
  }
}

.spot-edit-btn {
  flex-shrink: 0;
}

.spot-card:not(.expanded) .body {
  min-height: 80px;
  overflow: hidden;
}

.spot-card.expanded .body {
  padding-top: var(--spot-card-pad);
  gap: var(--space-md);
}

.comments-accordion {
  margin-top: calc(-1 * var(--space-2));
}

.spot-card.expanded .comments-accordion {
  margin-top: calc(-1 * var(--space-md));
}

.comments-accordion.is-expanded {
  margin-top: 0;
}

.comments-accordion :deep(.comments) {
  margin-top: 0;
  padding-top: var(--space-md);
}

.card-title-block {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
  padding-top: var(--space-1-5);
  box-sizing: border-box;
}

.card-title-block > :not(.card-title, :focus-visible) {
  box-shadow: var(--shadow-xs);
}

.card-title-block :deep(.category-chip) {
  max-width: 100%;
  cursor: inherit;
  transition:
    background-color 0.2s ease,
    color 0.2s ease,
    box-shadow 0.2s ease,
    padding 0.2s ease,
    gap 0.2s ease;
}

.card-title {
  margin: 0;
  min-width: 0;
  max-width: 100%;
  font-size: var(--font-size-md);
  font-weight: 600;
  line-height: var(--line-height-snug);
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color 0.2s ease;
}

@include can-hover {
  .spot-card:not(.expanded):hover:not(
      :has(.spot-edit-btn:hover, .spot-location-badge:hover, .pending-sync-badge:hover)
    )
    .card-title {
    color: var(--color-primary-dark);
  }
}

.spot-note-container {
  overflow: clip;
  max-height: 2.85em;
  margin-top: calc(-1 * var(--space-1));
}

.note {
  overflow-wrap: anywhere;
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
}

.note.is-clamped {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: clip;
  text-overflow: ellipsis;
  margin: 0;
}

.note.is-clamped :deep(p),
.note.is-clamped :deep(div),
.note.is-clamped-single :deep(p),
.note.is-clamped-single :deep(div) {
  display: inline;
  margin: 0;
}

.note.is-clamped :deep(p + p::before),
.note.is-clamped :deep(div + div::before),
.note.is-clamped-single :deep(p + p::before),
.note.is-clamped-single :deep(div + div::before) {
  content: ' · ';
}

.card-actions-wrapper {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.spot-card:not(.expanded) .card-actions-wrapper {
  display: none;
}

.spot-card.expanded .card-actions-wrapper {
  display: flex;
}

.card-footer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: 28px;
  position: relative;
  z-index: var(--z-card);
  box-sizing: border-box;
}

.spot-card.expanded .card-footer-row:not(:has(.file-attachments, .spot-layover-badge)) {
  display: none;
}

.card-footer-left {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  min-width: 0;
  flex: 1;
}

.spot-card:not(.expanded) .card-footer-row {
  margin-top: auto;
}

.spot-card.has-layover:not(.expanded) .card-footer-row {
  align-items: flex-end;
  min-height: 32px;
}

.card-footer-right {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  margin-left: auto;
  flex-shrink: 0;
}

@include can-hover {
  .spot-card:not(.expanded):hover:not(
      :has(.spot-edit-btn:hover, .spot-location-badge:hover, .pending-sync-badge:hover)
    )
    :deep(.disclosure-pill) {
    @include card-disclosure-pill-hover('tonal');
  }

  .spot-card:not(.expanded):hover:not(
      :has(.spot-edit-btn:hover, .spot-location-badge:hover, .pending-sync-badge:hover)
    )
    :deep(.disclosure-chevron) {
    transform: translateY(1.5px);
  }
}

.spot-layover-badge,
.spot-cost-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  max-width: 100%;
}

.spot-cost-text {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.spot-card.expanded .spot-layover-badge {
  margin-top: var(--space-2xs);
}

.spot-layover-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-attachments-wrap {
  width: 100%;
}

.spot-card:not(.expanded) .card-attachments-wrap {
  position: absolute;
  top: calc(var(--spot-card-pad) + var(--space-1));
  left: calc(var(--spot-card-pad) + var(--space-1));
  z-index: var(--z-map-focus);
  width: auto;
}

.spot-card:not(.expanded) .card-attachments-wrap :deep(.file-attachments) {
  padding: 0;
}

.card-attachments-wrap :deep(.file-attachments) {
  width: 100%;
}

.card-attachments-wrap :deep(.heading) {
  font-size: var(--font-size-xs);
  font-weight: 600;
  color: var(--color-text-muted);
  margin-bottom: var(--space-1);
}

.card-attachments-wrap :deep(.attachments-polaroid-wrap) {
  display: flex;
}

.card-social-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  flex-shrink: 0;
}

.card-social-actions.is-expanded {
  margin-left: auto;
}

.card-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.spot-card.expanded .card-actions {
  display: flex;
}

.spot-card:not(.expanded) .card-actions {
  display: none;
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

.actions-accordion {
  display: grid;
  grid-template-rows: 0fr;
  visibility: hidden;
  transition:
    grid-template-rows 0.22s cubic-bezier(0.32, 0.72, 0, 1) 0s,
    visibility 0s linear 0.22s;
  width: 100%;
}

.actions-accordion.is-expanded {
  grid-template-rows: 1fr;
  visibility: visible;
  transition:
    grid-template-rows 0.35s cubic-bezier(0.32, 0.72, 0, 1) 0.14s,
    visibility 0s linear 0.14s;
}

.actions-accordion-inner {
  display: block;
  overflow: hidden;
  padding: var(--space-1-5);
  margin: calc(-1 * var(--space-1-5));
}

.actions-accordion.is-expanded .actions-accordion-inner {
  overflow: visible;
}

.actions-accordion-inner > * {
  transition:
    opacity 0.2s ease 0s,
    transform 0.2s ease 0s;
  opacity: 0;
  transform: translateY(-12px) scale(0.98);
}

.actions-accordion.is-expanded .actions-accordion-inner > * {
  transition:
    opacity 0.35s cubic-bezier(0.16, 1, 0.3, 1),
    transform 0.35s cubic-bezier(0.16, 1, 0.3, 1);
  opacity: 1;
  transform: translateY(0) scale(1);
  transition-delay: calc(var(--stagger-idx, 0) * 35ms + 140ms);
}

@container spots-col (max-width: 480px) {
  .spot-card {
    --spot-cover-height: 100px;
    --spot-card-pad: var(--space-md);
    padding: var(--spot-card-pad);
  }

  .spot-card:not(.expanded) {
    height: auto;
    min-height: 0;
  }

  .body {
    padding: var(--spot-card-pad) 0 0 0;
  }

  .spot-card:not(.expanded) .body {
    min-height: 64px;
    gap: var(--space-sm);
    overflow: hidden;
  }

  .spot-card:not(.expanded) .card-title-block {
    margin-bottom: 0;
  }

  .spot-card:not(.expanded) .card-title {
    font-size: var(--font-size-md);
  }

  .spot-card:not(.expanded) .card-attachments-wrap {
    top: calc(var(--spot-card-pad) + var(--space-1));
    left: calc(var(--spot-card-pad) + var(--space-1));
  }

  .spot-note-container {
    max-height: 1.45em;
  }

  .note.is-clamped {
    -webkit-line-clamp: 1;
    line-clamp: 1;
    font-size: var(--font-size-sm);
    line-height: var(--line-height-snug);
  }
}

@container spot-card (max-width: 340px) {
  :deep(.disclosure-pill) {
    width: 26px;
    padding: 0;
  }

  :deep(.disclosure-label) {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .spot-card,
  .body,
  .spot-card.expanded .card-status-badges,
  .spot-card.expanded .card-header-actions,
  .spot-card.expanded .body > :not(.card-header-row),
  .actions-accordion,
  .actions-accordion-inner > * {
    transition: none;
    transform: none !important;
  }
}

/* Kompakte Listendarstellung (analog ExcursionCard.vue, Issue #928) */
.spot-card.is-list-item {
  position: relative;
  z-index: var(--z-card, 1);
  isolation: isolate;
  padding: 0;
  display: flex;
  flex-direction: row;
  align-items: stretch;
  min-height: 4.5rem;
  height: auto;
  width: auto;
  margin-inline: 0;
  border: 0 solid transparent;
  background: transparent !important;
  cursor: pointer;
  overflow: visible;
  transition:
    background 0.2s ease,
    box-shadow 0.2s ease;
}

.spot-card.is-list-item:not(.is-map-focused):not(:focus) {
  border-radius: 0 !important;
  corner-shape: auto !important;
  box-shadow: none;
}

.spot-card.is-list-item::before {
  content: '';
  position: absolute;
  left: 0;
  top: var(--space-2);
  bottom: var(--space-2);
  width: 3px;
  border-radius: 0 var(--radius-pill) var(--radius-pill) 0;
  background: var(--color-primary);
  opacity: 0;
  transform: scaleY(0.4);
  transition:
    opacity 0.2s ease,
    transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  pointer-events: none;
  z-index: 3;
}

@include can-hover {
  .spot-card.is-list-item:hover {
    transform: none;
    background: var(--color-hover) !important;
  }

  .spot-card.is-list-item:hover::before {
    opacity: 1;
    transform: scaleY(1);
  }

  .spot-card.is-list-item:hover:not(
      :has(.spot-edit-btn:hover, .spot-location-badge:hover, .pending-sync-badge:hover)
    )
    .card-title {
    color: var(--color-primary-dark);
  }
}

.spot-card.is-list-expanded {
  width: auto;
  margin: var(--space-sm) var(--spots-col-pad, var(--space-lg));
}

@keyframes spot-list-content-in {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes spot-list-row-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.spot-card.is-list-animating {
  overflow: hidden !important;
  transition:
    height 0.28s cubic-bezier(0.32, 0.72, 0, 1),
    margin 0.28s cubic-bezier(0.32, 0.72, 0, 1),
    padding 0.28s cubic-bezier(0.32, 0.72, 0, 1),
    background 0.22s ease,
    box-shadow 0.22s ease,
    border-color 0.22s ease,
    border-radius 0.22s ease !important;
}

.spot-card.is-list-animating.is-list-expanded > * {
  animation: spot-list-content-in 0.24s cubic-bezier(0.16, 1, 0.3, 1);
}

.spot-card.is-list-animating.is-list-item > .spot-list-row {
  animation: spot-list-row-in 0.2s ease;
}

@media (prefers-reduced-motion: reduce) {
  .spot-card.is-list-animating,
  .spot-card.is-list-animating.is-list-expanded > *,
  .spot-card.is-list-animating.is-list-item > .spot-list-row {
    animation: none !important;
    transition: none !important;
  }
}

.spot-list-row {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-sm) var(--spots-col-pad, var(--space-lg));
}

.spot-list-thumb {
  width: 56px;
  height: 56px;
  flex-shrink: 0;
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  background: var(--color-primary-tint) center/cover no-repeat;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-primary-dark);
  overflow: hidden;
}

.spot-list-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.spot-list-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
}

.spot-list-title-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
}

.spot-list-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

.spot-list-chevron {
  color: var(--color-text-muted);
}

.spot-list-note {
  overflow: hidden;
}

.note.is-clamped-single {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  line-clamp: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  margin: 0;
}

.spot-list-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.spot-list-social {
  margin-left: auto;
}
</style>
