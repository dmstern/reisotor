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
import { requireTripMember } from '../tripAccess.js';
import { recordActivity } from '../activity.js';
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
const selectSpotByIdStmt = db.prepare('SELECT * FROM spots WHERE id = ?');
const selectSpotForUpdateStmt = db.prepare(
  'SELECT id, trip_id, lat, lng, maps_link, budget_expense_id, link, vegan, wheelchair FROM spots WHERE id = ?'
);
const selectSpotTripIdStmt = db.prepare('SELECT id, trip_id FROM spots WHERE id = ?');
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
  `SELECT spot_comments.*,
     (SELECT COUNT(*) FROM spot_comment_likes WHERE comment_id = spot_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM spot_comment_likes WHERE comment_id = spot_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM spot_comments WHERE id = ?`
);
const selectSpotCommentsByTripStmt = db.prepare(
  `SELECT spot_comments.*,
     (SELECT COUNT(*) FROM spot_comment_likes WHERE comment_id = spot_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM spot_comment_likes WHERE comment_id = spot_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM spot_comments
   JOIN spots ON spots.id = spot_comments.spot_id
   WHERE spots.trip_id = ? AND spots.deleted_at IS NULL
   ORDER BY spot_comments.created_at ASC, spot_comments.id ASC`
);
const selectSpotCommentWithTripStmt = db.prepare(
  `SELECT spot_comments.id, spot_comments.author_id, spots.trip_id FROM spot_comments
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

function serializeSpot(row: Record<string, unknown>, preloadedDates?: SpotDateRow[]) {
  const id = Number(row.id);
  const dates = preloadedDates ?? (selectSpotDatesBySpotStmt.all(id) as SpotDateRow[]);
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

export const spotsRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: { trip_id?: string } }>('/spots', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    const rows = selectSpotsByTripStmt.all(req.query.trip_id) as Record<string, unknown>[];
    const datesMap = datesForSpots(rows.map((row) => Number(row.id)));
    return rows.map((row) => serializeSpot(row, datesMap.get(Number(row.id)) ?? []));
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
  app.get<{
    Querystring: {
      maps_link?: string;
      name?: string;
      lat?: string;
      lng?: string;
      city?: string;
      category?: string;
      variant?: string;
      limit?: string;
    };
  }>('/spots/preview', async (req) => {
    const { maps_link, name, lat, lng, city, category, variant, limit } = req.query;
    const photoLimit = parsePreviewPhotoLimit(limit);

    const parsedLat = lat != null ? parseFloat(lat) : undefined;
    const parsedLng = lng != null ? parseFloat(lng) : undefined;
    const isBanner = variant === 'banner';

    let previewName: string | null = name?.trim() || null;
    let previewImage: string | null = null;
    const previewImages: string[] = [];
    let previewCategory: string | null = category?.trim() || null;
    let previewAddress: string | null = null;
    let previewCity: string | null = city?.trim() || null;
    let previewAmount: number | null = null;
    let previewCurrency: string | null = null;
    let previewLat: number | null = Number.isFinite(parsedLat) ? parsedLat! : null;
    let previewLng: number | null = Number.isFinite(parsedLng) ? parsedLng! : null;
    let previewCheckin: string | null = null;
    let previewCheckout: string | null = null;
    let previewStartDate: string | null = null;
    let previewEndDate: string | null = null;
    let previewContact: string | null = null;
    let previewSourceUrl: string | null = null;
    let previewProvider: PlaceLinkProviderId | null = null;
    let previewAttributes: PlaceAttribute[] = [];

    if (maps_link && isExternalPlaceLinkUrl(maps_link)) {
      const placePreview = await fetchExternalPlacePreview(maps_link);

      if (placePreview) {
        previewProvider = placePreview.provider;
        previewAttributes = placePreview.attributes;

        if (placePreview.name && !previewName) {
          previewName = placePreview.name;
        }

        if (placePreview.imageUrl) {
          previewImage = placePreview.imageUrl;
          previewImages.push(placePreview.imageUrl);
        }

        for (const img of placePreview.images ?? []) {
          if (!previewImages.includes(img)) {
            previewImages.push(img);
          }
        }

        if (placePreview.category && !previewCategory) {
          previewCategory = placePreview.category;
        }

        if (placePreview.address) {
          previewAddress = placePreview.address;
        }

        if (placePreview.city && !previewCity) {
          previewCity = placePreview.city;
        }

        if (placePreview.lat != null && previewLat == null) {
          previewLat = placePreview.lat;
        }

        if (placePreview.lng != null && previewLng == null) {
          previewLng = placePreview.lng;
        }

        if (placePreview.contact) {
          previewContact = placePreview.contact;
        }

        if (placePreview.sourceUrl) {
          previewSourceUrl = placePreview.sourceUrl;
        }
      }
    } else if (maps_link && isBookingLinkUrl(maps_link)) {
      const bookingPreview = await fetchAccommodationPreview(maps_link);

      if (bookingPreview) {
        if (bookingPreview.name && !previewName) {
          previewName = bookingPreview.name;
        }

        if (bookingPreview.imageUrl) {
          previewImage = bookingPreview.imageUrl;
          previewImages.push(bookingPreview.imageUrl);
        }

        for (const img of bookingPreview.images ?? []) {
          if (!previewImages.includes(img)) {
            previewImages.push(img);
          }
        }

        previewCategory = 'Unterkunft';

        if (bookingPreview.address) {
          previewAddress = bookingPreview.address;
        }

        if (bookingPreview.city && !previewCity) {
          previewCity = bookingPreview.city;
        }

        if (bookingPreview.amount != null) {
          previewAmount = bookingPreview.amount;
        }

        if (bookingPreview.currency) {
          previewCurrency = bookingPreview.currency;
        }

        if (bookingPreview.lat != null && previewLat == null) {
          previewLat = bookingPreview.lat;
        }

        if (bookingPreview.lng != null && previewLng == null) {
          previewLng = bookingPreview.lng;
        }

        if (bookingPreview.checkin) {
          previewCheckin = bookingPreview.checkin;
        }

        if (bookingPreview.checkout) {
          previewCheckout = bookingPreview.checkout;
        }

        if (bookingPreview.startDate) {
          previewStartDate = bookingPreview.startDate;
        }

        if (bookingPreview.endDate) {
          previewEndDate = bookingPreview.endDate;
        }

        if (bookingPreview.contact) {
          previewContact = bookingPreview.contact;
        }

        if (bookingPreview.sourceUrl) {
          previewSourceUrl = bookingPreview.sourceUrl;
        }
      }
    } else if (maps_link) {
      const linkPreview = await fetchPlacePreview(maps_link);

      if (linkPreview.name && !previewName) {
        previewName = linkPreview.name;
      }

      if (linkPreview.imageUrl) {
        previewImage = linkPreview.imageUrl;
        previewImages.push(linkPreview.imageUrl);
      }
    }

    if (previewName) {
      const photos = await fetchPlacePhotos(
        {
          name: previewName,
          lat: Number.isFinite(previewLat) ? previewLat! : undefined,
          lng: Number.isFinite(previewLng) ? previewLng! : undefined,
          city: previewCity || undefined,
          category: previewCategory || undefined,
          isBanner,
        },
        photoLimit
      );

      for (const photo of photos) {
        if (!previewImages.includes(photo)) {
          previewImages.push(photo);
        }
      }

      if (!previewImage && previewImages.length > 0) {
        previewImage = previewImages[0];
      }
    }

    const derivedAttributes = deriveSpotAttributesFromPreview(previewAttributes);

    return {
      name: previewName,
      imageUrl: previewImage,
      images: previewImages,
      category: previewCategory,
      address: previewAddress,
      city: previewCity,
      amount: previewAmount,
      currency: previewCurrency,
      lat: previewLat,
      lng: previewLng,
      checkin: previewCheckin,
      checkout: previewCheckout,
      startDate: previewStartDate,
      endDate: previewEndDate,
      contact: previewContact,
      sourceUrl: previewSourceUrl,
      provider: previewProvider,
      attributes: previewAttributes,
      vegan: derivedAttributes.vegan,
      wheelchair: derivedAttributes.wheelchair,
    };
  });

  app.post<{ Body: SpotBody }>('/spots', async (req, reply) => {
    const body = req.body;
    const { trip_id, title, category, note, maps_link, is_home } = body;

    if (!requireTripMember(reply, trip_id, req.session.userId)) {
      return;
    }

    if (category?.trim()) {
      ensureTripCategory(trip_id, 'spot', category);
    }

    let { lat, lng, image_url } = body;
    image_url = await localizeImageUrl(image_url, {
      skipIfRestricted: isUserRestricted(req.session.userId),
    });

    if (image_url?.startsWith('/api/uploads/')) {
      associateUploadWithTrip(image_url.slice('/api/uploads/'.length), trip_id, req.session.userId);
    }

    let resolvedExternalPreview: Awaited<ReturnType<typeof fetchExternalPlacePreview>> = null;

    if ((lat == null || lng == null) && maps_link) {
      if (isExternalPlaceLinkUrl(maps_link)) {
        resolvedExternalPreview = await fetchExternalPlacePreview(maps_link);
        lat = resolvedExternalPreview?.lat ?? undefined;
        lng = resolvedExternalPreview?.lng ?? undefined;
      } else if (isBookingLinkUrl(maps_link)) {
        const accPreview = await fetchAccommodationPreview(maps_link);
        lat = accPreview?.lat ?? undefined;
        lng = accPreview?.lng ?? undefined;
      }

      if (lat == null || lng == null) {
        const resolved = await resolveLatLng(maps_link);
        lat = resolved?.lat;
        lng = resolved?.lng;
      }
    }

    // Kein eigenes Bild hinterlegt, aber ein Standort bekannt: automatisches Vorschaubild
    // (Kartenausschnitt) statt eines leeren Platzhalters.
    if (!image_url && lat != null && lng != null) {
      image_url = tilePreviewUrl(lat, lng);
    }

    const { budgetExpenseId } = planBudgetExpense({
      tripId: trip_id,
      existingBudgetExpenseId: null,
      body,
    });
    const isHtml = body.note_format === 'html';
    const rawLink =
      body.link?.trim() ||
      (isBookingLinkUrl(maps_link) || isExternalPlaceLinkUrl(maps_link) ? maps_link?.trim() : null);
    const spotLink = rawLink ? cleanExternalUrl(rawLink) : null;
    let processedNote: string | null = null;

    if (note) {
      processedNote = isHtml ? sanitizeHtml(note) : note;
    }

    let spotVegan: 'only' | 'yes' | null =
      body.vegan !== undefined ? normalizeSpotVegan(body.vegan) : null;
    let spotWheelchair: 'yes' | 'limited' | null =
      body.wheelchair !== undefined ? normalizeSpotWheelchair(body.wheelchair) : null;

    if (
      (body.vegan === undefined || body.wheelchair === undefined) &&
      maps_link &&
      isExternalPlaceLinkUrl(maps_link)
    ) {
      const placePreview = resolvedExternalPreview ?? (await fetchExternalPlacePreview(maps_link));
      const derived = deriveSpotAttributesFromPreview(placePreview?.attributes);

      if (body.vegan === undefined) {
        spotVegan = derived.vegan;
      }

      if (body.wheelchair === undefined) {
        spotWheelchair = derived.wheelchair;
      }
    }

    const result = db
      .prepare(
        `INSERT INTO spots (
           trip_id, title, image_url, category, note, note_format, maps_link, lat, lng, created_by, is_home,
           address, start_date, end_date, checkin, checkout, contact, amount, paid_by_user_id, budget_expense_id,
           link, vegan, wheelchair
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        trip_id,
        title,
        image_url ?? null,
        category ?? null,
        processedNote,
        isHtml ? 'html' : 'legacy',
        maps_link ?? null,
        lat ?? null,
        lng ?? null,
        req.session.userId,
        is_home ? 1 : 0,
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
        spotWheelchair
      );
    const createdSpotId = result.lastInsertRowid as number;

    if (Array.isArray(body.dates) && body.dates.length > 0) {
      syncSpotDates(createdSpotId, trip_id, body.dates);
    }

    if (body.done || body.dates?.some((entry) => Boolean(entry.done))) {
      updateSpotDoneStmt.run(1, createdSpotId);
    }

    if (Array.isArray(body.diary_ids)) {
      const changedDiaryIds = syncPublishedDiaryLinksForSpot(
        createdSpotId,
        trip_id,
        body.diary_ids
      );

      for (const diaryEntryId of changedDiaryIds) {
        recordActivity(trip_id, 'diary', diaryEntryId, 'updated', req.session.userId!);
      }
    }

    recordActivity(trip_id, 'spots', createdSpotId, 'created', req.session.userId!);
    reply.code(201);
    const createdRow = selectSpotByIdStmt.get(createdSpotId) as Record<string, unknown>;
    return serializeSpot(createdRow);
  });

  app.put<{ Params: { id: string }; Body: SpotBody }>('/spots/:id', async (req, reply) => {
    const existing = selectSpotForUpdateStmt.get(req.params.id) as SpotRow | undefined;

    if (!existing) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, existing.trip_id, req.session.userId)) {
      return;
    }

    const body = req.body;
    const { title, category, note, maps_link, is_home } = body;

    if (category?.trim()) {
      ensureTripCategory(existing.trip_id, 'spot', category);
    }

    let { lat, lng, image_url } = body;
    image_url = await localizeImageUrl(image_url, {
      skipIfRestricted: isUserRestricted(req.session.userId),
    });

    if (image_url?.startsWith('/api/uploads/')) {
      associateUploadWithTrip(
        image_url.slice('/api/uploads/'.length),
        existing.trip_id,
        req.session.userId
      );
    }

    let resolvedExternalPreview: Awaited<ReturnType<typeof fetchExternalPlacePreview>> = null;

    if ((lat == null || lng == null) && maps_link) {
      if (isExternalPlaceLinkUrl(maps_link)) {
        resolvedExternalPreview = await fetchExternalPlacePreview(maps_link);
        lat = resolvedExternalPreview?.lat ?? undefined;
        lng = resolvedExternalPreview?.lng ?? undefined;
      } else if (isBookingLinkUrl(maps_link)) {
        const accPreview = await fetchAccommodationPreview(maps_link);
        lat = accPreview?.lat ?? undefined;
        lng = accPreview?.lng ?? undefined;
      }

      if (lat == null || lng == null) {
        const resolved = await resolveLatLng(maps_link);
        lat = resolved?.lat;
        lng = resolved?.lng;
      }
    }

    // Schlägt die (erneute) Auflösung fehl, obwohl weiterhin ein Maps-Link hinterlegt ist,
    // bisherige Koordinaten behalten statt sie zu löschen (siehe gleiches Muster in trips.ts).
    if ((lat == null || lng == null) && maps_link) {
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

    if (!image_url && lat != null && lng != null) {
      image_url = tilePreviewUrl(lat, lng);
    }

    const { budgetExpenseId, staleIdToDelete } = planBudgetExpense({
      tripId: existing.trip_id,
      existingSpotId: existing.id,
      existingBudgetExpenseId: existing.budget_expense_id,
      body,
    });
    const isHtml = body.note_format === 'html';
    let spotLink: string | null = existing.link ?? null;

    if (body.link !== undefined) {
      spotLink = body.link?.trim() ? cleanExternalUrl(body.link.trim()) : null;
    }

    let processedNote: string | null = null;

    if (note) {
      processedNote = isHtml ? sanitizeHtml(note) : note;
    }

    let spotVegan: 'only' | 'yes' | null =
      body.vegan !== undefined
        ? normalizeSpotVegan(body.vegan)
        : normalizeSpotVegan(existing.vegan);
    let spotWheelchair: 'yes' | 'limited' | null =
      body.wheelchair !== undefined
        ? normalizeSpotWheelchair(body.wheelchair)
        : normalizeSpotWheelchair(existing.wheelchair);

    const shouldDeriveVegan = body.vegan === undefined && !spotVegan;
    const shouldDeriveWheelchair = body.wheelchair === undefined && !spotWheelchair;

    if (
      (shouldDeriveVegan || shouldDeriveWheelchair) &&
      maps_link &&
      maps_link !== existing.maps_link &&
      isExternalPlaceLinkUrl(maps_link)
    ) {
      const placePreview = resolvedExternalPreview ?? (await fetchExternalPlacePreview(maps_link));
      const derived = deriveSpotAttributesFromPreview(placePreview?.attributes);

      if (shouldDeriveVegan) {
        spotVegan = derived.vegan;
      }

      if (shouldDeriveWheelchair) {
        spotWheelchair = derived.wheelchair;
      }
    }

    db.prepare(
      `UPDATE spots SET title = ?, image_url = ?, category = ?, note = ?, note_format = ?, maps_link = ?, lat = ?, lng = ?, is_home = ?,
         address = ?, start_date = ?, end_date = ?, checkin = ?, checkout = ?, contact = ?, amount = ?,
         paid_by_user_id = ?, budget_expense_id = ?, link = ?, vegan = ?, wheelchair = ?
       WHERE id = ?`
    ).run(
      title,
      image_url ?? null,
      category ?? null,
      processedNote,
      isHtml ? 'html' : 'legacy',
      maps_link ?? null,
      lat ?? null,
      lng ?? null,
      is_home ? 1 : 0,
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
      req.params.id
    );

    // Erst jetzt löschen: die spots-Zeile verweist nicht mehr auf die alte Ausgabe.
    if (staleIdToDelete) {
      deleteBudgetItemStmt.run(staleIdToDelete);
    }

    if (Array.isArray(body.dates)) {
      syncSpotDates(existing.id, existing.trip_id, body.dates);
    }

    if (body.done !== undefined) {
      updateSpotDoneStmt.run(body.done ? 1 : 0, existing.id);
    } else if (Array.isArray(body.dates) && body.dates.some((entry) => Boolean(entry.done))) {
      updateSpotDoneStmt.run(1, existing.id);
    }

    if (Array.isArray(body.diary_ids)) {
      const changedDiaryIds = syncPublishedDiaryLinksForSpot(
        existing.id,
        existing.trip_id,
        body.diary_ids
      );

      for (const diaryEntryId of changedDiaryIds) {
        recordActivity(existing.trip_id, 'diary', diaryEntryId, 'updated', req.session.userId!);
      }
    }

    recordActivity(
      existing.trip_id,
      'spots',
      Number(req.params.id),
      'updated',
      req.session.userId!
    );
    const updatedRow = selectSpotByIdStmt.get(req.params.id) as Record<string, unknown>;
    return serializeSpot(updatedRow);
  });

  // "Gemacht"-Status (#800): unabhängig vom gesetzten Datum jederzeit umschaltbar.
  app.post<{ Params: { id: string }; Body: { done: boolean } }>(
    '/spots/:id/done',
    async (req, reply) => {
      const spot = selectSpotTripIdStmt.get(req.params.id) as
        { id: number; trip_id: number } | undefined;

      if (!spot) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripMember(reply, spot.trip_id, req.session.userId)) {
        return;
      }

      const done = req.body.done ? 1 : 0;
      updateSpotDoneStmt.run(done, req.params.id);
      updateSpotDatesDoneBySpotStmt.run(done, req.params.id);
      recordActivity(spot.trip_id, 'spots', spot.id, 'updated', req.session.userId!);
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

      if (!requireTripMember(reply, spot.trip_id, req.session.userId)) {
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
      recordActivity(spot.trip_id, 'spots', spot.id, 'updated', req.session.userId!);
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

      if (!requireTripMember(reply, spot.trip_id, req.session.userId)) {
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
      recordActivity(spot.trip_id, 'spots', spot.id, 'updated', req.session.userId!);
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

      if (!requireTripMember(reply, spot.trip_id, req.session.userId)) {
        return;
      }

      const result = deleteSpotDateStmt.run(req.params.dateId, spot.id);

      if (result.changes === 0) {
        return reply.code(404).send({ error: 'Besuchstag nicht gefunden' });
      }

      syncSpotBudgetDate(spot.id);
      recordActivity(spot.trip_id, 'spots', spot.id, 'updated', req.session.userId!);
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

    if (!requireTripMember(reply, existing.trip_id, req.session.userId)) {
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

    return selectSpotCommentsByTripStmt.all(req.session.userId ?? null, req.query.trip_id);
  });

  app.post<{ Params: { id: string } }>('/spots/:id/like', async (req, reply) => {
    const spot = selectSpotTripIdStmt.get(req.params.id) as
      { id: number; trip_id: number } | undefined;

    if (!spot) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, spot.trip_id, req.session.userId)) {
      return;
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
        { id: number; trip_id: number } | undefined;

      if (!spot) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripMember(reply, spot.trip_id, req.session.userId)) {
        return;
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
      { id: number; author_id: number; trip_id: number } | undefined;

    if (!comment) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
      return;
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
        { id: number; author_id: number; trip_id: number } | undefined;

      if (!comment) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
        return;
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
      { id: number; author_id: number; trip_id: number } | undefined;

    if (!comment) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, comment.trip_id, req.session.userId)) {
      return;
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
