import type { FastifyPluginAsync } from 'fastify';
import { db, resolveExpenseBudgetId } from '../db/index.js';
import { fetchPlacePreview, resolveLatLng, tilePreviewUrl } from '../utils/mapsLink.js';
import { isBookingLinkUrl, fetchAccommodationPreview } from '../utils/bookingLink.js';
import {
  isExternalPlaceLinkUrl,
  fetchExternalPlacePreview,
  type PlaceAttribute,
  type PlaceLinkProviderId,
} from '../utils/placeLink.js';
import { cleanExternalUrl } from '../utils/webMetadata.js';
import { fetchPlacePhotos } from '../utils/placePhoto.js';
import { localizeImageUrl } from '../utils/remoteImage.js';
import { associateUploadWithTrip } from '../uploadRegistry.js';
import {
  isTripGuest,
  requireTripMember,
  requireTripParticipant,
  resolveBooleanFlag,
  resolveGuestVisibleFlag,
} from '../tripAccess.js';
import { recordActivity } from '../activity.js';
import { diffSpotChangedFields } from '../activityFields.js';
import { sanitizeHtml } from '../utils/sanitizeHtml.js';
import { ensureTripCategory } from './tripCategories.js';
import { mapSpotCategoryToExpenseCategory } from '../utils/standardCategories.js';
import { isUserRestricted } from '../registrationConfig.js';
import { syncPublishedDiaryLinksForSpot } from '../utils/diaryLinks.js';

interface SpotDateInput {
  date: string;
  done?: boolean | number;
}

interface SpotDateRow {
  id: number;
  trip_id: number;
  spot_id: number;
  date: string;
  done: number;
  created_at: string;
}

interface SpotBody {
  trip_id: number;
  title: string;
  image_url?: string;
  category?: string;
  note?: string;
  note_format?: 'html' | 'legacy';
  maps_link?: string;
  lat?: number;
  lng?: number;
  /** Heimat-Seite eines Orts (Flughafen/Bahnhof/Zuhause/…), unabhängig von der Kategorie – ein
   *  Flughafen kann sowohl der heimische Abflughafen als auch der Zielflughafen sein. Nur für Touren
   *  mit gesetzter role (ehemalige Reise-Etappen, siehe routes/ideas.ts) relevant, bei gewöhnlichen
   *  Spots ungenutzt. */
  is_home?: boolean;
  // Zusatzfelder vor allem für Spots der Kategorie "Unterkunft" (siehe Migrationskommentar in
  // db/index.ts, Verschmelzung von accommodation in spots); amount und paid_by_user_id gelten
  // für alle Spot-Kategorien.
  address?: string;
  start_date?: string;
  end_date?: string;
  checkin?: string;
  checkout?: string;
  contact?: string;
  amount?: number;
  paid_by_user_id?: number | null;
  link?: string | null;
  vegan?: 'only' | 'yes' | null;
  wheelchair?: 'yes' | 'limited' | null;
  dates?: SpotDateInput[];
  diary_ids?: number[];
  done?: boolean | number;
  guest_visible?: boolean | number;
}

interface SpotRow {
  id: number;
  trip_id: number;
  lat: number | null;
  lng: number | null;
  maps_link?: string | null;
  category: string | null;
  budget_expense_id: number | null;
  link?: string | null;
  vegan?: string | null;
  wheelchair?: string | null;
  guest_visible?: number;
}

function normalizeSpotVegan(value: unknown): 'only' | 'yes' | null {
  if (value === 'only' || value === 'yes') {
    return value;
  }

  return null;
}

function normalizeSpotWheelchair(value: unknown): 'yes' | 'limited' | null {
  if (value === 'yes' || value === 'limited') {
    return value;
  }

  return null;
}

function deriveSpotAttributesFromPreview(attributes?: PlaceAttribute[]): {
  vegan: 'only' | 'yes' | null;
  wheelchair: 'yes' | 'limited' | null;
} {
  if (!attributes || attributes.length === 0) {
    return { vegan: null, wheelchair: null };
  }

  let vegan: 'only' | 'yes' | null = null;

  if (attributes.includes('vegan')) {
    vegan = 'only';
  } else if (attributes.includes('veg_options') || attributes.includes('vegetarian')) {
    vegan = 'yes';
  }

  let wheelchair: 'yes' | 'limited' | null = null;

  if (attributes.includes('wheelchair_accessible')) {
    wheelchair = 'yes';
  } else if (attributes.includes('wheelchair_limited')) {
    wheelchair = 'limited';
  }

  return { vegan, wheelchair };
}

interface CommentBody {
  content: string;
}

interface PlanBudgetExpenseOptions {
  tripId: number;
  existingSpotId?: number | null;
  existingBudgetExpenseId: number | null;
  body: SpotBody;
}

function resolveSpotBudgetDate(
  isAccommodation: boolean,
  body: SpotBody,
  existingSpotId?: number | null
): string | null {
  if (isAccommodation) {
    return body.start_date ?? null;
  }

  if (Array.isArray(body.dates)) {
    const sortedDates = body.dates
      .map((entry) => entry.date?.trim())
      .filter((date): date is string => Boolean(date))
      .sort();

    return sortedDates[0] ?? null;
  }

  if (body.dates === undefined && existingSpotId != null) {
    const existingDates = selectSpotDatesBySpotStmt.all(existingSpotId) as SpotDateRow[];

    return existingDates[0]?.date ?? null;
  }

  return null;
}

/** Bestimmt, wie die verknüpfte Budget-Ausgabe aussehen soll, ohne bereits zu löschen – eine ggf.
 *  verwaiste alte Ausgabe wird erst gelöscht, NACHDEM die spots-Zeile nicht mehr per Foreign Key
 *  darauf verweist (sonst SQLITE_CONSTRAINT_FOREIGNKEY). Gilt für alle Spot-Kategorien, sobald
 *  amount > 0 und paid_by_user_id gesetzt sind. */
function planBudgetExpense({
  tripId,
  existingSpotId,
  existingBudgetExpenseId,
  body,
}: PlanBudgetExpenseOptions) {
  const hasAmount = body.amount != null && body.amount > 0 && body.paid_by_user_id != null;

  if (!hasAmount) {
    return { budgetExpenseId: null as number | null, staleIdToDelete: existingBudgetExpenseId };
  }

  const isAccommodation = body.category === 'Unterkunft';
  const expenseCategory = isAccommodation
    ? 'Unterkunft'
    : mapSpotCategoryToExpenseCategory(body.category);
  const expenseDate = resolveSpotBudgetDate(isAccommodation, body, existingSpotId);
  const expenseNote = isAccommodation
    ? 'Automatisch aus Unterkunft-Eintrag'
    : 'Automatisch aus Spot-Eintrag';
  const targetBudgetId = resolveExpenseBudgetId(
    tripId,
    existingBudgetExpenseId,
    body.paid_by_user_id
  );

  if (existingBudgetExpenseId) {
    db.prepare(
      'UPDATE budget_items SET title = ?, category = ?, amount = ?, paid_by_user_id = ?, date = ?, note = ?, budget_id = ? WHERE id = ?'
    ).run(
      body.title,
      expenseCategory,
      body.amount,
      body.paid_by_user_id,
      expenseDate,
      expenseNote,
      targetBudgetId,
      existingBudgetExpenseId
    );
    return { budgetExpenseId: existingBudgetExpenseId, staleIdToDelete: null };
  }

  const result = db
    .prepare(
      `INSERT INTO budget_items (trip_id, title, category, amount, paid_by_user_id, date, note, budget_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      tripId,
      body.title,
      expenseCategory,
      body.amount,
      body.paid_by_user_id,
      expenseDate,
      expenseNote,
      targetBudgetId
    );
  return { budgetExpenseId: result.lastInsertRowid as number, staleIdToDelete: null };
}

// Top-level pre-compiled statements for hot paths
const selectSpotsByTripStmt = db.prepare(
  'SELECT * FROM spots WHERE trip_id = ? AND deleted_at IS NULL ORDER BY title COLLATE NOCASE'
);
const selectGuestSpotsByTripStmt = db.prepare(
  'SELECT * FROM spots WHERE trip_id = ? AND deleted_at IS NULL AND guest_visible = 1 ORDER BY title COLLATE NOCASE'
);
const selectSpotByIdStmt = db.prepare('SELECT * FROM spots WHERE id = ?');
const selectSpotTripIdStmt = db.prepare(
  'SELECT id, trip_id, deleted_at, guest_visible FROM spots WHERE id = ?'
);
const updateSpotGuestVisibilityStmt = db.prepare('UPDATE spots SET guest_visible = ? WHERE id = ?');
const selectSpotForDeleteStmt = db.prepare(
  'SELECT trip_id, budget_expense_id FROM spots WHERE id = ?'
);
const softDeleteSpotStmt = db.prepare(
  'UPDATE spots SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL'
);
const softDeleteBudgetItemStmt = db.prepare(
  'UPDATE budget_items SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL'
);
const deleteBudgetItemStmt = db.prepare('DELETE FROM budget_items WHERE id = ?');

const selectSpotLikeStmt = db.prepare(
  'SELECT id FROM spot_likes WHERE spot_id = ? AND user_id = ?'
);
const deleteSpotLikeStmt = db.prepare('DELETE FROM spot_likes WHERE id = ?');
const insertSpotLikeStmt = db.prepare(
  'INSERT INTO spot_likes (spot_id, user_id, created_at) VALUES (?, ?, ?)'
);

const insertSpotCommentStmt = db.prepare(
  'INSERT INTO spot_comments (spot_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
);
const selectSpotCommentByIdStmt = db.prepare(
  `SELECT spot_comments.*, u.username AS author_username, u.avatar AS author_avatar,
     (SELECT COUNT(*) FROM spot_comment_likes WHERE comment_id = spot_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM spot_comment_likes WHERE comment_id = spot_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM spot_comments
   LEFT JOIN users u ON spot_comments.author_id = u.id
   WHERE spot_comments.id = ?`
);
const selectSpotCommentsByTripStmt = db.prepare(
  `SELECT spot_comments.*, u.username AS author_username, u.avatar AS author_avatar,
     (SELECT COUNT(*) FROM spot_comment_likes WHERE comment_id = spot_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM spot_comment_likes WHERE comment_id = spot_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM spot_comments
   JOIN spots ON spots.id = spot_comments.spot_id
   LEFT JOIN users u ON spot_comments.author_id = u.id
   WHERE spots.trip_id = ? AND spots.deleted_at IS NULL
   ORDER BY spot_comments.created_at ASC, spot_comments.id ASC`
);
const selectSpotCommentsByTripGuestStmt = db.prepare(
  `SELECT spot_comments.*, u.username AS author_username, u.avatar AS author_avatar,
     (SELECT COUNT(*) FROM spot_comment_likes WHERE comment_id = spot_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM spot_comment_likes WHERE comment_id = spot_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM spot_comments
   JOIN spots ON spots.id = spot_comments.spot_id
   LEFT JOIN users u ON spot_comments.author_id = u.id
   WHERE spots.trip_id = ? AND spots.deleted_at IS NULL AND spots.guest_visible = 1
   ORDER BY spot_comments.created_at ASC, spot_comments.id ASC`
);
const selectSpotCommentWithTripStmt = db.prepare(
  `SELECT spot_comments.id, spot_comments.author_id, spots.trip_id,
          spots.deleted_at, spots.guest_visible
   FROM spot_comments
   JOIN spots ON spots.id = spot_comments.spot_id
   WHERE spot_comments.id = ?`
);
const deleteSpotCommentStmt = db.prepare('DELETE FROM spot_comments WHERE id = ?');
const updateSpotCommentStmt = db.prepare(
  'UPDATE spot_comments SET content = ?, updated_at = ? WHERE id = ?'
);
const selectSpotCommentLikeStmt = db.prepare(
  'SELECT id FROM spot_comment_likes WHERE comment_id = ? AND user_id = ?'
);
const insertSpotCommentLikeStmt = db.prepare(
  'INSERT INTO spot_comment_likes (comment_id, user_id, created_at) VALUES (?, ?, ?)'
);
const deleteSpotCommentLikeStmt = db.prepare('DELETE FROM spot_comment_likes WHERE id = ?');
const countSpotCommentLikesStmt = db.prepare(
  'SELECT COUNT(*) as count FROM spot_comment_likes WHERE comment_id = ?'
);

const updateSpotDoneStmt = db.prepare('UPDATE spots SET done = ? WHERE id = ?');
const updateSpotDatesDoneBySpotStmt = db.prepare(
  'UPDATE spot_dates SET done = ? WHERE spot_id = ?'
);
const selectSpotDateByIdStmt = db.prepare('SELECT * FROM spot_dates WHERE id = ?');
const selectSpotDateBySpotAndDateStmt = db.prepare(
  'SELECT * FROM spot_dates WHERE spot_id = ? AND date = ?'
);
const selectSpotDatesBySpotStmt = db.prepare(
  'SELECT * FROM spot_dates WHERE spot_id = ? ORDER BY date ASC, id ASC'
);
const upsertSpotDateStmt = db.prepare(
  `INSERT INTO spot_dates (trip_id, spot_id, date, done)
   VALUES (?, ?, ?, ?)
   ON CONFLICT(spot_id, date) DO UPDATE SET done = excluded.done`
);
const upsertSpotDateKeepDoneStmt = db.prepare(
  `INSERT INTO spot_dates (trip_id, spot_id, date, done)
   VALUES (?, ?, ?, 0)
   ON CONFLICT(spot_id, date) DO NOTHING`
);
const deleteSpotDateStmt = db.prepare('DELETE FROM spot_dates WHERE id = ? AND spot_id = ?');
const updateSpotDateStmt = db.prepare('UPDATE spot_dates SET date = ?, done = ? WHERE id = ?');

function datesForSpots(spotIds: number[]): Map<number, SpotDateRow[]> {
  const map = new Map<number, SpotDateRow[]>();

  if (!spotIds.length) {
    return map;
  }

  const placeholders = spotIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT * FROM spot_dates WHERE spot_id IN (${placeholders}) ORDER BY date ASC, id ASC`
    )
    .all(...spotIds) as SpotDateRow[];

  for (const row of rows) {
    const list = map.get(row.spot_id) ?? [];
    list.push(row);
    map.set(row.spot_id, list);
  }

  return map;
}

function serializeSpot(
  row: Record<string, unknown>,
  preloadedDates?: SpotDateRow[],
  guestOnly = false
) {
  const id = Number(row.id);
  const dates = preloadedDates ?? (selectSpotDatesBySpotStmt.all(id) as SpotDateRow[]);

  if (guestOnly) {
    // Serverseitiges Stripping sensibler Felder (Unterkünfte & Kosten) für Gast-Sessions (#1027).
    const {
      amount: _amount,
      paid_by_user_id: _paidByUserId,
      budget_expense_id: _budgetExpenseId,
      contact: _contact,
      ...safeRow
    } = row;
    return { ...safeRow, dates };
  }

  return { ...row, dates };
}

const selectSpotBudgetRefStmt = db.prepare(
  'SELECT category, budget_expense_id FROM spots WHERE id = ?'
);
const updateBudgetItemDateStmt = db.prepare('UPDATE budget_items SET date = ? WHERE id = ?');

function syncSpotBudgetDate(spotId: number) {
  const spot = selectSpotBudgetRefStmt.get(spotId) as
    { category: string | null; budget_expense_id: number | null } | undefined;

  if (!spot?.budget_expense_id || spot.category === 'Unterkunft') {
    return;
  }

  const dates = selectSpotDatesBySpotStmt.all(spotId) as SpotDateRow[];
  updateBudgetItemDateStmt.run(dates[0]?.date ?? null, spot.budget_expense_id);
}

function syncSpotDates(spotId: number, tripId: number, dates: SpotDateInput[]) {
  const normalized = new Map<string, boolean | undefined>();

  for (const entry of dates) {
    const trimmed = entry.date?.trim();

    if (!trimmed) {
      continue;
    }

    normalized.set(trimmed, entry.done !== undefined ? Boolean(entry.done) : undefined);
  }

  const syncTx = db.transaction(() => {
    const existingRows = selectSpotDatesBySpotStmt.all(spotId) as SpotDateRow[];

    for (const row of existingRows) {
      if (!normalized.has(row.date)) {
        deleteSpotDateStmt.run(row.id, spotId);
      }
    }

    for (const [date, doneVal] of normalized.entries()) {
      if (doneVal !== undefined) {
        upsertSpotDateStmt.run(tripId, spotId, date, doneVal ? 1 : 0);
      } else {
        upsertSpotDateKeepDoneStmt.run(tripId, spotId, date);
      }
    }
  });

  syncTx();
}

interface SpotPreviewState {
  name: string | null;
  imageUrl: string | null;
  images: string[];
  category: string | null;
  address: string | null;
  city: string | null;
  amount: number | null;
  currency: string | null;
  lat: number | null;
  lng: number | null;
  checkin: string | null;
  checkout: string | null;
  startDate: string | null;
  endDate: string | null;
  contact: string | null;
  sourceUrl: string | null;
  provider: PlaceLinkProviderId | null;
  attributes: PlaceAttribute[];
}

interface SpotPreviewQuery {
  maps_link?: string;
  name?: string;
  lat?: string;
  lng?: string;
  city?: string;
  category?: string;
  variant?: string;
  limit?: string;
}

function createInitialSpotPreviewState(query: SpotPreviewQuery): SpotPreviewState {
  const parsedLat = query.lat != null ? parseFloat(query.lat) : undefined;
  const parsedLng = query.lng != null ? parseFloat(query.lng) : undefined;

  return {
    name: query.name?.trim() || null,
    imageUrl: null,
    images: [],
    category: query.category?.trim() || null,
    address: null,
    city: query.city?.trim() || null,
    amount: null,
    currency: null,
    lat: Number.isFinite(parsedLat) ? parsedLat! : null,
    lng: Number.isFinite(parsedLng) ? parsedLng! : null,
    checkin: null,
    checkout: null,
    startDate: null,
    endDate: null,
    contact: null,
    sourceUrl: null,
    provider: null,
    attributes: [],
  };
}

function appendUniqueImages(target: string[], candidates: readonly string[]): void {
  for (const img of candidates) {
    if (!target.includes(img)) {
      target.push(img);
    }
  }
}

function applyPreviewImages(
  state: SpotPreviewState,
  imageUrl?: string | null,
  images?: readonly string[]
): void {
  if (imageUrl) {
    state.imageUrl = imageUrl;
    state.images.push(imageUrl);
  }

  if (images) {
    appendUniqueImages(state.images, images);
  }
}

function applyCommonPreviewFields(
  state: SpotPreviewState,
  preview: {
    name?: string | null;
    imageUrl?: string | null;
    images?: string[];
    address?: string | null;
    city?: string | null;
    lat?: number | null;
    lng?: number | null;
    contact?: string | null;
    sourceUrl?: string | null;
  }
): void {
  if (preview.name && !state.name) {
    state.name = preview.name;
  }

  applyPreviewImages(state, preview.imageUrl, preview.images);

  if (preview.address) {
    state.address = preview.address;
  }

  if (preview.city && !state.city) {
    state.city = preview.city;
  }

  if (preview.lat != null && state.lat == null) {
    state.lat = preview.lat;
  }

  if (preview.lng != null && state.lng == null) {
    state.lng = preview.lng;
  }

  if (preview.contact) {
    state.contact = preview.contact;
  }

  if (preview.sourceUrl) {
    state.sourceUrl = preview.sourceUrl;
  }
}

function applyBookingExtraFields(
  state: SpotPreviewState,
  bookingPreview: NonNullable<Awaited<ReturnType<typeof fetchAccommodationPreview>>>
): void {
  state.category = 'Unterkunft';

  if (bookingPreview.amount != null) {
    state.amount = bookingPreview.amount;
  }

  if (bookingPreview.currency) {
    state.currency = bookingPreview.currency;
  }

  if (bookingPreview.checkin) {
    state.checkin = bookingPreview.checkin;
  }

  if (bookingPreview.checkout) {
    state.checkout = bookingPreview.checkout;
  }

  if (bookingPreview.startDate) {
    state.startDate = bookingPreview.startDate;
  }

  if (bookingPreview.endDate) {
    state.endDate = bookingPreview.endDate;
  }
}

async function resolveLinkPreview(state: SpotPreviewState, mapsLink: string): Promise<void> {
  if (isExternalPlaceLinkUrl(mapsLink)) {
    const placePreview = await fetchExternalPlacePreview(mapsLink);

    if (!placePreview) {
      return;
    }

    state.provider = placePreview.provider;
    state.attributes = placePreview.attributes;
    applyCommonPreviewFields(state, placePreview);

    if (placePreview.category && !state.category) {
      state.category = placePreview.category;
    }

    return;
  }

  if (isBookingLinkUrl(mapsLink)) {
    const bookingPreview = await fetchAccommodationPreview(mapsLink);

    if (!bookingPreview) {
      return;
    }

    applyCommonPreviewFields(state, bookingPreview);
    applyBookingExtraFields(state, bookingPreview);
    return;
  }

  const linkPreview = await fetchPlacePreview(mapsLink);

  if (linkPreview.name && !state.name) {
    state.name = linkPreview.name;
  }

  applyPreviewImages(state, linkPreview.imageUrl);
}

async function appendFetchedPhotos(
  state: SpotPreviewState,
  photoLimit: number,
  isBanner: boolean
): Promise<void> {
  if (!state.name) {
    return;
  }

  const photos = await fetchPlacePhotos(
    {
      name: state.name,
      lat: Number.isFinite(state.lat) ? state.lat! : undefined,
      lng: Number.isFinite(state.lng) ? state.lng! : undefined,
      city: state.city || undefined,
      category: state.category || undefined,
      isBanner,
    },
    photoLimit
  );

  appendUniqueImages(state.images, photos);

  if (!state.imageUrl && state.images.length > 0) {
    state.imageUrl = state.images[0];
  }
}

function toSpotPreviewResponse(state: SpotPreviewState) {
  const derivedAttributes = deriveSpotAttributesFromPreview(state.attributes);

  return {
    name: state.name,
    imageUrl: state.imageUrl,
    images: state.images,
    category: state.category,
    address: state.address,
    city: state.city,
    amount: state.amount,
    currency: state.currency,
    lat: state.lat,
    lng: state.lng,
    checkin: state.checkin,
    checkout: state.checkout,
    startDate: state.startDate,
    endDate: state.endDate,
    contact: state.contact,
    sourceUrl: state.sourceUrl,
    provider: state.provider,
    attributes: state.attributes,
    vegan: derivedAttributes.vegan,
    wheelchair: derivedAttributes.wheelchair,
  };
}

async function localizeAndAssociateSpotImage(
  imageUrl: string | undefined,
  tripId: number,
  userId: number | undefined
): Promise<string | undefined> {
  const localized = await localizeImageUrl(imageUrl, {
    skipIfRestricted: isUserRestricted(userId),
  });

  if (localized?.startsWith('/api/uploads/')) {
    associateUploadWithTrip(localized.slice('/api/uploads/'.length), tripId, userId);
  }

  return localized;
}

async function resolveSpotCoordsFromLink(
  mapsLink: string | undefined,
  initialLat: number | undefined,
  initialLng: number | undefined
): Promise<{
  lat: number | undefined;
  lng: number | undefined;
  resolvedExternalPreview: Awaited<ReturnType<typeof fetchExternalPlacePreview>>;
}> {
  let lat = initialLat;
  let lng = initialLng;
  let resolvedExternalPreview: Awaited<ReturnType<typeof fetchExternalPlacePreview>> = null;

  if ((lat != null && lng != null) || !mapsLink) {
    return { lat, lng, resolvedExternalPreview };
  }

  if (isExternalPlaceLinkUrl(mapsLink)) {
    resolvedExternalPreview = await fetchExternalPlacePreview(mapsLink);
    lat = resolvedExternalPreview?.lat ?? undefined;
    lng = resolvedExternalPreview?.lng ?? undefined;
  } else if (isBookingLinkUrl(mapsLink)) {
    const accPreview = await fetchAccommodationPreview(mapsLink);
    lat = accPreview?.lat ?? undefined;
    lng = accPreview?.lng ?? undefined;
  }

  if (lat == null || lng == null) {
    const resolved = await resolveLatLng(mapsLink);
    lat = resolved?.lat;
    lng = resolved?.lng;
  }

  return { lat, lng, resolvedExternalPreview };
}

function sanitizeSpotNote(
  note: string | undefined,
  noteFormat: SpotBody['note_format']
): string | null {
  if (!note) {
    return null;
  }

  return noteFormat === 'html' ? sanitizeHtml(note) : note;
}

async function resolveSpotAttributes(options: {
  body: SpotBody;
  existing?: SpotRow;
  resolvedExternalPreview: Awaited<ReturnType<typeof fetchExternalPlacePreview>>;
}): Promise<{ vegan: 'only' | 'yes' | null; wheelchair: 'yes' | 'limited' | null }> {
  const { body, existing, resolvedExternalPreview } = options;
  let vegan =
    body.vegan !== undefined ? normalizeSpotVegan(body.vegan) : normalizeSpotVegan(existing?.vegan);
  let wheelchair =
    body.wheelchair !== undefined
      ? normalizeSpotWheelchair(body.wheelchair)
      : normalizeSpotWheelchair(existing?.wheelchair);

  const shouldDeriveVegan = body.vegan === undefined && !vegan;
  const shouldDeriveWheelchair = body.wheelchair === undefined && !wheelchair;
  const linkChanged = existing ? body.maps_link !== existing.maps_link : true;

  if (
    (shouldDeriveVegan || shouldDeriveWheelchair) &&
    body.maps_link &&
    linkChanged &&
    isExternalPlaceLinkUrl(body.maps_link)
  ) {
    const placePreview =
      resolvedExternalPreview ?? (await fetchExternalPlacePreview(body.maps_link));
    const derived = deriveSpotAttributesFromPreview(placePreview?.attributes);

    if (shouldDeriveVegan) {
      vegan = derived.vegan;
    }

    if (shouldDeriveWheelchair) {
      wheelchair = derived.wheelchair;
    }
  }

  return { vegan, wheelchair };
}

function recordDiaryLinkUpdates(
  spotId: number,
  tripId: number,
  diaryIds: number[] | undefined,
  userId: number
): boolean {
  if (!Array.isArray(diaryIds)) {
    return false;
  }

  const changedDiaryIds = syncPublishedDiaryLinksForSpot(spotId, tripId, diaryIds);

  for (const diaryEntryId of changedDiaryIds) {
    recordActivity(tripId, 'diary', diaryEntryId, 'updated', userId);
  }

  return changedDiaryIds.length > 0;
}

export const spotsRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: { trip_id?: string } }>('/spots', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    const guestOnly = isTripGuest(Number(req.query.trip_id), req.session.userId!);
    const rows = (
      guestOnly
        ? selectGuestSpotsByTripStmt.all(req.query.trip_id)
        : selectSpotsByTripStmt.all(req.query.trip_id)
    ) as Record<string, unknown>[];
    const datesMap = datesForSpots(rows.map((row) => Number(row.id)));
    return rows.map((row) => serializeSpot(row, datesMap.get(Number(row.id)) ?? [], guestOnly));
  });

  const DEFAULT_PREVIEW_PHOTO_LIMIT = 10;
  const MIN_PREVIEW_PHOTO_LIMIT = 1;
  const MAX_PREVIEW_PHOTO_LIMIT = 10;

  function parsePreviewPhotoLimit(rawLimit?: string): number {
    if (rawLimit == null) {
      return DEFAULT_PREVIEW_PHOTO_LIMIT;
    }

    const parsed = Number.parseInt(rawLimit, 10);

    if (!Number.isFinite(parsed)) {
      return DEFAULT_PREVIEW_PHOTO_LIMIT;
    }

    return Math.min(Math.max(parsed, MIN_PREVIEW_PHOTO_LIMIT), MAX_PREVIEW_PHOTO_LIMIT);
  }

  // SECURITY AUDIT (Sentinel): Live-Vorschau (Titel/Foto) für ExcursionsView.vue's Spot-Anlegen-Formular,
  // sobald ein Maps-Link eingetippt wurde. Dieser Endpunkt erfordert zwar Authentifizierung (via requireAuth in app.ts),
  // hat aber bewusst keinen trip_id-Bezug, da er lediglich ein öffentliches Vorschau-Snippet aus einem Link auflöst
  // und keine Datenbank- oder Trip-Daten liest. Daher ist requireTripMember hier nicht erforderlich.
  app.get<{ Querystring: SpotPreviewQuery }>('/spots/preview', async (req) => {
    const state = createInitialSpotPreviewState(req.query);
    const photoLimit = parsePreviewPhotoLimit(req.query.limit);
    const isBanner = req.query.variant === 'banner';

    if (req.query.maps_link) {
      await resolveLinkPreview(state, req.query.maps_link);
    }

    await appendFetchedPhotos(state, photoLimit, isBanner);
    return toSpotPreviewResponse(state);
  });

  function buildSpotPersistenceFields(options: {
    body: SpotBody;
    imageUrl: string | undefined;
    lat: number | undefined;
    lng: number | undefined;
    spotLink: string | null;
    budgetExpenseId: number | null;
    spotVegan: 'only' | 'yes' | null;
    spotWheelchair: 'yes' | 'limited' | null;
    guestVisible: 0 | 1;
  }) {
    const {
      body,
      imageUrl,
      lat,
      lng,
      spotLink,
      budgetExpenseId,
      spotVegan,
      spotWheelchair,
      guestVisible,
    } = options;
    const isHtml = body.note_format === 'html';

    return [
      body.title,
      imageUrl ?? null,
      body.category ?? null,
      sanitizeSpotNote(body.note, body.note_format),
      isHtml ? 'html' : 'legacy',
      body.maps_link ?? null,
      lat ?? null,
      lng ?? null,
      body.is_home ? 1 : 0,
      body.address ?? null,
      body.start_date ?? null,
      body.end_date ?? null,
      body.checkin ?? null,
      body.checkout ?? null,
      body.contact ?? null,
      body.amount ?? null,
      body.paid_by_user_id ?? null,
      budgetExpenseId,
      spotLink,
      spotVegan,
      spotWheelchair,
      guestVisible,
    ];
  }

  function resolvePostSpotLink(body: SpotBody): string | null {
    const rawLink =
      body.link?.trim() ||
      (isBookingLinkUrl(body.maps_link) || isExternalPlaceLinkUrl(body.maps_link)
        ? body.maps_link?.trim()
        : null);

    return rawLink ? cleanExternalUrl(rawLink) : null;
  }

  function resolvePutSpotLink(
    body: SpotBody,
    existingLink: string | null | undefined
  ): string | null {
    if (body.link === undefined) {
      return existingLink ?? null;
    }

    return body.link?.trim() ? cleanExternalUrl(body.link.trim()) : null;
  }

  function syncPostSpotDoneAndDates(spotId: number, tripId: number, body: SpotBody): void {
    if (Array.isArray(body.dates) && body.dates.length > 0) {
      syncSpotDates(spotId, tripId, body.dates);
    }

    if (body.done || body.dates?.some((entry) => Boolean(entry.done))) {
      updateSpotDoneStmt.run(1, spotId);
    }
  }

  function syncPutSpotDoneAndDates(spotId: number, tripId: number, body: SpotBody): void {
    if (Array.isArray(body.dates)) {
      syncSpotDates(spotId, tripId, body.dates);
    }

    if (body.done !== undefined) {
      updateSpotDoneStmt.run(body.done ? 1 : 0, spotId);
    } else if (Array.isArray(body.dates) && body.dates.some((entry) => Boolean(entry.done))) {
      updateSpotDoneStmt.run(1, spotId);
    }
  }

  app.post<{ Body: SpotBody }>('/spots', async (req, reply) => {
    const body = req.body;
    const { trip_id, category, maps_link } = body;

    if (!requireTripParticipant(reply, trip_id, req.session.userId)) {
      return;
    }

    if (category?.trim()) {
      ensureTripCategory(trip_id, 'spot', category);
    }

    let imageUrl = await localizeAndAssociateSpotImage(body.image_url, trip_id, req.session.userId);
    const { lat, lng, resolvedExternalPreview } = await resolveSpotCoordsFromLink(
      maps_link,
      body.lat,
      body.lng
    );

    // Kein eigenes Bild hinterlegt, aber ein Standort bekannt: automatisches Vorschaubild
    // (Kartenausschnitt) statt eines leeren Platzhalters.
    if (!imageUrl && lat != null && lng != null) {
      imageUrl = tilePreviewUrl(lat, lng);
    }

    const { budgetExpenseId } = planBudgetExpense({
      tripId: trip_id,
      existingBudgetExpenseId: null,
      body,
    });
    const { vegan: spotVegan, wheelchair: spotWheelchair } = await resolveSpotAttributes({
      body,
      resolvedExternalPreview,
    });
    const guestVisible = resolveGuestVisibleFlag(trip_id, body.guest_visible);
    const fields = buildSpotPersistenceFields({
      body,
      imageUrl,
      lat,
      lng,
      spotLink: resolvePostSpotLink(body),
      budgetExpenseId,
      spotVegan,
      spotWheelchair,
      guestVisible,
    });

    const result = db
      .prepare(
        `INSERT INTO spots (
           trip_id, created_by,
           title, image_url, category, note, note_format, maps_link, lat, lng, is_home,
           address, start_date, end_date, checkin, checkout, contact, amount, paid_by_user_id, budget_expense_id,
           link, vegan, wheelchair, guest_visible
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(trip_id, req.session.userId, ...fields);
    const createdSpotId = result.lastInsertRowid as number;

    syncPostSpotDoneAndDates(createdSpotId, trip_id, body);
    recordDiaryLinkUpdates(createdSpotId, trip_id, body.diary_ids, req.session.userId!);
    recordActivity(trip_id, 'spots', createdSpotId, 'created', req.session.userId!);
    reply.code(201);
    const createdRow = selectSpotByIdStmt.get(createdSpotId) as Record<string, unknown>;
    return serializeSpot(createdRow);
  });

  function resolvePutSpotCoords(
    resolved: { lat: number | undefined; lng: number | undefined },
    existing: SpotRow,
    mapsLink: string | undefined
  ): { lat: number | undefined; lng: number | undefined } {
    let { lat, lng } = resolved;

    // Schlägt die (erneute) Auflösung fehl, obwohl weiterhin ein Maps-Link hinterlegt ist,
    // bisherige Koordinaten behalten statt sie zu löschen (siehe gleiches Muster in trips.ts).
    if ((lat == null || lng == null) && mapsLink) {
      lat = lat ?? existing.lat ?? undefined;
      lng = lng ?? existing.lng ?? undefined;
    }

    // Wenn lat/lng im Request gar nicht übergeben wurden (undefined), bestehende Koordinaten behalten:
    if (lat === undefined) {
      lat = existing.lat ?? undefined;
    }

    if (lng === undefined) {
      lng = existing.lng ?? undefined;
    }

    return { lat, lng };
  }

  app.put<{ Params: { id: string }; Body: SpotBody }>('/spots/:id', async (req, reply) => {
    const existing = selectSpotByIdStmt.get(req.params.id) as
      (SpotRow & Record<string, unknown>) | undefined;

    if (!existing) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existing.trip_id, req.session.userId)) {
      return;
    }

    const existingDates = selectSpotDatesBySpotStmt.all(existing.id) as SpotDateRow[];

    const body = req.body;
    const { category, maps_link } = body;

    if (category?.trim()) {
      ensureTripCategory(existing.trip_id, 'spot', category);
    }

    let imageUrl = await localizeAndAssociateSpotImage(
      body.image_url,
      existing.trip_id,
      req.session.userId
    );
    const resolvedCoords = await resolveSpotCoordsFromLink(maps_link, body.lat, body.lng);
    const { lat, lng } = resolvePutSpotCoords(resolvedCoords, existing, maps_link);

    if (!imageUrl && lat != null && lng != null) {
      imageUrl = tilePreviewUrl(lat, lng);
    }

    const { budgetExpenseId, staleIdToDelete } = planBudgetExpense({
      tripId: existing.trip_id,
      existingSpotId: existing.id,
      existingBudgetExpenseId: existing.budget_expense_id,
      body,
    });
    const { vegan: spotVegan, wheelchair: spotWheelchair } = await resolveSpotAttributes({
      body,
      existing,
      resolvedExternalPreview: resolvedCoords.resolvedExternalPreview,
    });
    const guestVisible = resolveBooleanFlag(body.guest_visible, existing.guest_visible);
    const fields = buildSpotPersistenceFields({
      body,
      imageUrl,
      lat,
      lng,
      spotLink: resolvePutSpotLink(body, existing.link),
      budgetExpenseId,
      spotVegan,
      spotWheelchair,
      guestVisible,
    });

    db.prepare(
      `UPDATE spots SET title = ?, image_url = ?, category = ?, note = ?, note_format = ?, maps_link = ?, lat = ?, lng = ?, is_home = ?,
         address = ?, start_date = ?, end_date = ?, checkin = ?, checkout = ?, contact = ?, amount = ?,
         paid_by_user_id = ?, budget_expense_id = ?, link = ?, vegan = ?, wheelchair = ?, guest_visible = ?
       WHERE id = ?`
    ).run(...fields, req.params.id);

    // Erst jetzt löschen: die spots-Zeile verweist nicht mehr auf die alte Ausgabe.
    if (staleIdToDelete) {
      deleteBudgetItemStmt.run(staleIdToDelete);
    }

    syncPutSpotDoneAndDates(existing.id, existing.trip_id, body);
    const diaryChanged = recordDiaryLinkUpdates(
      existing.id,
      existing.trip_id,
      body.diary_ids,
      req.session.userId!
    );
    const updatedRow = selectSpotByIdStmt.get(req.params.id) as Record<string, unknown>;
    const updatedDates = selectSpotDatesBySpotStmt.all(existing.id) as SpotDateRow[];
    const changedFields = diffSpotChangedFields(
      { row: existing, dates: existingDates },
      { row: updatedRow, dates: updatedDates, diaryChanged }
    );
    recordActivity({
      tripId: existing.trip_id,
      domain: 'spots',
      entityId: Number(req.params.id),
      action: 'updated',
      actorUserId: req.session.userId!,
      changedFields,
    });
    return serializeSpot(updatedRow);
  });

  app.patch<{ Params: { id: string }; Body: { guest_visible: boolean | number } }>(
    '/spots/:id/guest-visibility',
    async (req, reply) => {
      const spot = selectSpotTripIdStmt.get(req.params.id) as
        { id: number; trip_id: number; deleted_at: string | null } | undefined;

      if (!spot || spot.deleted_at) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, spot.trip_id, req.session.userId)) {
        return;
      }

      const nextGuestVisible = req.body?.guest_visible ? 1 : 0;
      updateSpotGuestVisibilityStmt.run(nextGuestVisible, spot.id);
      recordActivity({
        tripId: spot.trip_id,
        domain: 'spots',
        entityId: spot.id,
        action: 'updated',
        actorUserId: req.session.userId!,
        changedFields: ['guest_visible'],
      });
      return { id: spot.id, guest_visible: nextGuestVisible === 1 };
    }
  );

  // "Gemacht"-Status (#800): unabhängig vom gesetzten Datum jederzeit umschaltbar.
  app.post<{ Params: { id: string }; Body: { done: boolean } }>(
    '/spots/:id/done',
    async (req, reply) => {
      const spot = selectSpotTripIdStmt.get(req.params.id) as
        { id: number; trip_id: number } | undefined;

      if (!spot) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, spot.trip_id, req.session.userId)) {
        return;
      }

      const done = req.body.done ? 1 : 0;
      updateSpotDoneStmt.run(done, req.params.id);
      updateSpotDatesDoneBySpotStmt.run(done, req.params.id);
      recordActivity({
        tripId: spot.trip_id,
        domain: 'spots',
        entityId: spot.id,
        action: 'updated',
        actorUserId: req.session.userId!,
        changedFields: ['done'],
      });
      return { done: done === 1 };
    }
  );

  // Besuchstage direkt am Spot (#800)
  app.post<{ Params: { id: string }; Body: { date: string; done?: boolean } }>(
    '/spots/:id/dates',
    async (req, reply) => {
      const spot = selectSpotTripIdStmt.get(req.params.id) as
        { id: number; trip_id: number } | undefined;

      if (!spot) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, spot.trip_id, req.session.userId)) {
        return;
      }

      const trimmedDate = req.body.date?.trim();

      if (!trimmedDate) {
        return reply.code(400).send({ error: 'Datum ist erforderlich' });
      }

      const existingEntry = selectSpotDateBySpotAndDateStmt.get(spot.id, trimmedDate) as
        SpotDateRow | undefined;

      if (req.body.done !== undefined) {
        upsertSpotDateStmt.run(spot.trip_id, spot.id, trimmedDate, req.body.done ? 1 : 0);
      } else {
        upsertSpotDateKeepDoneStmt.run(spot.trip_id, spot.id, trimmedDate);
      }

      const savedEntry = selectSpotDateBySpotAndDateStmt.get(spot.id, trimmedDate) as SpotDateRow;
      const allDates = selectSpotDatesBySpotStmt.all(spot.id) as SpotDateRow[];

      if (savedEntry.done === 1) {
        updateSpotDoneStmt.run(1, spot.id);
      }

      const spotRow = selectSpotByIdStmt.get(spot.id) as { done: number };
      syncSpotBudgetDate(spot.id);
      const changedFields: string[] = [];

      if (!existingEntry) {
        changedFields.push('date');

        if (savedEntry.done === 1) {
          changedFields.push('done');
        }
      } else if (existingEntry.done !== savedEntry.done) {
        changedFields.push('done');
      } else {
        changedFields.push('date');
      }

      recordActivity({
        tripId: spot.trip_id,
        domain: 'spots',
        entityId: spot.id,
        action: 'updated',
        actorUserId: req.session.userId!,
        changedFields,
      });
      reply.code(existingEntry ? 200 : 201);
      return { entry: savedEntry, dates: allDates, spot_done: spotRow.done === 1 };
    }
  );

  app.patch<{ Params: { id: string; dateId: string }; Body: { date?: string; done?: boolean } }>(
    '/spots/:id/dates/:dateId',
    async (req, reply) => {
      const spot = selectSpotTripIdStmt.get(req.params.id) as
        { id: number; trip_id: number } | undefined;

      if (!spot) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, spot.trip_id, req.session.userId)) {
        return;
      }

      const existingEntry = selectSpotDateByIdStmt.get(req.params.dateId) as
        SpotDateRow | undefined;

      if (!existingEntry || existingEntry.spot_id !== spot.id) {
        return reply.code(404).send({ error: 'Besuchstag nicht gefunden' });
      }

      const nextDate = req.body.date !== undefined ? req.body.date.trim() : existingEntry.date;

      if (!nextDate) {
        return reply.code(400).send({ error: 'Datum darf nicht leer sein' });
      }

      const nextDone = req.body.done !== undefined ? (req.body.done ? 1 : 0) : existingEntry.done;

      if (nextDate !== existingEntry.date) {
        const duplicate = selectSpotDateBySpotAndDateStmt.get(spot.id, nextDate) as
          SpotDateRow | undefined;

        if (duplicate) {
          return reply
            .code(409)
            .send({ error: 'Dieses Datum ist für den Spot bereits eingetragen.' });
        }
      }

      updateSpotDateStmt.run(nextDate, nextDone, existingEntry.id);

      const allDates = selectSpotDatesBySpotStmt.all(spot.id) as SpotDateRow[];

      if (req.body.done !== undefined) {
        const anyDone = allDates.some((entry) => entry.done === 1);
        updateSpotDoneStmt.run(anyDone ? 1 : 0, spot.id);
      }

      const updatedEntry = selectSpotDateByIdStmt.get(existingEntry.id) as SpotDateRow;
      const spotRow = selectSpotByIdStmt.get(spot.id) as { done: number };
      syncSpotBudgetDate(spot.id);
      const changedFields: string[] = [];

      if (nextDate !== existingEntry.date) {
        changedFields.push('date');
      }

      if (nextDone !== existingEntry.done) {
        changedFields.push('done');
      }

      recordActivity({
        tripId: spot.trip_id,
        domain: 'spots',
        entityId: spot.id,
        action: 'updated',
        actorUserId: req.session.userId!,
        changedFields,
      });
      return { entry: updatedEntry, dates: allDates, spot_done: spotRow.done === 1 };
    }
  );

  app.delete<{ Params: { id: string; dateId: string } }>(
    '/spots/:id/dates/:dateId',
    async (req, reply) => {
      const spot = selectSpotTripIdStmt.get(req.params.id) as
        { id: number; trip_id: number } | undefined;

      if (!spot) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, spot.trip_id, req.session.userId)) {
        return;
      }

      const result = deleteSpotDateStmt.run(req.params.dateId, spot.id);

      if (result.changes === 0) {
        return reply.code(404).send({ error: 'Besuchstag nicht gefunden' });
      }

      syncSpotBudgetDate(spot.id);
      recordActivity({
        tripId: spot.trip_id,
        domain: 'spots',
        entityId: spot.id,
        action: 'updated',
        actorUserId: req.session.userId!,
        changedFields: ['date'],
      });
      return reply.code(204).send();
    }
  );

  // Weicher Löschvorgang (Papierkorb, routes/trash.ts): setzt nur deleted_at statt die Zeile
  // wirklich zu entfernen. excursion_spots-Stationsreferenzen auf den Spot bleiben dabei bewusst
  // bestehen (kein Cleanup mehr nötig) – resolveStation() im Frontend liefert für einen nicht mehr
  // gefundenen (weil ausgeblendeten) Spot ohnehin `null` und die Station verschwindet dadurch
  // automatisch aus jeder Stationsliste, taucht nach dem Wiederherstellen aber unverändert wieder auf.
  // Eine verknüpfte Budget-Ausgabe (budget_expense_id gesetzt, siehe planBudgetExpense oben) wird
  // dabei mit "weggelöscht" (gleiches Muster wie ehemals routes/accommodation.ts) – routes/trash.ts's
  // restore() macht das beim Wiederherstellen wieder rückgängig.
  app.delete<{ Params: { id: string } }>('/spots/:id', async (req, reply) => {
    const existing = selectSpotForDeleteStmt.get(req.params.id) as
      { trip_id: number; budget_expense_id: number | null } | undefined;

    if (!existing) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existing.trip_id, req.session.userId)) {
      return;
    }

    const now = new Date().toISOString();
    const result = softDeleteSpotStmt.run(now, req.params.id);

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (existing.budget_expense_id) {
      softDeleteBudgetItemStmt.run(now, existing.budget_expense_id);
    }

    recordActivity(
      existing.trip_id,
      'spots',
      Number(req.params.id),
      'deleted',
      req.session.userId!
    );
    return reply.code(204).send();
  });

  // --- Likes/Kommentare (analog /ideas/likes, /ideas/comments) ---

  app.get<{ Querystring: { trip_id?: string } }>('/spots/likes', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    if (isTripGuest(Number(req.query.trip_id), req.session.userId!)) {
      return db
        .prepare(
          `SELECT spot_likes.* FROM spot_likes
           JOIN spots ON spots.id = spot_likes.spot_id
           WHERE spots.trip_id = ? AND spots.deleted_at IS NULL AND spots.guest_visible = 1`
        )
        .all(req.query.trip_id);
    }

    return db
      .prepare(
        `SELECT spot_likes.* FROM spot_likes
         JOIN spots ON spots.id = spot_likes.spot_id
         WHERE spots.trip_id = ? AND spots.deleted_at IS NULL`
      )
      .all(req.query.trip_id);
  });

  app.get<{ Querystring: { trip_id?: string } }>('/spots/comments', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    if (isTripGuest(Number(req.query.trip_id), req.session.userId!)) {
      return selectSpotCommentsByTripGuestStmt.all(req.session.userId ?? null, req.query.trip_id);
    }

    return selectSpotCommentsByTripStmt.all(req.session.userId ?? null, req.query.trip_id);
  });

  app.post<{ Params: { id: string } }>('/spots/:id/like', async (req, reply) => {
    const spot = selectSpotTripIdStmt.get(req.params.id) as
      { id: number; trip_id: number; deleted_at: string | null; guest_visible: number } | undefined;

    if (!spot) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, spot.trip_id, req.session.userId)) {
      return;
    }

    if (
      isTripGuest(spot.trip_id, req.session.userId!) &&
      (!spot.guest_visible || spot.deleted_at)
    ) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
    }

    const existing = selectSpotLikeStmt.get(req.params.id, req.session.userId) as
      { id: number } | undefined;

    if (existing) {
      deleteSpotLikeStmt.run(existing.id);
      return { liked: false };
    }

    insertSpotLikeStmt.run(req.params.id, req.session.userId, new Date().toISOString());
    // Nur beim Liken selbst, nicht beim Zurücknehmen (#97, Notification-Inbox) - ein Un-Like ist kein
    // neues, benachrichtigungswürdiges Ereignis.
    recordActivity(spot.trip_id, 'spots', spot.id, 'liked', req.session.userId!);
    return { liked: true };
  });

  app.post<{ Params: { id: string }; Body: CommentBody }>(
    '/spots/:id/comments',
    async (req, reply) => {
      const spot = selectSpotTripIdStmt.get(req.params.id) as
        | { id: number; trip_id: number; deleted_at: string | null; guest_visible: number }
        | undefined;

      if (!spot) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripMember(reply, spot.trip_id, req.session.userId)) {
        return;
      }

      if (
        isTripGuest(spot.trip_id, req.session.userId!) &&
        (!spot.guest_visible || spot.deleted_at)
      ) {
        return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
      }

      const result = insertSpotCommentStmt.run(
        req.params.id,
        req.session.userId,
        req.body.content,
        new Date().toISOString()
      );
      recordActivity(spot.trip_id, 'spots', spot.id, 'commented', req.session.userId!);
      reply.code(201);
      return selectSpotCommentByIdStmt.get(req.session.userId ?? null, result.lastInsertRowid);
    }
  );

  app.delete<{ Params: { id: string } }>('/spots/comments/:id', async (req, reply) => {
    const comment = selectSpotCommentWithTripStmt.get(req.params.id) as
      | {
          id: number;
          author_id: number;
          trip_id: number;
          deleted_at: string | null;
          guest_visible: number;
        }
      | undefined;

    if (!comment) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
      return;
    }

    if (
      isTripGuest(comment.trip_id, req.session.userId!) &&
      (!comment.guest_visible || comment.deleted_at)
    ) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
    }

    if (comment.author_id !== req.session.userId) {
      return reply
        .code(403)
        .send({ error: 'Nur die Autorin/der Autor kann diesen Kommentar löschen' });
    }

    deleteSpotCommentStmt.run(req.params.id);
    return reply.code(204).send();
  });

  app.put<{ Params: { id: string }; Body: CommentBody }>(
    '/spots/comments/:id',
    async (req, reply) => {
      const content = req.body?.content?.trim();

      if (!content) {
        return reply.code(400).send({ error: 'Inhalt darf nicht leer sein' });
      }

      const comment = selectSpotCommentWithTripStmt.get(req.params.id) as
        | {
            id: number;
            author_id: number;
            trip_id: number;
            deleted_at: string | null;
            guest_visible: number;
          }
        | undefined;

      if (!comment) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
        return;
      }

      if (
        isTripGuest(comment.trip_id, req.session.userId!) &&
        (!comment.guest_visible || comment.deleted_at)
      ) {
        return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
      }

      if (comment.author_id !== req.session.userId) {
        return reply
          .code(403)
          .send({ error: 'Nur die Autorin/der Autor kann diesen Kommentar bearbeiten' });
      }

      updateSpotCommentStmt.run(content, new Date().toISOString(), req.params.id);
      return selectSpotCommentByIdStmt.get(req.session.userId ?? null, req.params.id);
    }
  );

  app.post<{ Params: { id: string } }>('/spots/comments/:id/like', async (req, reply) => {
    const comment = selectSpotCommentWithTripStmt.get(req.params.id) as
      | {
          id: number;
          author_id: number;
          trip_id: number;
          deleted_at: string | null;
          guest_visible: number;
        }
      | undefined;

    if (!comment) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
      return;
    }

    if (
      isTripGuest(comment.trip_id, req.session.userId!) &&
      (!comment.guest_visible || comment.deleted_at)
    ) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
    }

    const existing = selectSpotCommentLikeStmt.get(req.params.id, req.session.userId) as
      { id: number } | undefined;

    let liked: boolean;

    if (existing) {
      deleteSpotCommentLikeStmt.run(existing.id);
      liked = false;
    } else {
      insertSpotCommentLikeStmt.run(req.params.id, req.session.userId, new Date().toISOString());
      recordActivity(comment.trip_id, 'spots', comment.id, 'liked', req.session.userId!);
      liked = true;
    }

    const countRow = countSpotCommentLikesStmt.get(req.params.id) as { count: number };
    return { liked, like_count: countRow.count };
  });
};
