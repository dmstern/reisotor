export const ACTIVITY_FIELD_LABELS: Record<string, string> = {
  title: 'Titel',
  note: 'Beschreibung',
  date: 'Datum',
  time: 'Uhrzeit',
  costs: 'Kosten',
  distance: 'Entfernung',
  transport: 'Verkehrsmittel',
  stations: 'Stationen',
  travel_details: 'Reisedetails',
  role: 'Tour-Typ',
  image: 'Bild',
  done: 'Status',
  guest_visible: 'Gast-Sichtbarkeit',
  diary: 'Tagebuch-Verknüpfung',
  category: 'Kategorie',
  location: 'Standort',
  address: 'Adresse',
  period: 'Zeitraum',
  checkin_checkout: 'Check-in/-out',
  contact: 'Kontakt',
  link: 'Link',
  attributes: 'Eigenschaften',
  attachments: 'Anhänge',
  comments: 'Kommentare',
  caption: 'Bildunterschrift',
};

const GUEST_HIDDEN_ACTIVITY_FIELDS = new Set(['costs', 'contact', 'attachments']);

const MAX_INLINE_FIELD_LABELS = 3;
const COMPACT_LEADING_LABELS = 2;

export function serializeChangedFields(fields?: string[] | null): string | null {
  if (!fields || fields.length === 0) {
    return null;
  }

  const unique: string[] = [];

  for (const field of fields) {
    if (
      typeof field !== 'string' ||
      !field ||
      !Object.prototype.hasOwnProperty.call(ACTIVITY_FIELD_LABELS, field)
    ) {
      continue;
    }

    if (!unique.includes(field)) {
      unique.push(field);
    }
  }

  if (unique.length === 0) {
    return null;
  }

  return JSON.stringify(unique);
}

export function parseChangedFields(raw: string | null | undefined): string[] {
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw) as unknown;

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

export function filterGuestVisibleChangedFields(fields: string[]): string[] {
  return fields.filter((field) => !GUEST_HIDDEN_ACTIVITY_FIELDS.has(field));
}

export function changedFieldLabels(fields: string[]): string[] {
  return fields
    .map((field) => ACTIVITY_FIELD_LABELS[field])
    .filter((label): label is string => Boolean(label));
}

export function formatActivityActionLabel(
  action: string,
  changedFields: string[],
  fallbackLabels: Record<string, string>
): string {
  if (action === 'updated' && changedFields.length > 0) {
    const labels = changedFieldLabels(changedFields);

    if (labels.length === 1) {
      return `${labels[0]} geändert`;
    }

    if (labels.length === 2) {
      return `${labels[0]} & ${labels[1]} geändert`;
    }

    if (labels.length === MAX_INLINE_FIELD_LABELS) {
      return `${labels[0]}, ${labels[1]} & ${labels[2]} geändert`;
    }

    if (labels.length > MAX_INLINE_FIELD_LABELS) {
      const remaining = labels.length - COMPACT_LEADING_LABELS;
      return `${labels[0]}, ${labels[1]} & ${remaining} weitere Felder geändert`;
    }
  }

  return fallbackLabels[action] ?? 'etwas geändert';
}

function normStr(value: unknown): string {
  if (value == null) {
    return '';
  }

  return String(value).trim();
}

function normNum(value: unknown): number | null {
  if (value == null || value === '') {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normAmount(value: unknown): number | null {
  const parsed = normNum(value);

  if (parsed == null || parsed <= 0) {
    return null;
  }

  return parsed;
}

function normBool(value: unknown): boolean {
  return Boolean(value);
}

function arraysEqual(left: number[], right: number[]): boolean {
  if (left.length !== right.length) {
    return false;
  }

  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) {
      return false;
    }
  }

  return true;
}

function isTilePreviewUrl(value: unknown): boolean {
  const url = normStr(value);
  return url.includes('/tile') || url.includes('tile.openstreetmap.org');
}

export interface IdeaDiffSnapshot {
  row: Record<string, unknown>;
  spotIds: number[];
  legs: Record<string, unknown>[];
  diaryChanged?: boolean;
}

const NUMERIC_LEG_KEYS = new Set(['paid_by_user_id', 'distance_meters', 'duration_seconds']);

function projectLegs(
  legs: Record<string, unknown>[],
  keys: string[]
): Record<string, string | number | null>[] {
  const projectedLegs: Record<string, string | number | null>[] = [];

  for (const leg of legs) {
    const projected: Record<string, string | number | null> = {};
    let hasValue = false;

    for (const key of keys) {
      const raw = leg[key];
      let value: string | number | null;

      if (key === 'amount') {
        value = normAmount(raw);
      } else if (NUMERIC_LEG_KEYS.has(key)) {
        value = normNum(raw);
      } else {
        value = normStr(raw);
      }

      if (value !== null && value !== '') {
        hasValue = true;
      }

      projected[key] = value;
    }

    if (!hasValue) {
      continue;
    }

    projectedLegs.push({
      from_spot_id: normNum(leg.from_spot_id),
      to_spot_id: normNum(leg.to_spot_id),
      ...projected,
    });
  }

  return projectedLegs;
}

function legProjectionChanged(
  beforeLegs: Record<string, unknown>[],
  afterLegs: Record<string, unknown>[],
  keys: string[]
): boolean {
  return (
    JSON.stringify(projectLegs(beforeLegs, keys)) !== JSON.stringify(projectLegs(afterLegs, keys))
  );
}

export function diffIdeaChangedFields(before: IdeaDiffSnapshot, after: IdeaDiffSnapshot): string[] {
  const fields: string[] = [];
  const beforeRow = before.row;
  const afterRow = after.row;

  if (normStr(beforeRow.title) !== normStr(afterRow.title)) {
    fields.push('title');
  }

  if (normStr(beforeRow.note) !== normStr(afterRow.note)) {
    fields.push('note');
  }

  if (normStr(beforeRow.date) !== normStr(afterRow.date)) {
    fields.push('date');
  }

  if (normStr(beforeRow.role) !== normStr(afterRow.role)) {
    fields.push('role');
  }

  if (normStr(beforeRow.image_url) !== normStr(afterRow.image_url)) {
    fields.push('image');
  }

  if (normBool(beforeRow.done) !== normBool(afterRow.done)) {
    fields.push('done');
  }

  if (normBool(beforeRow.guest_visible) !== normBool(afterRow.guest_visible)) {
    fields.push('guest_visible');
  }

  if (!arraysEqual(before.spotIds, after.spotIds)) {
    fields.push('stations');
  }

  const topCostsChanged =
    normAmount(beforeRow.amount) !== normAmount(afterRow.amount) ||
    normNum(beforeRow.paid_by_user_id) !== normNum(afterRow.paid_by_user_id);

  if (
    topCostsChanged ||
    legProjectionChanged(before.legs, after.legs, ['amount', 'paid_by_user_id'])
  ) {
    fields.push('costs');
  }

  if (legProjectionChanged(before.legs, after.legs, ['distance_meters'])) {
    fields.push('distance');
  }

  const topTimeChanged =
    normStr(beforeRow.departure_time) !== normStr(afterRow.departure_time) ||
    normStr(beforeRow.arrival_time) !== normStr(afterRow.arrival_time);

  if (
    topTimeChanged ||
    legProjectionChanged(before.legs, after.legs, [
      'departure_time',
      'arrival_time',
      'duration_seconds',
    ])
  ) {
    fields.push('time');
  }

  const topTransportChanged =
    normStr(beforeRow.transport_type) !== normStr(afterRow.transport_type);

  if (
    topTransportChanged ||
    legProjectionChanged(before.legs, after.legs, [
      'transport_type',
      'routing_profile',
      'route_geometry',
    ])
  ) {
    fields.push('transport');
  }

  const topTravelDetailsChanged =
    normStr(beforeRow.checkin_info) !== normStr(afterRow.checkin_info) ||
    normStr(beforeRow.seat) !== normStr(afterRow.seat) ||
    normStr(beforeRow.luggage) !== normStr(afterRow.luggage) ||
    normStr(beforeRow.ticket_link) !== normStr(afterRow.ticket_link);

  if (
    topTravelDetailsChanged ||
    legProjectionChanged(before.legs, after.legs, [
      'checkin_info',
      'seat',
      'luggage',
      'ticket_link',
      'note',
    ])
  ) {
    fields.push('travel_details');
  }

  if (after.diaryChanged) {
    fields.push('diary');
  }

  return fields;
}

export interface SpotDiffSnapshot {
  row: Record<string, unknown>;
  dates: { date: string; done?: number | boolean }[];
  diaryChanged?: boolean;
}

function sortedDateStrings(dates: { date: string; done?: number | boolean }[]): string[] {
  return [...new Set(dates.map((entry) => normStr(entry.date)).filter(Boolean))].sort();
}

function sortedDateDonePairs(dates: { date: string; done?: number | boolean }[]): string[] {
  return dates.map((entry) => `${normStr(entry.date)}:${normBool(entry.done) ? '1' : '0'}`).sort();
}

export function diffSpotChangedFields(before: SpotDiffSnapshot, after: SpotDiffSnapshot): string[] {
  const fields: string[] = [];
  const beforeRow = before.row;
  const afterRow = after.row;

  if (normStr(beforeRow.title) !== normStr(afterRow.title)) {
    fields.push('title');
  }

  if (normStr(beforeRow.category) !== normStr(afterRow.category)) {
    fields.push('category');
  }

  if (normStr(beforeRow.note) !== normStr(afterRow.note)) {
    fields.push('note');
  }

  const locationChanged =
    normStr(beforeRow.maps_link) !== normStr(afterRow.maps_link) ||
    normNum(beforeRow.lat) !== normNum(afterRow.lat) ||
    normNum(beforeRow.lng) !== normNum(afterRow.lng) ||
    normBool(beforeRow.is_home) !== normBool(afterRow.is_home);

  const imageChanged = normStr(beforeRow.image_url) !== normStr(afterRow.image_url);
  const onlyTilePreviewUpdated =
    imageChanged &&
    locationChanged &&
    isTilePreviewUrl(beforeRow.image_url) &&
    isTilePreviewUrl(afterRow.image_url);

  if (imageChanged && !onlyTilePreviewUpdated) {
    fields.push('image');
  }

  if (locationChanged) {
    fields.push('location');
  }

  if (normStr(beforeRow.address) !== normStr(afterRow.address)) {
    fields.push('address');
  }

  if (
    normStr(beforeRow.start_date) !== normStr(afterRow.start_date) ||
    normStr(beforeRow.end_date) !== normStr(afterRow.end_date)
  ) {
    fields.push('period');
  }

  if (
    normStr(beforeRow.checkin) !== normStr(afterRow.checkin) ||
    normStr(beforeRow.checkout) !== normStr(afterRow.checkout)
  ) {
    fields.push('checkin_checkout');
  }

  if (normStr(beforeRow.contact) !== normStr(afterRow.contact)) {
    fields.push('contact');
  }

  if (
    normAmount(beforeRow.amount) !== normAmount(afterRow.amount) ||
    normNum(beforeRow.paid_by_user_id) !== normNum(afterRow.paid_by_user_id)
  ) {
    fields.push('costs');
  }

  if (normStr(beforeRow.link) !== normStr(afterRow.link)) {
    fields.push('link');
  }

  if (
    normStr(beforeRow.vegan) !== normStr(afterRow.vegan) ||
    normStr(beforeRow.wheelchair) !== normStr(afterRow.wheelchair)
  ) {
    fields.push('attributes');
  }

  if (
    JSON.stringify(sortedDateStrings(before.dates)) !==
    JSON.stringify(sortedDateStrings(after.dates))
  ) {
    fields.push('date');
  }

  if (
    normBool(beforeRow.done) !== normBool(afterRow.done) ||
    JSON.stringify(sortedDateDonePairs(before.dates)) !==
      JSON.stringify(sortedDateDonePairs(after.dates))
  ) {
    fields.push('done');
  }

  if (normBool(beforeRow.guest_visible) !== normBool(afterRow.guest_visible)) {
    fields.push('guest_visible');
  }

  if (after.diaryChanged) {
    fields.push('diary');
  }

  return fields;
}
