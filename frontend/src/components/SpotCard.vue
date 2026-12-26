<script setup lang="ts">
import { computed } from 'vue';
import type { Spot, SpotViewMode } from '../api/types';
import { useDrawersStore } from '../stores/drawers';
import { imageDisplayUrl } from '../utils/imageDisplayUrl';
import { spotCategoryMeta } from '../utils/spotCategory';
import CategoryChip from './CategoryChip.vue';
import RichTextDisplay from './RichTextDisplay.vue';
import type { CommentItem } from './Comments.vue';
import FileAttachments from './FileAttachments.vue';
import PendingSyncBadge from './PendingSyncBadge.vue';
import SpotLocationBadge from './SpotLocationBadge.vue';
import SpotVeganBadge from './SpotVeganBadge.vue';
import SpotWheelchairBadge from './SpotWheelchairBadge.vue';
import SocialRow from './SocialRow.vue';
import AppIcon from './AppIcon.vue';
import Badge from './primitives/Badge.vue';
import Card from './primitives/Card.vue';
import IconButton from './primitives/IconButton.vue';
import SpotCoverImage from './SpotCoverImage.vue';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { ACTION_ICONS } from '../utils/actionIcons';
import { GUEST_VISIBILITY_BADGE_LABEL } from '../utils/guestVisibility';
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
    likeCount: number;
    liked: boolean;
    comments: CommentItem[];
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
    /** Zeigt Gast-Sichtbarkeits-Badge & 1-Klick-Umschalter (nur für Admin & Mitreisende) */
    canManageGuestVisibility?: boolean;
    /** Lesemodus für Gäste / Gast-Vorschau (blendet Kosten & Anhänge aus) */
    readOnly?: boolean;
  }>(),
  {
    highlighted: false,
    focused: false,
    payerLabel: null,
    hasMultipleMembers: false,
    layoverMinutes: null,
    iconOnlyCategory: false,
    headingTag: 'h4',
    accommodationDistance: null,
    layout: 'cards',
    canManageGuestVisibility: false,
    readOnly: false,
  }
);

const emit = defineEmits<{
  (e: 'open', spot: Spot): void;
  (e: 'edit', spot: Spot): void;
  (e: 'toggleGuestVisibility', spot: Spot): void;
}>();

const drawers = useDrawersStore();

const isListRow = computed(() => props.layout === 'list');
const isAccommodation = computed(() => props.spot.category === 'Unterkunft');
const hasSpotCost = computed(
  () => !props.readOnly && props.spot.amount != null && props.spot.amount > 0
);
const hasSpotDistance = computed(
  () => !isAccommodation.value && Boolean(props.accommodationDistance)
);
const isMapFocused = computed(() => drawers.mapFocusKey === `spot-${props.spot.id}`);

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

function isInteractiveChildTarget(target: HTMLElement | null, currentTarget: EventTarget | null) {
  if (!target || target === currentTarget) {
    return false;
  }

  const interactiveEl = target.closest(
    '.spot-location-badge, .pending-sync-badge, a, button, [role="button"]'
  );
  return Boolean(interactiveEl && interactiveEl !== currentTarget);
}

function onCardClick(event?: MouseEvent) {
  const target = event?.target as HTMLElement | null;

  if (isInteractiveChildTarget(target, event?.currentTarget ?? null)) {
    return;
  }

  emit('open', props.spot);
}

function onCardKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' && event.key !== ' ') {
    return;
  }

  const target = event.target as HTMLElement | null;

  if (isInteractiveChildTarget(target, event.currentTarget)) {
    return;
  }

  event.preventDefault();
  emit('open', props.spot);
}
</script>

<template>
  <Card
    :variant="isListRow ? undefined : 'polaroid'"
    interactive
    :button-role="false"
    class="spot-card"
    :class="{
      'new-highlight': highlighted,
      'has-layover': layoverMinutes != null,
      'is-list-item': isListRow,
    }"
    :highlight="highlighted"
    :map-focused="isMapFocused"
    :focused="focused"
    @click="onCardClick"
    @keydown="onCardKeydown"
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
              <button type="button" class="spot-card-title-btn" @click.stop="emit('open', spot)">
                {{ spot.title }}
              </button>
            </component>
            <CategoryChip :category="spot.category" :icon-only="iconOnlyCategory" />
            <SpotVeganBadge v-if="spot.vegan" :vegan="spot.vegan" />
            <SpotWheelchairBadge v-if="spot.wheelchair" :wheelchair="spot.wheelchair" />
            <SpotLocationBadge
              v-if="!readOnly && (spot.lat == null || spot.lng == null)"
              :spot="spot"
              :expanded="false"
              @edit="emit('edit', spot)"
            />
            <Badge
              v-if="canManageGuestVisibility && spot.guest_visible"
              variant="primary"
              size="sm"
              class="guest-visibility-badge"
              :title="GUEST_VISIBILITY_BADGE_LABEL"
            >
              <AppIcon :icon="ACTION_ICONS.guestVisible" :size="12" group="actions" />
              <span>{{ GUEST_VISIBILITY_BADGE_LABEL }}</span>
            </Badge>
            <PendingSyncBadge v-if="spot._pending" />
          </div>

          <div class="spot-list-trailing">
            <IconButton
              v-if="canManageGuestVisibility"
              size="sm"
              shape="circle"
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
              :class="{ 'is-guest-visible': Boolean(spot.guest_visible) }"
              @click.stop="emit('toggleGuestVisibility', spot)"
            />
            <AppIcon
              :icon="ACTION_ICONS.scrollRight"
              :size="16"
              group="actions"
              class="spot-detail-chevron"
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
          <span v-if="hasSpotCost" class="spot-list-meta-item" :title="spotCostTooltip">
            <AppIcon
              :icon="FORM_FIELD_ICONS.amount"
              :size="13"
              group="formFields"
              aria-hidden="true"
            />
            <span class="spot-cost-text">{{ formatEuroAmount(spot.amount!) }}</span>
          </span>

          <span
            v-if="hasSpotCost && hasSpotDistance && accommodationDistance"
            class="spot-list-meta-sep"
            aria-hidden="true"
          >
            ·
          </span>

          <span
            v-if="hasSpotDistance && accommodationDistance"
            class="spot-list-meta-item"
            :title="spotDistanceTooltip"
          >
            <AppIcon :icon="ACTION_ICONS.distance" :size="13" group="actions" aria-hidden="true" />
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
                  :size="13"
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
          </span>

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
      <SpotCoverImage :spot="spot" />

      <div class="body">
        <div class="card-header-row">
          <div class="card-title-block">
            <component :is="headingTag" class="card-title" :title="spot.title">
              <button type="button" class="spot-card-title-btn" @click.stop="emit('open', spot)">
                {{ spot.title }}
              </button>
            </component>
            <CategoryChip :category="spot.category" :icon-only="iconOnlyCategory" />
            <SpotVeganBadge v-if="spot.vegan" :vegan="spot.vegan" />
            <SpotWheelchairBadge v-if="spot.wheelchair" :wheelchair="spot.wheelchair" />
            <SpotLocationBadge
              v-if="!readOnly && (spot.lat == null || spot.lng == null)"
              :spot="spot"
              :expanded="false"
              @edit="emit('edit', spot)"
            />
            <Badge
              v-if="canManageGuestVisibility && spot.guest_visible"
              variant="primary"
              size="sm"
              class="guest-visibility-badge"
              :title="GUEST_VISIBILITY_BADGE_LABEL"
            >
              <AppIcon :icon="ACTION_ICONS.guestVisible" :size="12" group="actions" />
              <span>{{ GUEST_VISIBILITY_BADGE_LABEL }}</span>
            </Badge>
            <PendingSyncBadge v-if="spot._pending" />
          </div>
          <IconButton
            v-if="canManageGuestVisibility"
            size="sm"
            shape="circle"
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
            :class="{ 'is-guest-visible': Boolean(spot.guest_visible) }"
            @click.stop="emit('toggleGuestVisibility', spot)"
          />
        </div>

        <div v-if="spot.note" class="spot-note-container">
          <RichTextDisplay
            class="note is-clamped"
            compact
            :content="spot.note"
            :format="spot.note_format"
          />
        </div>

        <div class="card-footer-row" :class="{ 'has-layover': layoverMinutes != null }">
          <div class="card-footer-left">
            <div class="card-attachments-wrap">
              <FileAttachments
                v-if="!readOnly"
                domain="spots"
                :entity-id="spot.id"
                :editable="false"
                collapsed
              />
            </div>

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
          </div>

          <div class="card-footer-right">
            <SocialRow
              readonly
              :like-count="likeCount"
              :liked="liked"
              :comment-count="comments.length"
            />
            <AppIcon
              :icon="ACTION_ICONS.scrollRight"
              :size="16"
              group="actions"
              class="spot-detail-chevron"
              aria-hidden="true"
            />
          </div>
        </div>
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
  height: auto;
  min-height: 0;
}

@include can-hover {
  .spot-card:hover {
    z-index: var(--z-card-elevated);
  }
}

.card-header-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
}

.body {
  display: flex;
  flex-direction: column;
  padding: var(--spot-card-pad) 0 0 0;
  gap: var(--space-2);
  min-width: 0;
  min-height: 80px;
  overflow: hidden;
  box-sizing: border-box;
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

.spot-card-title-btn {
  all: unset;
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  text-align: left;

  &:focus-visible {
    outline: none;
  }
}

.spot-detail-chevron {
  flex-shrink: 0;
  color: var(--color-text-muted);
  transition:
    color 0.2s ease,
    transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

@include can-hover {
  .spot-card:hover:not(:has(.spot-location-badge:hover, .pending-sync-badge:hover)) .card-title {
    color: var(--color-primary-dark);
  }

  .spot-card:hover:not(:has(.spot-location-badge:hover, .pending-sync-badge:hover))
    .spot-detail-chevron {
    color: var(--color-primary);
    transform: translateX(2px);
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

.card-footer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-height: 28px;
  margin-top: auto;
  position: relative;
  z-index: var(--z-card);
  box-sizing: border-box;
}

.card-footer-left {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  min-width: 0;
  flex: 1;
}

.card-footer-row.has-layover {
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

.spot-layover-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-attachments-wrap {
  position: absolute;
  top: calc(var(--spot-card-pad) + var(--space-1));
  left: calc(var(--spot-card-pad) + var(--space-1));
  z-index: var(--z-map-focus);
  width: auto;
}

.card-attachments-wrap :deep(.file-attachments) {
  padding: 0;
  width: 100%;
}

.card-attachments-wrap :deep(.attachments-polaroid-wrap) {
  display: flex;
}

@container spots-col (max-width: 480px) {
  .spot-card {
    --spot-cover-height: 100px;
    --spot-card-pad: var(--space-md);
    padding: var(--spot-card-pad);
  }

  .body {
    padding: var(--spot-card-pad) 0 0 0;
    min-height: 64px;
    gap: var(--space-sm);
    overflow: hidden;
  }

  .card-title-block {
    margin-bottom: 0;
  }

  .card-title {
    font-size: var(--font-size-md);
  }

  .card-attachments-wrap {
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

@media (prefers-reduced-motion: reduce) {
  .spot-card,
  .spot-detail-chevron {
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

.spot-card.list-move,
.spot-card.list-enter-active,
.spot-card.list-leave-active,
.spot-card.is-list-item.list-move,
.spot-card.is-list-item.list-enter-active,
.spot-card.is-list-item.list-leave-active {
  transition: var(--transition-list);
}

.spot-card.list-leave-active,
.spot-card.is-list-item.list-leave-active {
  z-index: 0;
}

.spot-card.is-list-item:not(.is-map-focused):not(:focus):not(
    :has(.spot-card-title-btn:focus-visible)
  ) {
  border-radius: 0 !important;
  corner-shape: auto !important;
  box-shadow: none;
}

.card.spot-card:focus,
.spot-card:focus,
.card.spot-card:has(.spot-card-title-btn:focus-visible),
.spot-card:has(.spot-card-title-btn:focus-visible) {
  outline: none;
  @include card-focus-ring;
}

.spot-card.is-list-item:focus,
.spot-card.is-list-item:has(.spot-card-title-btn:focus-visible),
.spot-card.is-list-item.is-map-focused {
  --card-padding: var(--space-lg);
  margin-inline: var(--space-sm);
  z-index: var(--z-card-elevated, 5);
}

.spot-card.is-list-item:focus .spot-list-row,
.spot-card.is-list-item:has(.spot-card-title-btn:focus-visible) .spot-list-row,
.spot-card.is-list-item.is-map-focused .spot-list-row {
  padding-inline: calc(var(--spots-col-pad, var(--space-lg)) - var(--space-sm));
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

  .spot-card.is-list-item:not(.is-map-focused):not(:focus):not(
      :has(.spot-card-title-btn:focus-visible)
    ):hover::before {
    opacity: 1;
    transform: scaleY(1);
  }
}

.spot-list-row {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-lg) var(--spots-col-pad, var(--space-lg));
}

.spot-list-thumb {
  width: 56px;
  height: 56px;
  flex-shrink: 0;
  @include concentric-child($fallback: var(--radius-sm), $min: var(--radius-sm), $squircle: true);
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
  gap: var(--space-1-5);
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

.spot-list-top .spot-detail-chevron {
  margin-top: 3px;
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
  gap: var(--space-1) var(--space-2);
}

.spot-list-meta-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
  min-width: 0;
}

.spot-list-meta-sep {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  opacity: 0.6;
}

.spot-list-social {
  margin-left: auto;
}

.spot-list-trailing {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2xs);
  flex-shrink: 0;
}

@include container-down('spots-col', 'mobile-compact') {
  .spot-card.is-list-item:focus,
  .spot-card.is-list-item:has(.spot-card-title-btn:focus-visible),
  .spot-card.is-list-item.is-map-focused {
    --card-padding: var(--space-md);
  }

  .spot-list-row {
    padding: var(--space-md) var(--spots-col-pad, var(--space-lg));
    gap: var(--space-sm);
  }
}
</style>
