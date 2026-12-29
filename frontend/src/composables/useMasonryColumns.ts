import { onUnmounted, ref, watch, type Ref } from 'vue';
import type { Note } from '../api/types';
import { stripHtml } from '../utils/richText';

export const DEFAULT_MIN_COLUMN_WIDTH = 280;
export const DEFAULT_COLUMN_GAP = 12;

const BASE_NOTE_CARD_WEIGHT = 100;
const TITLE_WEIGHT = 32;
const TAGS_WEIGHT = 34;
const CONTENT_CHARS_PER_LINE = 34;
const CONTENT_LINE_HEIGHT = 24;
const MIN_CONTENT_WEIGHT = 36;
const MAX_CONTENT_WEIGHT = 296;

export interface MasonryColumnItem<T> {
  item: T;
  originalIndex: number;
}

export interface UseMasonryColumnCountOptions {
  minColumnWidth?: number;
  gap?: number;
}

/**
 * Berechnet die Anzahl der Spalten für ein horizontales Masonry-Layout anhand der
 * verfügbaren Container-Breite.
 */
export function calculateMasonryColumnCount(
  containerWidth: number,
  minColumnWidth = DEFAULT_MIN_COLUMN_WIDTH,
  gap = DEFAULT_COLUMN_GAP
): number {
  if (containerWidth <= 0) {
    return 1;
  }

  return Math.max(1, Math.floor((containerWidth + gap) / (minColumnWidth + gap)));
}

/**
 * Verteilt Einträge im Google-Keep-Stil auf Spalten: Die erste Zeile wird von links nach
 * rechts gefüllt, jede weitere Karte landet in der aktuell kürzesten Spalte (bei Gleichstand
 * weiter links).
 */
export function distributeMasonryColumns<T>(
  items: readonly T[],
  columnCount: number,
  getWeight: (item: T) => number
): MasonryColumnItem<T>[][] {
  const safeCount = Math.max(1, Math.floor(columnCount));
  const columns: MasonryColumnItem<T>[][] = Array.from({ length: safeCount }, () => []);
  const heights = Array.from({ length: safeCount }, () => 0);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let targetColumn = 0;

    for (let j = 1; j < safeCount; j++) {
      if (heights[j] < heights[targetColumn]) {
        targetColumn = j;
      }
    }

    columns[targetColumn].push({ item, originalIndex: i });
    heights[targetColumn] += Math.max(1, getWeight(item));
  }

  return columns;
}

/**
 * Schätzt die relative Kartenhöhe einer Notiz im Übersichtsmodus (inkl. Begrenzung der
 * Inhaltsvorschau auf MAX_CONTENT_WEIGHT), damit Spalten auch bei gemischten Notizlängen
 * ausgewogen befüllt werden.
 */
export function estimateNoteCardWeight(note: Pick<Note, 'title' | 'content' | 'tags'>): number {
  const plainLength = stripHtml(note.content).trim().length;
  const estimatedLines = Math.ceil(plainLength / CONTENT_CHARS_PER_LINE);
  const contentWeight = Math.min(
    MAX_CONTENT_WEIGHT,
    Math.max(MIN_CONTENT_WEIGHT, estimatedLines * CONTENT_LINE_HEIGHT)
  );

  let weight = BASE_NOTE_CARD_WEIGHT + contentWeight;

  if (note.title?.trim()) {
    weight += TITLE_WEIGHT;
  }

  if ((note.tags?.length ?? 0) > 0) {
    weight += TAGS_WEIGHT;
  }

  return weight;
}

/**
 * Beobachtet die Breite eines Containers per ResizeObserver und liefert die passende
 * Spaltenanzahl für ein horizontales Masonry-Layout.
 */
export function useMasonryColumnCount(
  containerRef: Ref<HTMLElement | null>,
  options: UseMasonryColumnCountOptions = {}
) {
  const minColumnWidth = options.minColumnWidth ?? DEFAULT_MIN_COLUMN_WIDTH;
  const gap = options.gap ?? DEFAULT_COLUMN_GAP;
  const columnCount = ref(1);

  let observer: ResizeObserver | null = null;

  function updateCount(width: number) {
    columnCount.value = calculateMasonryColumnCount(width, minColumnWidth, gap);
  }

  function disconnectObserver() {
    observer?.disconnect();
    observer = null;
  }

  watch(
    containerRef,
    (el) => {
      disconnectObserver();

      if (!el) {
        return;
      }

      updateCount(el.clientWidth);

      if (typeof ResizeObserver === 'undefined') {
        return;
      }

      observer = new ResizeObserver((entries) => {
        const entry = entries[0];

        if (!entry) {
          return;
        }

        updateCount(entry.contentRect.width);
      });
      observer.observe(el);
    },
    { immediate: true }
  );

  onUnmounted(disconnectObserver);

  return { columnCount };
}
