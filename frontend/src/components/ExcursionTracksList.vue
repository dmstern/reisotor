<script setup lang="ts">
import { nextTick, onMounted, watch } from 'vue';
import type { Excursion, LocationTrack, User } from '../api/types';
import AppIcon from './AppIcon.vue';
import Card from './primitives/Card.vue';
import EmptyState from './primitives/EmptyState.vue';
import IconButton from './primitives/IconButton.vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import { formatDateTime } from '../utils/dateFormat';
import { formatDurationShort } from '../utils/trackGeometry';
import { getTrackTitle } from '../utils/trackTitles';
import { useExcursionsStore } from '../stores/excursions';

const props = withDefaults(
  defineProps<{
    tracks: LocationTrack[];
    users: User[];
    activeTrackId?: number | string | null;
    currentUserId?: number | null;
    readOnly?: boolean;
  }>(),
  {
    activeTrackId: null,
    currentUserId: null,
    readOnly: false,
  }
);

const emit = defineEmits<{
  (e: 'showOnMap', trackId: number): void;
  (e: 'stopTrack', track: LocationTrack): void;
  (e: 'editTrack', track: LocationTrack): void;
}>();

const excursionsStore = useExcursionsStore();

function trackTitle(track: LocationTrack): string {
  return getTrackTitle(track);
}

function trackAuthorAvatar(track: LocationTrack): string {
  const author = props.users.find((user) => user.id === track.user_id);
  return author?.avatar || '👤';
}

function trackAuthorName(track: LocationTrack): string {
  const author = props.users.find((user) => user.id === track.user_id);
  return author?.username || 'Mitreisende:r';
}

function trackAuthorTitle(track: LocationTrack): string {
  return `Aufgezeichnet von ${trackAuthorName(track)}`;
}

function trackDurationLabel(track: LocationTrack): string | null {
  if (!track.started_at || !track.ended_at) {
    return null;
  }

  const ms = Math.max(0, new Date(track.ended_at).getTime() - new Date(track.started_at).getTime());
  return formatDurationShort(ms);
}

function getTourForTrack(track: LocationTrack): Excursion | undefined {
  if (track.excursion_id == null) {
    return undefined;
  }

  return excursionsStore.excursions.find((e) => e.id === track.excursion_id);
}

const rowRefs = new Map<number, HTMLElement>();

function setRowRef(trackId: number, el: unknown) {
  const element = el instanceof HTMLElement ? el : (el as { $el?: unknown } | null)?.$el;

  if (element instanceof HTMLElement) {
    rowRefs.set(trackId, element);
  } else {
    rowRefs.delete(trackId);
  }
}

function scrollToActiveTrack() {
  if (props.activeTrackId == null) {
    return;
  }

  const targetId = Number(props.activeTrackId);
  const el = rowRefs.get(targetId);

  if (!el || typeof el.scrollIntoView !== 'function') {
    return;
  }

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({
    behavior: prefersReduced ? 'auto' : 'smooth',
    block: 'nearest',
  });

  if (typeof document !== 'undefined' && document.activeElement === document.body) {
    const btn = el.querySelector<HTMLButtonElement>('.track-row-main');
    btn?.focus({ preventScroll: true });
  }
}

function onCardClick(event: MouseEvent, trackId: number) {
  const target = event.target as HTMLElement | null;

  if (
    target &&
    target !== event.currentTarget &&
    target.closest('button, a, input, textarea, select, [role="button"]')
  ) {
    return;
  }

  emit('showOnMap', trackId);
}

watch(
  [() => props.activeTrackId, () => props.tracks],
  () => {
    nextTick(scrollToActiveTrack);
  },
  { flush: 'post' }
);

onMounted(() => {
  nextTick(scrollToActiveTrack);
});
</script>

<template>
  <div class="tracks-tab-content">
    <EmptyState v-if="!tracks.length" class="tracks-empty-state">
      <template v-if="readOnly">Noch keine Tracks für Gäste freigegeben.</template>
      <template v-else>
        Noch keine Tracks aufgezeichnet.<br />
        <span class="empty-subtext">
          Starte eine Aufzeichnung über den Button oben oder direkt auf der Karte.
        </span>
      </template>
    </EmptyState>

    <div v-else class="tracks-view">
      <ul class="tracks-list">
        <Card
          v-for="track in tracks"
          :key="track.id"
          :ref="(el) => setRowRef(track.id, el)"
          tag="li"
          interactive
          :button-role="false"
          :map-focused="Number(activeTrackId) === Number(track.id)"
          class="track-row"
          :class="{ active: Number(activeTrackId) === Number(track.id) }"
          @click="onCardClick($event, track.id)"
        >
          <button type="button" class="track-row-main" @click="emit('showOnMap', track.id)">
            <span class="track-row-title">
              <AppIcon
                v-if="!readOnly && track.visibility === 'private'"
                :icon="ACTION_ICONS.private"
                :size="13"
                group="actions"
                class="track-visibility-lock"
                title="Nur für dich sichtbar (privat)"
              />
              <AppIcon
                v-else-if="!readOnly && track.visibility === 'guests'"
                :icon="ACTION_ICONS.guestVisible"
                :size="13"
                group="actions"
                class="track-visibility-lock"
                title="Auch für Gäste sichtbar"
              />
              <span>{{ trackTitle(track) }}</span>
            </span>
            <span class="track-row-meta">
              <span class="track-meta-author" :title="trackAuthorTitle(track)">
                <span class="track-meta-avatar">{{ trackAuthorAvatar(track) }}</span>
                <span class="track-meta-name">{{ trackAuthorName(track) }}</span>
                <span class="track-meta-sep" aria-hidden="true">·</span>
              </span>
              <span
                v-if="!trackTitle(track).includes(formatDateTime(track.started_at))"
                class="track-meta-time"
              >
                {{ formatDateTime(track.started_at) }}
                <template
                  v-if="
                    !track.ended_at || track.end_reason === 'aborted' || trackDurationLabel(track)
                  "
                >
                  ·
                </template>
              </span>
              <span v-if="!track.ended_at" class="track-meta-live">
                <span class="recording-pulse-dot" aria-hidden="true"></span>
                Aufzeichnung läuft
              </span>
              <span
                v-else-if="track.end_reason === 'aborted'"
                class="track-meta-aborted"
                title="Aufzeichnung wurde automatisch abgebrochen"
              >
                <AppIcon :icon="ACTION_ICONS.warning" :size="12" group="actions" />
                Abgebrochen
                <template v-if="trackDurationLabel(track)">
                  · {{ trackDurationLabel(track) }}
                </template>
              </span>
              <span v-else-if="trackDurationLabel(track)" class="track-meta-duration">
                <AppIcon :icon="ACTION_ICONS.duration" :size="12" group="actions" />
                {{ trackDurationLabel(track) }}
              </span>
              <span
                v-if="getTourForTrack(track)"
                class="track-meta-tour"
                :title="'Zugeordnete Tour: ' + getTourForTrack(track)?.title"
              >
                ·
                <AppIcon :icon="SECTION_ICON_DEFS.excursions" :size="12" group="navigation" />
                {{ getTourForTrack(track)?.title }}
              </span>
            </span>
          </button>
          <div v-if="!readOnly && track.user_id === currentUserId" class="track-row-actions">
            <IconButton
              v-if="!track.ended_at"
              variant="danger"
              size="md"
              :icon="ACTION_ICONS.recordStop"
              title="Aufzeichnung beenden"
              aria-label="Aufzeichnung beenden"
              @click.stop="emit('stopTrack', track)"
            />
            <IconButton
              variant="ghost"
              shape="squircle"
              size="md"
              :icon="ACTION_ICONS.edit"
              title="Aufzeichnung bearbeiten"
              aria-label="Aufzeichnung bearbeiten"
              @click="emit('editTrack', track)"
            />
          </div>
        </Card>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.tracks-view {
  padding: 0;
}

.tracks-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  margin: 0;
  padding: var(--space-xs) var(--space-2xs) 0;
  list-style: none;
}

.track-row {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-md) var(--space-lg);
}

.track-row:has(.track-row-main:focus-visible) {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
  outline-offset: var(--focus-ring-offset, 2px);
  box-shadow: var(--focus-ring-halo);
}

.track-row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  background: none;
  border: none;
  padding: 0;
  text-align: left;
  cursor: pointer;
}

.track-row-main:focus-visible {
  outline: none;
}

.track-row-title {
  display: flex;
  align-items: center;
  gap: var(--space-xs);
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.track-visibility-lock {
  flex-shrink: 0;
  color: var(--color-text-muted);
}

.track-row-meta {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.track-meta-author {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5);
  flex-shrink: 0;
}

.track-meta-avatar {
  flex-shrink: 0;
  line-height: var(--line-height-none);
}

.track-meta-name {
  white-space: nowrap;
}

.track-meta-sep {
  color: var(--color-text-muted);
}

.track-meta-time {
  flex-shrink: 0;
  white-space: nowrap;
}

.track-meta-duration {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
  white-space: nowrap;
}

.track-meta-tour {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.track-row-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

.track-meta-live {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5);
  color: var(--color-danger);
  font-weight: 600;
  flex-shrink: 0;
  white-space: nowrap;
}

.track-meta-aborted {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--color-warning-dark);
  font-weight: 500;
  flex-shrink: 0;
  white-space: nowrap;
}

.recording-pulse-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: var(--radius-pill);
  background: var(--color-danger);
  animation: pulse-dot 1.5s infinite;
}

@keyframes pulse-dot {
  0% {
    transform: scale(0.95);
    opacity: 1;
  }
  50% {
    transform: scale(1.3);
    opacity: 0.5;
  }
  100% {
    transform: scale(0.95);
    opacity: 1;
  }
}

.empty-subtext {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  display: block;
  margin-top: var(--space-sm);
}

@container spots-col (max-width: 480px) {
  .track-row {
    padding: var(--space-md);
    gap: var(--space-sm);
  }
}

@container spots-col (max-width: 320px) {
  .track-meta-name {
    display: none;
  }
}

@container app-main (max-width: 719px) {
  .track-meta-name {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .recording-pulse-dot {
    animation: none;
  }
}
</style>
