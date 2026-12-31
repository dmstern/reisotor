<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import leaflet from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { BoardAnchor, BoardItem, BoardLayout } from '../../utils/tripBoardLayout';
import { computeClusterPlacements } from '../../utils/tripBoardLayout';
import { spotCategoryMeta } from '../../utils/spotCategory';
import { SCHEDULE_CATEGORY_META } from '../../utils/scheduleCategory';
import { SECTION_ICON_DEFS } from '../../utils/sectionIcons';
import { ACTION_ICONS } from '../../utils/actionIcons';
import AppIcon from '../AppIcon.vue';
import IconButton from '../primitives/IconButton.vue';
import BoardCard from './BoardCard.vue';
import BoardEditableText from './BoardEditableText.vue';

const CARDS_MIN_ZOOM = 12;
const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende';

const props = withDefaults(
  defineProps<{
    layout: BoardLayout;
    isGuest: boolean;
    tripStartDate?: string | null;
    isFullscreen?: boolean;
    highlightedKeys: Set<string>;
    itemsById: Map<string, BoardItem>;
  }>(),
  { tripStartDate: null, isFullscreen: false }
);

const emit = defineEmits<{
  (e: 'save', item: BoardItem, field: 'title' | 'text', value: string): void;
  (e: 'edit', item: BoardItem): void;
  (e: 'open-media', item: BoardItem): void;
}>();

const stageEl = ref<HTMLElement | null>(null);
const mapEl = ref<HTMLElement | null>(null);
const mapZoom = ref(0);
const anchorPoints = ref<Record<string, { x: number; y: number }>>({});
const routeLines = ref<
  Array<{
    id: string;
    points: string;
    endX: number;
    endY: number;
    isFallback: boolean;
  }>
>([]);
const expandedClusters = ref<Set<string>>(new Set());

let map: leaflet.Map | null = null;
let resizeObserver: ResizeObserver | null = null;
let rafId: number | null = null;
let disposed = false;
let userHasInteracted = false;

const showCards = computed(() => mapZoom.value >= CARDS_MIN_ZOOM);

const dayChips = computed(() => {
  const chips = new Map<string, { date: string; stamp: string; count: number }>();

  for (const anchor of props.layout.anchors) {
    if (!anchor.date || !anchor.dayStamp) {
      continue;
    }

    const existing = chips.get(anchor.date);

    if (existing) {
      existing.count += 1;
    } else {
      chips.set(anchor.date, { date: anchor.date, stamp: anchor.dayStamp, count: 1 });
    }
  }

  for (const day of props.layout.days) {
    const existing = chips.get(day.date);

    if (existing) {
      existing.count += day.items.length;
    } else {
      chips.set(day.date, { date: day.date, stamp: day.stamp, count: day.items.length });
    }
  }

  return [...chips.values()].sort((a, b) => a.date.localeCompare(b.date));
});

interface RenderedCard {
  placement: { itemId: string; x: number; y: number; rotation: number; zIndex: number };
  item: BoardItem;
}

interface RenderedCluster {
  id: string;
  anchorKey: string;
  x: number;
  y: number;
  cards: RenderedCard[];
  overflowCount: number;
  expanded: boolean;
}

const renderedClusters = computed<RenderedCluster[]>(() => {
  if (!showCards.value) {
    return [];
  }

  const result: RenderedCluster[] = [];

  for (const cluster of props.layout.clusters) {
    const anchorPoint = anchorPoints.value[cluster.anchorKey];

    if (!anchorPoint || cluster.visible.length === 0) {
      continue;
    }

    const expanded = expandedClusters.value.has(cluster.id);
    const items = expanded ? [...cluster.visible, ...cluster.hidden] : cluster.visible;
    const placements =
      expanded && cluster.hidden.length > 0
        ? computeClusterPlacements(items, cluster.id)
        : cluster.placements;
    const itemMap = new Map(cluster.items.map((item) => [item.id, item]));
    const cards: RenderedCard[] = [];

    for (const placement of placements) {
      const item = itemMap.get(placement.itemId);

      if (item) {
        cards.push({ placement, item });
      }
    }

    result.push({
      id: cluster.id,
      anchorKey: cluster.anchorKey,
      x: anchorPoint.x,
      y: anchorPoint.y,
      cards,
      overflowCount: cluster.overflowCount,
      expanded,
    });
  }

  return result;
});

const threadLines = computed(() => {
  const lines: Array<{ id: string; x1: number; y1: number; x2: number; y2: number }> = [];
  const renderedById = new Map(renderedClusters.value.map((cluster) => [cluster.id, cluster]));

  for (const cluster of props.layout.clusters) {
    const rendered = renderedById.get(cluster.id);

    if (!rendered || rendered.cards.length === 0) {
      continue;
    }

    const placementByItem = new Map(rendered.cards.map((card) => [card.item.id, card.placement]));

    for (const thread of cluster.threads) {
      const from = placementByItem.get(thread.fromItemId);
      const to = placementByItem.get(thread.toItemId);

      if (!from || !to) {
        continue;
      }

      lines.push({
        id: thread.id,
        x1: rendered.x + from.x,
        y1: rendered.y + from.y,
        x2: rendered.x + to.x,
        y2: rendered.y + to.y,
      });
    }
  }

  return lines;
});

function scheduleProjection() {
  if (rafId != null || disposed) {
    return;
  }

  rafId = requestAnimationFrame(() => {
    rafId = null;
    updateProjections();
  });
}

function updateProjections() {
  if (!map) {
    return;
  }

  mapZoom.value = map.getZoom();
  const nextPoints: Record<string, { x: number; y: number }> = {};

  for (const anchor of props.layout.anchors) {
    const point = map.latLngToContainerPoint([anchor.lat, anchor.lng]);
    nextPoints[anchor.key] = { x: point.x, y: point.y };
  }

  anchorPoints.value = nextPoints;

  routeLines.value = props.layout.routes.map((route) => {
    let lastPoint = { x: 0, y: 0 };
    const pointStrings = route.coordinates.map(([lat, lng]) => {
      const point = map!.latLngToContainerPoint([lat, lng]);
      lastPoint = { x: point.x, y: point.y };
      return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
    });
    return {
      id: route.id,
      points: pointStrings.join(' '),
      endX: lastPoint.x,
      endY: lastPoint.y,
      isFallback: route.isFallback,
    };
  });
}

function fitToAnchors() {
  if (!map || props.layout.anchors.length === 0) {
    return;
  }

  const size = map.getSize();

  // Während der Aufklapp-Animation kann der Container kurzzeitig 0×0 sein – dann erst nach
  // dem ersten gültigen ResizeObserver-Callback einpassen (siehe Beobachtung in initMap).
  if (size.x < 24 || size.y < 24) {
    return;
  }

  const points = props.layout.anchors.map((anchor) => [anchor.lat, anchor.lng] as [number, number]);

  if (points.length === 1) {
    map.setView(points[0], 13);
  } else {
    const bounds = leaflet.latLngBounds(points).pad(0.25);
    map.fitBounds(bounds, { padding: [56, 56], maxZoom: 13 });
  }
}

function focusDay(date: string) {
  if (!map) {
    return;
  }

  userHasInteracted = true;

  const points = props.layout.anchors
    .filter((anchor) => anchor.date === date)
    .map((anchor) => [anchor.lat, anchor.lng] as [number, number]);

  if (points.length === 0) {
    return;
  }

  if (points.length === 1) {
    map.setView(points[0], 13);
  } else {
    map.fitBounds(leaflet.latLngBounds(points).pad(0.25), {
      padding: [56, 56],
      maxZoom: 13,
    });
  }
}

function toggleCluster(clusterId: string) {
  const next = new Set(expandedClusters.value);

  if (next.has(clusterId)) {
    next.delete(clusterId);
  } else {
    next.add(clusterId);
  }

  expandedClusters.value = next;
}

function pinItem(anchor: BoardAnchor): BoardItem | null {
  const itemId = anchor.key.startsWith('item:') ? anchor.key.slice(5) : anchor.key;
  return props.itemsById.get(itemId) ?? null;
}

function pinHighlighted(anchor: BoardAnchor): boolean {
  if (anchor.spotId != null) {
    return props.highlightedKeys.has(`spots:${anchor.spotId}`);
  }

  const item = pinItem(anchor);

  return item ? props.highlightedKeys.has(`${item.domain}:${item.entityId}`) : false;
}

function pinIcon(anchor: BoardAnchor): {
  icon: BoardItem['kind'];
  tabler: import('../../utils/icon').IconDef | null;
} {
  if (anchor.spotId != null) {
    return { icon: 'spot', tabler: spotCategoryMeta(anchor.category).tabler };
  }

  const item = pinItem(anchor);

  if (!item) {
    return { icon: 'spot', tabler: spotCategoryMeta(null).tabler };
  }

  switch (item.kind) {
    case 'excursion':
      return { icon: 'excursion', tabler: SCHEDULE_CATEGORY_META.excursion.tabler };
    case 'diary':
      return { icon: 'diary', tabler: SECTION_ICON_DEFS.diary };
    case 'photo':
      return { icon: 'photo', tabler: SECTION_ICON_DEFS.photos };
    case 'note':
      return { icon: 'note', tabler: SECTION_ICON_DEFS.notes };
    case 'schedule':
      return { icon: 'schedule', tabler: ACTION_ICONS.today };
    default:
      return { icon: 'spot', tabler: spotCategoryMeta(item.category).tabler };
  }
}

function pinGroup(
  icon: 'spot' | 'excursion' | 'diary' | 'photo' | 'note' | 'schedule'
): 'categories' | 'navigation' | 'actions' {
  if (icon === 'spot' || icon === 'excursion') {
    return 'categories';
  }

  if (icon === 'diary' || icon === 'photo' || icon === 'note') {
    return 'navigation';
  }

  return 'actions';
}

function onPinClick(anchor: BoardAnchor) {
  if (!map) {
    return;
  }

  userHasInteracted = true;

  if (map.getZoom() < CARDS_MIN_ZOOM) {
    map.setView([anchor.lat, anchor.lng], CARDS_MIN_ZOOM + 1);
    return;
  }

  const cluster = props.layout.clusters.find((entry) => entry.anchorKey === anchor.key);

  if (cluster && cluster.hidden.length > 0) {
    toggleCluster(cluster.id);
  }
}

function pinStyle(anchor: BoardAnchor) {
  const point = anchorPoints.value[anchor.key];

  if (!point) {
    return { display: 'none' };
  }

  return { left: `${point.x}px`, top: `${point.y}px` };
}

function cardStyle(cluster: RenderedCluster, card: RenderedCard) {
  return {
    left: `${cluster.x + card.placement.x}px`,
    top: `${cluster.y + card.placement.y}px`,
    zIndex: String(card.placement.zIndex),
    '--board-rotation': `${card.placement.rotation}deg`,
  };
}

function moreStyle(cluster: RenderedCluster) {
  return {
    left: `${cluster.x + 58}px`,
    top: `${cluster.y + 42}px`,
  };
}

function onSave(item: BoardItem, field: 'title' | 'text', value: string) {
  emit('save', item, field, value);
}

function zoomIn() {
  userHasInteracted = true;
  map?.zoomIn();
}

function zoomOut() {
  userHasInteracted = true;
  map?.zoomOut();
}

function fitAll() {
  userHasInteracted = false;
  fitToAnchors();
}

function initMap() {
  if (!mapEl.value || disposed) {
    return;
  }

  map = leaflet.map(mapEl.value, {
    zoomControl: false,
    attributionControl: true,
    scrollWheelZoom: props.isFullscreen,
    doubleClickZoom: true,
    touchZoom: true,
    dragging: true,
    zoomSnap: 0.5,
    minZoom: 2,
    maxZoom: 19,
  });
  leaflet
    .tileLayer(TILE_URL, {
      maxZoom: 19,
      attribution: TILE_ATTRIBUTION,
    })
    .addTo(map);
  map.on('move zoom resize zoomend', scheduleProjection);
  map.on('dragstart', markUserInteraction);
  mapEl.value?.addEventListener('wheel', markUserInteraction, { passive: true });
  mapEl.value?.addEventListener('touchstart', markUserInteraction, { passive: true });
  mapEl.value?.addEventListener('keydown', markUserInteraction);
  map.invalidateSize();
  fitToAnchors();
  updateProjections();

  if (stageEl.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      map?.invalidateSize();

      if (!userHasInteracted) {
        fitToAnchors();
      }

      scheduleProjection();
    });
    resizeObserver.observe(stageEl.value);
  }

  window.addEventListener('resize', onWindowResize);
}

function markUserInteraction() {
  userHasInteracted = true;
}

function onWindowResize() {
  map?.invalidateSize();

  if (!userHasInteracted) {
    fitToAnchors();
  }

  scheduleProjection();
}

const anchorSignature = computed(() =>
  props.layout.anchors.map((anchor) => `${anchor.key}:${anchor.lat}:${anchor.lng}`).join('|')
);

watch(anchorSignature, () => {
  if (map) {
    if (!userHasInteracted) {
      fitToAnchors();
    }

    scheduleProjection();
  }
});

watch(
  () => props.layout,
  () => {
    scheduleProjection();
  }
);

watch(
  () => props.isFullscreen,
  (fullscreen) => {
    if (!map) {
      return;
    }

    if (fullscreen) {
      map.scrollWheelZoom.enable();
    } else {
      map.scrollWheelZoom.disable();
    }

    nextTick(() => {
      map?.invalidateSize();

      if (!userHasInteracted) {
        fitToAnchors();
      }

      scheduleProjection();
    });
  }
);

onMounted(async () => {
  await nextTick();
  initMap();
});

onBeforeUnmount(() => {
  disposed = true;

  if (rafId != null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  resizeObserver?.disconnect();
  resizeObserver = null;
  window.removeEventListener('resize', onWindowResize);
  mapEl.value?.removeEventListener('wheel', markUserInteraction);
  mapEl.value?.removeEventListener('touchstart', markUserInteraction);
  mapEl.value?.removeEventListener('keydown', markUserInteraction);

  if (!map) {
    return;
  }

  map.off();
  map.remove();
  map = null;
});

defineExpose({ zoomIn, zoomOut, fitAll });
</script>

<template>
  <div ref="stageEl" class="board-map" :class="{ 'board-map--fullscreen': isFullscreen }">
    <div ref="mapEl" class="board-map-leaflet" role="region" aria-label="Reiseposter-Karte" />

    <div class="board-map-overlay">
      <svg class="board-map-svg" aria-hidden="true">
        <polyline
          v-for="route in routeLines"
          :key="route.id"
          :points="route.points"
          class="board-route-line"
          :class="{ 'board-route-line--fallback': route.isFallback }"
        />
        <line
          v-for="thread in threadLines"
          :key="thread.id"
          :x1="thread.x1"
          :y1="thread.y1"
          :x2="thread.x2"
          :y2="thread.y2"
          class="board-thread-line"
        />
      </svg>

      <div
        v-for="route in routeLines"
        :key="`flag-${route.id}`"
        class="board-route-flag"
        :style="{ left: `${route.endX}px`, top: `${route.endY}px` }"
        aria-hidden="true"
      >
        <AppIcon :icon="SCHEDULE_CATEGORY_META.excursion.tabler" :size="12" group="categories" />
      </div>

      <div v-if="dayChips.length" class="board-map-days" role="group" aria-label="Tage">
        <button
          v-for="chip in dayChips"
          :key="chip.date"
          type="button"
          class="board-map-day-chip"
          :title="`Auf ${chip.stamp} fokussieren`"
          @click="focusDay(chip.date)"
        >
          {{ chip.stamp }}
        </button>
      </div>

      <div
        v-for="anchor in layout.anchors"
        :key="anchor.key"
        class="board-pin-anchor"
        :style="pinStyle(anchor)"
      >
        <div
          class="board-pin"
          :class="{
            'board-pin--stamp': anchor.isAccommodation,
            'board-pin--highlight': pinHighlighted(anchor),
          }"
        >
          <button
            type="button"
            class="board-pin-hit"
            :aria-label="
              anchor.isAccommodation ? `Basislager ${anchor.title}` : `Karte: ${anchor.title}`
            "
            @click="onPinClick(anchor)"
          >
            <span class="board-pin-icon">
              <AppIcon
                :icon="pinIcon(anchor).tabler ?? spotCategoryMeta(null).tabler"
                :size="15"
                :group="pinGroup(pinIcon(anchor).icon)"
              />
            </span>
            <span v-if="anchor.isAccommodation" class="board-pin-stamp">Basislager</span>
          </button>
          <BoardEditableText
            v-if="pinItem(anchor)"
            class="board-pin-name"
            :value="anchor.title"
            :editable="!isGuest"
            placeholder="Name"
            :aria-label="`${anchor.title} bearbeiten`"
            @save="(value) => emit('save', pinItem(anchor)!, 'title', value)"
          />
          <span v-else class="board-pin-name board-pin-name--static">{{ anchor.title }}</span>
        </div>
      </div>

      <template v-for="cluster in renderedClusters" :key="`cluster-${cluster.id}`">
        <div
          v-for="card in cluster.cards"
          :key="`${cluster.id}:${card.placement.itemId}`"
          class="board-cluster-card"
          :style="cardStyle(cluster, card)"
        >
          <BoardCard
            :item="card.item"
            :is-guest="isGuest"
            :highlighted="highlightedKeys.has(`${card.item.domain}:${card.item.entityId}`)"
            :trip-start-date="tripStartDate"
            @save="(field, value) => onSave(card.item, field, value)"
            @edit="emit('edit', card.item)"
            @open-media="emit('open-media', card.item)"
          />
        </div>
        <button
          v-if="cluster.overflowCount > 0"
          type="button"
          class="board-cluster-more"
          :style="moreStyle(cluster)"
          :aria-label="
            cluster.expanded
              ? 'Weitere Einträge ausblenden'
              : `${cluster.overflowCount} weitere Einträge anzeigen`
          "
          :aria-expanded="cluster.expanded"
          @click.stop="toggleCluster(cluster.id)"
        >
          {{ cluster.expanded ? '−' : `+${cluster.overflowCount}` }}
        </button>
      </template>
    </div>

    <div v-if="!showCards" class="board-map-hint" aria-hidden="true">
      Hineinzoomen zeigt die Pinnwand-Karten
    </div>

    <div class="board-map-controls">
      <IconButton
        :icon="ACTION_ICONS.add"
        size="sm"
        variant="secondary"
        title="Hineinzoomen"
        aria-label="Hineinzoomen"
        @click="zoomIn"
      />
      <IconButton
        :icon="ACTION_ICONS.minus"
        size="sm"
        variant="secondary"
        title="Herauszoomen"
        aria-label="Herauszoomen"
        @click="zoomOut"
      />
      <IconButton
        :icon="ACTION_ICONS.fitAll"
        size="sm"
        variant="secondary"
        title="Alle Orte anzeigen"
        aria-label="Alle Orte anzeigen"
        @click="fitAll"
      />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.board-map {
  position: relative;
  width: 100%;
  height: clamp(260px, 42vh, 460px);
  border: 1px solid var(--color-board-line);
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: var(--color-board-paper-sunken);
}

.board-map--fullscreen {
  height: 100%;
  min-height: 0;
  border-radius: 0;
  flex: 1 1 auto;
}

.board-map-leaflet {
  position: absolute;
  inset: 0;
  z-index: 0;
  background: var(--color-board-paper-sunken);
}

.board-map-leaflet :deep(.leaflet-tile-pane) {
  filter: var(--color-board-map-filter);
}

.board-map-leaflet :deep(.leaflet-control-attribution) {
  background: color-mix(in srgb, var(--color-board-paper-raised) 86%, transparent);
  color: var(--color-board-ink-muted);
  font-size: 0.58rem;
}

.board-map-leaflet :deep(.leaflet-control-attribution a) {
  color: var(--color-board-pin);
}

.board-map-overlay {
  position: absolute;
  inset: 0;
  z-index: 500;
  pointer-events: none;
}

.board-map-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.board-route-line {
  fill: none;
  stroke: var(--color-board-pin);
  stroke-width: 2.5;
  stroke-dasharray: 7 5;
  stroke-linecap: round;
  opacity: 0.85;
}

.board-route-line--fallback {
  stroke-dasharray: 3 6;
  opacity: 0.65;
}

.board-thread-line {
  stroke: var(--color-board-thread);
  stroke-width: 1.2;
  stroke-dasharray: 2 3;
  opacity: 0.75;
}

.board-route-flag {
  position: absolute;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin: -10px 0 0 -10px;
  border-radius: var(--radius-pill);
  background: var(--color-board-pin);
  color: var(--color-board-paper-raised);
  box-shadow: 0 2px 5px var(--color-board-shadow);
  pointer-events: none;
}

.board-map-days {
  position: absolute;
  top: var(--space-xs);
  left: var(--space-xs);
  right: 56px;
  display: flex;
  flex-wrap: nowrap;
  gap: var(--space-2xs);
  overflow-x: auto;
  padding-bottom: 2px;
  pointer-events: auto;
  scrollbar-width: thin;
}

.board-map-day-chip {
  flex: 0 0 auto;
  min-height: 32px;
  padding: 4px 10px;
  border: 1px dashed var(--color-board-stamp);
  border-radius: var(--radius-2xs);
  background: color-mix(in srgb, var(--color-board-paper-raised) 88%, transparent);
  color: var(--color-board-stamp);
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  white-space: nowrap;
  cursor: pointer;
}

.board-pin-anchor {
  position: absolute;
  transform: translate(-50%, -50%);
  pointer-events: auto;
}

.board-pin {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 200px;
  min-height: 32px;
  padding: 3px 8px 3px 4px;
  border: 1px solid var(--color-board-line);
  border-radius: var(--radius-pill);
  background: var(--color-board-paper-raised);
  color: var(--color-board-ink);
  box-shadow: 0 3px 8px var(--color-board-shadow);
  font: inherit;
}

.board-pin-hit {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.board-pin-hit:focus-visible {
  outline: var(--focus-ring-width) solid var(--focus-ring-color);
  outline-offset: var(--focus-ring-offset);
  border-radius: var(--radius-pill);
}

.board-pin--stamp {
  border-style: dashed;
  border-color: var(--color-board-stamp);
  border-radius: var(--radius-2xs);
  background: var(--color-board-paper);
}

.board-pin--highlight {
  border-color: var(--color-success);
  box-shadow:
    0 0 0 2px var(--color-success),
    0 6px 14px -4px color-mix(in srgb, var(--color-success) 40%, transparent);
}

.board-pin-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-board-accent) 24%, transparent);
  color: var(--color-board-pin);
}

.board-pin-stamp {
  flex-shrink: 0;
  padding: 1px 5px;
  border: 1px solid var(--color-board-stamp);
  border-radius: var(--radius-2xs);
  color: var(--color-board-stamp);
  font-size: 0.58rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.board-pin-name {
  min-width: 0;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.72rem;
  font-weight: 700;
}

.board-pin-name--static {
  display: inline-block;
}

@media (hover: none) {
  .board-pin-hit,
  .board-pin :deep(.board-editable--editable) {
    min-height: 44px;
    align-content: center;
  }
}

.board-cluster-card {
  position: absolute;
  transform: translate(-50%, -50%) rotate(var(--board-rotation, 0deg));
  pointer-events: auto;
  transition: transform 0.18s ease;
}

.board-cluster-card:hover,
.board-cluster-card:focus-within {
  z-index: 900 !important;
  transform: translate(-50%, -50%) rotate(0deg) scale(1.03);
}

.board-cluster-more {
  position: absolute;
  z-index: 850;
  min-width: 32px;
  min-height: 32px;
  padding: 2px 8px;
  border: 1px solid var(--color-board-pin);
  border-radius: var(--radius-pill);
  background: var(--color-board-pin);
  color: var(--color-board-paper-raised);
  font-size: 0.72rem;
  font-weight: 800;
  cursor: pointer;
  pointer-events: auto;
  box-shadow: 0 3px 8px var(--color-board-shadow);
}

.board-map-hint {
  position: absolute;
  left: 50%;
  bottom: var(--space-xs);
  transform: translateX(-50%);
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-board-paper-raised) 90%, transparent);
  color: var(--color-board-ink-muted);
  font-size: 0.68rem;
  pointer-events: none;
  z-index: 501;
}

.board-map-controls {
  position: absolute;
  right: var(--space-xs);
  bottom: 28px;
  z-index: 600;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.board-map-controls :deep(.btn) {
  min-width: 36px;
  min-height: 36px;
}

@media (hover: none) {
  .board-map-day-chip,
  .board-cluster-more,
  .board-map-controls :deep(.btn),
  .board-pin-hit {
    min-width: 44px;
    min-height: 44px;
  }

  .board-pin :deep(.board-editable--editable) {
    display: inline-flex;
    align-items: center;
  }
}

@include media-down('tablet-sm') {
  .board-map {
    height: clamp(220px, 38vh, 340px);
  }

  .board-cluster-card {
    transform: translate(-50%, -50%) scale(0.86) rotate(var(--board-rotation, 0deg));
  }

  .board-cluster-card:hover,
  .board-cluster-card:focus-within {
    transform: translate(-50%, -50%) scale(0.9) rotate(0deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .board-cluster-card {
    transition: none;
  }
}
</style>
