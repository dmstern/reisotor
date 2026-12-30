import type { LocationTrack, Spot } from '../api/types';
import { formatDate, ISO_DATE_LENGTH, toLocalDateString } from './dateFormat';
import { expandDateRange } from './photoLinkRecommendations';

const COMPACT_SINGLE_COUNT = 1;
const COMPACT_PAIR_COUNT = 2;

export interface DateRange {
  start: string;
  end?: string | null;
}

function normalizeIsoDate(raw?: string | null): string {
  const trimmed = raw?.trim() ?? '';

  if (trimmed.length < ISO_DATE_LENGTH) {
    return '';
  }

  return trimmed.slice(0, ISO_DATE_LENGTH);
}

export function isDateInRange(date: string, range: DateRange): boolean {
  const normalizedDate = normalizeIsoDate(date);
  const start = normalizeIsoDate(range.start);

  if (!normalizedDate || !start) {
    return false;
  }

  const normalizedEnd = normalizeIsoDate(range.end);
  const end = normalizedEnd && normalizedEnd >= start ? normalizedEnd : start;

  return normalizedDate >= start && normalizedDate <= end;
}

export function isDateInRanges(date: string, ranges: readonly DateRange[]): boolean {
  return ranges.some((range) => isDateInRange(date, range));
}

export function isDateInAccommodationStay(
  spot: Pick<Spot, 'category' | 'start_date' | 'end_date'>,
  date: string
): boolean {
  if (!date || spot.category !== 'Unterkunft' || !spot.start_date) {
    return false;
  }

  return isDateInRange(date, { start: spot.start_date, end: spot.end_date });
}

export function getSpotDirectDates(spot: Pick<Spot, 'dates'>): string[] {
  const dates = new Set<string>();

  for (const entry of spot.dates ?? []) {
    const normalized = normalizeIsoDate(entry.date);

    if (normalized) {
      dates.add(normalized);
    }
  }

  return Array.from(dates).sort();
}

export function spotMatchesDate(spot: Pick<Spot, 'dates'>, targetDate?: string | null): boolean {
  const normalizedTarget = normalizeIsoDate(targetDate);

  if (!normalizedTarget) {
    return false;
  }

  return getSpotDirectDates(spot).includes(normalizedTarget);
}

export function spotHasDateMismatch(
  spot: Pick<Spot, 'category' | 'dates' | 'start_date' | 'end_date'>,
  targetDate?: string | null
): boolean {
  const normalizedTarget = normalizeIsoDate(targetDate);

  if (!normalizedTarget) {
    return false;
  }

  const directDates = getSpotDirectDates(spot);

  if (
    directDates.length === 0 ||
    directDates.includes(normalizedTarget) ||
    isDateInAccommodationStay(spot, normalizedTarget)
  ) {
    return false;
  }

  return true;
}

export function getTrackDates(track: Pick<LocationTrack, 'started_at' | 'ended_at'>): string[] {
  const start = new Date(track.started_at);

  if (Number.isNaN(start.getTime())) {
    return [];
  }

  const startDay = toLocalDateString(start);

  if (track.ended_at) {
    const end = new Date(track.ended_at);

    if (!Number.isNaN(end.getTime())) {
      const endDay = toLocalDateString(end);

      if (endDay > startDay) {
        return expandDateRange(startDay, endDay);
      }
    }
  }

  return [startDay];
}

export function trackMatchesDate(
  track: Pick<LocationTrack, 'started_at' | 'ended_at'>,
  targetDate?: string | null
): boolean {
  const normalizedTarget = normalizeIsoDate(targetDate);

  if (!normalizedTarget) {
    return false;
  }

  return getTrackDates(track).includes(normalizedTarget);
}

export function trackHasDateMismatch(
  track: Pick<LocationTrack, 'started_at' | 'ended_at'>,
  targetDate?: string | null
): boolean {
  const normalizedTarget = normalizeIsoDate(targetDate);

  if (!normalizedTarget) {
    return false;
  }

  const dates = getTrackDates(track);
  return dates.length > 0 && !dates.includes(normalizedTarget);
}

export function formatDatesCompact(dates: string[]): string {
  if (dates.length === 0) {
    return '';
  }

  if (dates.length === COMPACT_SINGLE_COUNT) {
    return formatDate(dates[0]);
  }

  if (dates.length === COMPACT_PAIR_COUNT) {
    return `${formatDate(dates[0], { includeYear: false })}, ${formatDate(dates[1], { includeYear: false })}`;
  }

  return `${formatDate(dates[0], { includeYear: false })}, ${formatDate(dates[1], { includeYear: false })}, +${dates.length - COMPACT_PAIR_COUNT}`;
}

export function formatDatesBadge(dates: string[], prefix: 'Geplant' | 'Vom'): string {
  if (dates.length === 0) {
    return '';
  }

  if (prefix === 'Vom') {
    return `Vom ${formatDatesCompact(dates)}`;
  }

  if (dates.length === COMPACT_SINGLE_COUNT) {
    return `Geplant am ${formatDate(dates[0])}`;
  }

  return `Geplant (${formatDatesCompact(dates)})`;
}

export function formatDatesFull(
  dates: string[],
  prefix: 'Geplant' | 'Vom' | 'Aufgezeichnet'
): string {
  if (dates.length === 0) {
    return '';
  }

  if (dates.length === COMPACT_SINGLE_COUNT) {
    if (prefix === 'Vom') {
      return `vom ${formatDate(dates[0])}`;
    }

    if (prefix === 'Aufgezeichnet') {
      return `aufgezeichnet am ${formatDate(dates[0])}`;
    }

    return `geplant am ${formatDate(dates[0])}`;
  }

  const joined = dates.map((entryDate) => formatDate(entryDate, { includeYear: false })).join(', ');

  if (prefix === 'Vom') {
    return `vom ${joined}`;
  }

  if (prefix === 'Aufgezeichnet') {
    return `aufgezeichnet (${joined})`;
  }

  return `geplant (${joined})`;
}
