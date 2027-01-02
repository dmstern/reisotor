import type { FastifyPluginAsync } from 'fastify';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { db, ensureDefaultSharedBudget } from '../db/index.js';
import { resolveLatLng, tilePreviewUrl } from '../utils/mapsLink.js';
import { localizeImageUrl } from '../utils/remoteImage.js';
import { associateUploadWithTrip } from '../uploadRegistry.js';
import {
  requireTripMember,
  requireTripParticipant,
  requireTripAdmin,
  getTripRole,
  resolveBooleanFlag,
  VALID_TRIP_ROLES,
  ensureAccessibleBudgetForMember,
  type TripRole,
} from '../tripAccess.js';
import { clearPosition, recordActivity } from '../activity.js';
import { uploadsDir } from '../uploads.js';
import { resolveCountry, fetchRegionInfo } from '../utils/regionInfo.js';
import {
  isUserRestricted,
  isTripOwnerRestricted,
  isTripCreatedBy,
  countTripsCreatedBy,
  RESTRICTED_MAX_TRIPS,
  RESTRICTED_MAX_MEMBERS,
} from '../registrationConfig.js';
import { fetchWeatherProxy, refreshTripWeatherSnapshots } from '../weatherSnapshots.js';
import { getDraftHiddenPhotoIds } from '../services/photoSync.js';
import { countUnreadNotificationsForTrip } from '../notificationCounts.js';

interface TripBody {
  name: string;
  destination?: string;
  start_date?: string | null;
  end_date?: string | null;
  maps_link?: string;
  lat?: number;
  lng?: number;
  image_url?: string;
  packing_category_required?: boolean;
  weather_model?: string;
  default_guest_visible?: boolean | number;
  create_default_entries?: boolean;
}

interface TripMemberSummary {
  id: number;
  username: string;
  avatar: string;
  role: TripRole;
}

interface TripStats {
  spots: number;
  tours: number;
  diary: number;
  packing_packed: number;
  packing_total: number;
  photos_total: number;
  photos_not_downloaded: number;
}

type SpotsViewMode = 'cards' | 'list';
type SpotsGroupBy = 'none' | 'category' | 'status';
type SpotsSortMode = 'date' | 'alpha' | 'likes' | 'distance';
type SpotsStatusFilter = 'planned' | 'unplanned' | 'done';
type SpotsTourRoleFilter = 'excursion' | 'arrival' | 'departure' | 'onward';

interface TripUserPreferences {
  spots_view_mode: SpotsViewMode;
  spots_group_by: SpotsGroupBy;
  spots_sort_mode: SpotsSortMode;
  spots_category_filter: string[];
  spots_status_filter: SpotsStatusFilter[];
  spots_tour_role_filter: SpotsTourRoleFilter[];
}

interface TripUserPreferencesRow {
  spots_view_mode: string;
  spots_group_by: string;
  spots_sort_mode: string;
  spots_category_filter: string;
  spots_status_filter: string;
  spots_tour_role_filter: string;
}

const VALID_VIEW_MODES = new Set<SpotsViewMode>(['cards', 'list']);
const VALID_GROUP_BY_MODES = new Set<SpotsGroupBy>(['none', 'category', 'status']);
const VALID_SORT_MODES = new Set<SpotsSortMode>(['date', 'alpha', 'likes', 'distance']);
const VALID_STATUS_FILTERS = new Set<SpotsStatusFilter>(['planned', 'unplanned', 'done']);
const VALID_TOUR_ROLE_FILTERS = new Set<SpotsTourRoleFilter>([
  'excursion',
  'arrival',
  'departure',
  'onward',
]);
const MAX_CATEGORY_FILTER_ENTRIES = 100;
const MAX_CATEGORY_FILTER_LENGTH = 100;

const DEFAULT_TRIP_USER_PREFERENCES: TripUserPreferences = {
  spots_view_mode: 'list',
  spots_group_by: 'none',
  spots_sort_mode: 'date',
  spots_category_filter: [],
  spots_status_filter: [],
  spots_tour_role_filter: [],
};

function parseStringArrayJson<T extends string>(raw: string | undefined, allowed?: Set<T>): T[] {
  if (!raw) {
    return [];
  }

  try {
    const parsed = JSON.parse(raw) as unknown;

    if (!Array.isArray(parsed)) {
      return [];
    }

    const result: T[] = [];

    for (const item of parsed) {
      if (typeof item !== 'string') {
        continue;
      }

      const trimmed = item.trim();

      if (!trimmed) {
        continue;
      }

      if (allowed && !allowed.has(trimmed as T)) {
        continue;
      }

      if (!result.includes(trimmed as T)) {
        result.push(trimmed as T);
      }
    }

    return result;
  } catch {
    return [];
  }
}

function normalizePreferencesRow(row: TripUserPreferencesRow | undefined): TripUserPreferences {
  if (!row) {
    return {
      ...DEFAULT_TRIP_USER_PREFERENCES,
      spots_category_filter: [],
      spots_status_filter: [],
      spots_tour_role_filter: [],
    };
  }

  return {
    spots_view_mode: VALID_VIEW_MODES.has(row.spots_view_mode as SpotsViewMode)
      ? (row.spots_view_mode as SpotsViewMode)
      : DEFAULT_TRIP_USER_PREFERENCES.spots_view_mode,
    spots_group_by: VALID_GROUP_BY_MODES.has(row.spots_group_by as SpotsGroupBy)
      ? (row.spots_group_by as SpotsGroupBy)
      : DEFAULT_TRIP_USER_PREFERENCES.spots_group_by,
    spots_sort_mode: VALID_SORT_MODES.has(row.spots_sort_mode as SpotsSortMode)
      ? (row.spots_sort_mode as SpotsSortMode)
      : DEFAULT_TRIP_USER_PREFERENCES.spots_sort_mode,
    spots_category_filter: parseStringArrayJson<string>(row.spots_category_filter),
    spots_status_filter: parseStringArrayJson<SpotsStatusFilter>(
      row.spots_status_filter,
      VALID_STATUS_FILTERS
    ),
    spots_tour_role_filter: parseStringArrayJson<SpotsTourRoleFilter>(
      row.spots_tour_role_filter,
      VALID_TOUR_ROLE_FILTERS
    ),
  };
}

function validateEnumArray<T extends string>(input: unknown, allowed: Set<T>): T[] | null {
  if (!Array.isArray(input)) {
    return null;
  }

  const deduped: T[] = [];

  for (const item of input) {
    if (typeof item !== 'string' || !allowed.has(item as T)) {
      return null;
    }

    if (!deduped.includes(item as T)) {
      deduped.push(item as T);
    }
  }

  return deduped;
}

function validateCategoryFilterArray(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length > MAX_CATEGORY_FILTER_ENTRIES) {
    return null;
  }

  const deduped: string[] = [];

  for (const item of input) {
    if (typeof item !== 'string') {
      return null;
    }

    const trimmed = item.trim();

    if (!trimmed || trimmed.length > MAX_CATEGORY_FILTER_LENGTH) {
      return null;
    }

    if (!deduped.includes(trimmed)) {
      deduped.push(trimmed);
    }
  }

  return deduped;
}

export const tripsRoutes: FastifyPluginAsync = async (app) => {
  const tripMembersStmt = db.prepare(
    `SELECT users.id, users.username, users.avatar, trip_members.role FROM users
     JOIN trip_members ON trip_members.user_id = users.id
     WHERE trip_members.trip_id = ?
     ORDER BY users.id`
  );

  const tripStatsStmt = db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM spots WHERE trip_id = ? AND deleted_at IS NULL) AS spots,
       (SELECT COUNT(*) FROM ideas WHERE trip_id = ? AND deleted_at IS NULL) AS tours,
       (SELECT COUNT(*) FROM diary_entries WHERE trip_id = ? AND deleted_at IS NULL AND (is_draft = 0 OR author_id = ?)) AS diary,
       (SELECT COALESCE(SUM(quantity), 0) FROM packing_items WHERE trip_id = ? AND deleted_at IS NULL) AS packing_total,
       (SELECT COALESCE(SUM(MIN(packed_count, quantity)), 0) FROM packing_items WHERE trip_id = ? AND deleted_at IS NULL) AS packing_packed`
  );

  const guestTripStatsStmt = db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM spots WHERE trip_id = ? AND deleted_at IS NULL AND guest_visible = 1) AS spots,
       (SELECT COUNT(*) FROM ideas WHERE trip_id = ? AND deleted_at IS NULL AND guest_visible = 1) AS tours,
       (SELECT COUNT(*) FROM diary_entries WHERE trip_id = ? AND deleted_at IS NULL AND is_draft = 0 AND guest_visible = 1) AS diary,
       0 AS packing_total,
       0 AS packing_packed`
  );

  const tripPhotosForStatsStmt = db.prepare(
    `SELECT p.id, p.uploaded_by,
       CASE WHEN EXISTS (
         SELECT 1 FROM trip_photo_downloads d WHERE d.photo_id = p.id AND d.user_id = ?
       ) THEN 1 ELSE 0 END AS downloaded
     FROM trip_photos p
     WHERE p.trip_id = ? AND p.deleted_at IS NULL`
  );

  const guestTripPhotosForStatsStmt = db.prepare(
    `SELECT p.id
     FROM trip_photos p
     WHERE p.trip_id = ? AND p.deleted_at IS NULL AND p.guest_visible = 1`
  );

  function computePhotoStats(
    tripId: number,
    userId: number | undefined,
    isGuest: boolean
  ): { photos_total: number; photos_not_downloaded: number } {
    const draftHiddenIds = getDraftHiddenPhotoIds(tripId, isGuest ? null : (userId ?? null));

    if (isGuest) {
      const rows = guestTripPhotosForStatsStmt.all(tripId) as { id: number }[];
      const visible = rows.filter((row) => !draftHiddenIds.has(row.id));
      return { photos_total: visible.length, photos_not_downloaded: 0 };
    }

    const rows = tripPhotosForStatsStmt.all(userId ?? -1, tripId) as {
      id: number;
      uploaded_by: number | null;
      downloaded: number;
    }[];
    const visible = rows.filter((row) => !draftHiddenIds.has(row.id));
    const photosNotDownloaded =
      userId == null
        ? 0
        : visible.filter((row) => row.uploaded_by !== userId && row.downloaded === 0).length;
    return {
      photos_total: visible.length,
      photos_not_downloaded: photosNotDownloaded,
    };
  }

  function enrichTrip<T extends { id: number | string }>(trip: T, userId: number | undefined) {
    const myRole = userId != null ? getTripRole(Number(trip.id), userId) : null;
    const isGuest = myRole === 'guest';
    const members = isGuest ? [] : (tripMembersStmt.all(trip.id) as TripMemberSummary[]);
    const baseStats = isGuest
      ? (guestTripStatsStmt.get(trip.id, trip.id, trip.id) as Omit<
          TripStats,
          'photos_total' | 'photos_not_downloaded'
        >)
      : (tripStatsStmt.get(trip.id, trip.id, trip.id, userId ?? -1, trip.id, trip.id) as Omit<
          TripStats,
          'photos_total' | 'photos_not_downloaded'
        >);
    const stats: TripStats = {
      ...baseStats,
      ...computePhotoStats(Number(trip.id), userId, isGuest),
    };
    const unreadNotifications =
      userId != null ? countUnreadNotificationsForTrip(Number(trip.id), userId, myRole) : 0;
    return {
      ...trip,
      my_role: myRole,
      owner_restricted: isTripOwnerRestricted(trip.id),
      created_by_me: isTripCreatedBy(trip.id, userId),
      members,
      stats,
      unread_notifications: unreadNotifications,
    };
  }

  // Nur Urlaube zeigen, denen die eingeloggte Person als Mitglied angehört (trip_members, siehe
  // tripAccess.ts) – vorher implizit für alle Nutzer:innen sichtbar (siehe CLAUDE.md-Kommentar in
  // db/index.ts zum Backfill).
  app.get('/trips', async (req) => {
    const trips = db
      .prepare(
        `SELECT trips.* FROM trips
         JOIN trip_members ON trip_members.trip_id = trips.id
         WHERE trip_members.user_id = ?
         ORDER BY trips.id`
      )
      .all(req.session.userId) as { id: number }[];
    // owner_restricted steuert im Frontend (TripPermissionsSettings.vue), ob der 3-Mitglieder-Deckel
    // aus Issue #96 für diesen Urlaub greift – am Urlaub selbst hängend statt nur am eigenen
    // restricted-Status: Entfällt, sobald mindestens eine Person mit Vollzugriff Mitglied im
    // Urlaub ist (Sponsor-Prinzip).
    return trips.map((trip) => enrichTrip(trip, req.session.userId));
  });

  app.get<{ Params: { id: string } }>('/trips/:id', async (req, reply) => {
    if (!requireTripMember(reply, req.params.id, req.session.userId)) {
      return;
    }

    const trip = db.prepare('SELECT * FROM trips WHERE id = ?').get(req.params.id) as
      { id: number } | undefined;

    if (!trip) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    return enrichTrip(trip, req.session.userId);
  });

  app.post<{ Body: TripBody }>('/trips', async (req, reply) => {
    if (
      isUserRestricted(req.session.userId) &&
      countTripsCreatedBy(req.session.userId!) >= RESTRICTED_MAX_TRIPS
    ) {
      return reply.code(403).send({ error: 'Eingeschränkter Modus - Nur ein Urlaub pro Nutzer' });
    }

    const { name, destination, start_date, end_date, maps_link } = req.body;

    if (!name?.trim()) {
      return reply.code(400).send({ error: 'Name ist erforderlich' });
    }

    if (start_date && end_date && start_date > end_date) {
      return reply.code(400).send({ error: 'Das Enddatum darf nicht vor dem Startdatum liegen' });
    }

    let { lat, lng, image_url } = req.body;
    image_url = await localizeImageUrl(image_url, {
      skipIfRestricted: isUserRestricted(req.session.userId),
    });

    if ((lat == null || lng == null) && maps_link) {
      const resolved = await resolveLatLng(maps_link);
      lat = resolved?.lat;
      lng = resolved?.lng;
    }

    if (!image_url && lat != null && lng != null) {
      image_url = tilePreviewUrl(lat, lng);
    }

    const packingCategoryRequired = req.body.packing_category_required !== false ? 1 : 0;
    const weatherModel = req.body.weather_model?.trim() || 'ecmwf_ifs025';
    const defaultGuestVisible = req.body.default_guest_visible ? 1 : 0;
    const result = db
      .prepare(
        'INSERT INTO trips (name, destination, start_date, end_date, maps_link, lat, lng, image_url, packing_category_required, weather_model, default_guest_visible) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        name,
        destination ?? null,
        start_date ?? null,
        end_date ?? null,
        maps_link ?? null,
        lat ?? null,
        lng ?? null,
        image_url ?? null,
        packingCategoryRequired,
        weatherModel,
        defaultGuestVisible
      );
    const tripId = result.lastInsertRowid as number;

    if (image_url?.startsWith('/api/uploads/')) {
      associateUploadWithTrip(image_url.slice('/api/uploads/'.length), tripId, req.session.userId);
    }

    // Neu angelegter Urlaub ist zunächst nur für die anlegende Person (als 'admin') sichtbar –
    // weitere Mitglieder kommen per Direkteinladung oder Einladungs-Link dazu.
    db.prepare(
      "INSERT INTO trip_members (trip_id, user_id, role, created_at) VALUES (?, ?, 'admin', ?)"
    ).run(tripId, req.session.userId, new Date().toISOString());
    ensureDefaultSharedBudget(tripId);

    if (req.body.create_default_entries === true) {
      const insertIdeaStmt = db.prepare(
        "INSERT INTO ideas (trip_id, title, role, date, note_format, created_by) VALUES (?, ?, ?, ?, 'html', ?)"
      );
      const insertSpotStmt = db.prepare(
        "INSERT INTO spots (trip_id, title, category, is_home, note_format, created_by) VALUES (?, ?, ?, 1, 'html', ?)"
      );

      // Anreise-Tour
      const arrivalResult = insertIdeaStmt.run(
        tripId,
        'Anreise',
        'arrival',
        start_date ?? null,
        req.session.userId
      );
      const arrivalId = arrivalResult.lastInsertRowid as number;
      recordActivity(tripId, 'ideas', arrivalId, 'created', req.session.userId!);

      // Abreise-Tour
      const departureResult = insertIdeaStmt.run(
        tripId,
        'Abreise',
        'departure',
        end_date ?? null,
        req.session.userId
      );
      const departureId = departureResult.lastInsertRowid as number;
      recordActivity(tripId, 'ideas', departureId, 'created', req.session.userId!);

      // Zuhause-Spot
      const homeResult = insertSpotStmt.run(tripId, 'Zuhause', 'Zuhause', req.session.userId);
      const homeId = homeResult.lastInsertRowid as number;
      recordActivity(tripId, 'spots', homeId, 'created', req.session.userId!);
    }

    reply.code(201);
    const newTrip = db.prepare('SELECT * FROM trips WHERE id = ?').get(tripId) as { id: number };
    return enrichTrip(newTrip, req.session.userId);
  });

  app.put<{ Params: { id: string }; Body: TripBody }>('/trips/:id', async (req, reply) => {
    if (!requireTripAdmin(reply, req.params.id, req.session.userId)) {
      return;
    }

    const existing = db
      .prepare('SELECT lat, lng, weather_model, default_guest_visible FROM trips WHERE id = ?')
      .get(req.params.id) as
      | {
          lat: number | null;
          lng: number | null;
          weather_model: string | null;
          default_guest_visible: number | null;
        }
      | undefined;

    if (!existing) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    const { name, destination, start_date, end_date, maps_link } = req.body;

    if (!name?.trim()) {
      return reply.code(400).send({ error: 'Name ist erforderlich' });
    }

    if (start_date && end_date && start_date > end_date) {
      return reply.code(400).send({ error: 'Das Enddatum darf nicht vor dem Startdatum liegen' });
    }

    let { lat, lng, image_url } = req.body;
    image_url = await localizeImageUrl(image_url, {
      skipIfRestricted: isUserRestricted(req.session.userId),
    });

    if ((lat == null || lng == null) && maps_link) {
      const resolved = await resolveLatLng(maps_link);
      lat = resolved?.lat;
      lng = resolved?.lng;
    }

    // Schlägt die (erneute) Auflösung fehl, obwohl weiterhin ein Maps-Link hinterlegt ist (z. B.
    // transienter Netzwerkfehler beim Bearbeiten eines unabhängigen Felds), bisherige Koordinaten
    // behalten statt sie zu löschen. Wird der Maps-Link dagegen bewusst geleert, bleibt lat/lng wie
    // bisher null (Ort wurde absichtlich entfernt).
    if ((lat == null || lng == null) && maps_link) {
      lat = lat ?? existing.lat ?? undefined;
      lng = lng ?? existing.lng ?? undefined;
    }

    if (!image_url && lat != null && lng != null) {
      image_url = tilePreviewUrl(lat, lng);
    }

    // Rundung statt exaktem Vergleich, damit ein unveränderter Ort (z.B. maps_link bleibt gleich,
    // resolveLatLng liefert aber minimal abweichende Nachkommastellen) nicht fälschlich als
    // Orts-Änderung gilt und unnötig einen Weather-Refresh auslöst.
    const COORD_PRECISION_SCALE = 10000;
    const roundCoord = (v: number | null | undefined) =>
      v == null ? null : Math.round(v * COORD_PRECISION_SCALE) / COORD_PRECISION_SCALE;
    const locationChanged =
      roundCoord(lat) !== roundCoord(existing.lat) || roundCoord(lng) !== roundCoord(existing.lng);

    const packingCategoryRequired = req.body.packing_category_required !== false ? 1 : 0;

    if (image_url?.startsWith('/api/uploads/')) {
      associateUploadWithTrip(
        image_url.slice('/api/uploads/'.length),
        Number(req.params.id),
        req.session.userId
      );
    }

    const weatherModel = req.body.weather_model?.trim() || existing.weather_model || 'ecmwf_ifs025';
    const weatherModelChanged = Boolean(
      req.body.weather_model && req.body.weather_model.trim() !== existing.weather_model
    );
    const defaultGuestVisible = resolveBooleanFlag(
      req.body.default_guest_visible,
      existing.default_guest_visible
    );

    const result = db
      .prepare(
        'UPDATE trips SET name = ?, destination = ?, start_date = ?, end_date = ?, maps_link = ?, lat = ?, lng = ?, image_url = ?, packing_category_required = ?, weather_model = ?, default_guest_visible = ? WHERE id = ?'
      )
      .run(
        name,
        destination ?? null,
        start_date ?? null,
        end_date ?? null,
        maps_link ?? null,
        lat ?? null,
        lng ?? null,
        image_url ?? null,
        packingCategoryRequired,
        weatherModel,
        defaultGuestVisible,
        req.params.id
      );

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    // Ändert sich der Ort oder das Wettermodell, sind zuvor gespeicherte Wetter-Ist-Werte vergangener Tage
    // (trip_weather_snapshots, siehe weatherSnapshots.ts) noch zum alten Stand gehörig und damit
    // falsch - sie werden gelöscht und asynchron neu geholt.
    if (locationChanged || weatherModelChanged) {
      db.prepare('DELETE FROM trip_weather_snapshots WHERE trip_id = ?').run(req.params.id);
      db.prepare('DELETE FROM trip_weather_forecast_baselines WHERE trip_id = ?').run(
        req.params.id
      );
      refreshTripWeatherSnapshots(Number(req.params.id)).catch((err) =>
        app.log.error(
          err,
          `weatherSnapshots: refresh after location/model change failed for trip ${req.params.id}`
        )
      );
    }

    // Bei geändertem Standort auch gecachte Ländercodes leeren, damit GET /region-info das neue Land
    // per Reverse-Geocoding auflöst statt veraltete Währung/Reisehinweise anzuzeigen.
    if (locationChanged) {
      db.prepare('UPDATE trips SET country_code = NULL, country_name = NULL WHERE id = ?').run(
        req.params.id
      );
    }

    const updatedTrip = db.prepare('SELECT * FROM trips WHERE id = ?').get(req.params.id) as {
      id: number;
    };
    return enrichTrip(updatedTrip, req.session.userId);
  });

  app.put<{ Params: { id: string }; Body: { budget_mode?: string } }>(
    '/trips/:id/budget-mode',
    async (req, reply) => {
      if (!requireTripAdmin(reply, req.params.id, req.session.userId)) {
        return;
      }

      const mode = req.body?.budget_mode;

      if (mode !== 'shared' && mode !== 'separate') {
        return reply.code(400).send({ error: 'Ungültiger Budget-Modus' });
      }

      const numericTripId = Number(req.params.id);
      db.prepare('UPDATE trips SET budget_mode = ? WHERE id = ?').run(mode, numericTripId);
      return { budget_mode: mode };
    }
  );

  app.delete<{ Params: { id: string } }>('/trips/:id', async (req, reply) => {
    if (!requireTripAdmin(reply, req.params.id, req.session.userId)) {
      return;
    }

    // Datei-Anhänge (attachments.trip_id) werden per ON DELETE CASCADE zwar automatisch als
    // DB-Zeile mitgelöscht, die eigentlichen Dateien auf der Platte bleiben davon aber unberührt –
    // hier vorab einsammeln und danach entfernen, sonst blieben sie dauerhaft verwaist liegen.
    const attachmentFiles = db
      .prepare('SELECT filename FROM attachments WHERE trip_id = ?')
      .all(req.params.id) as {
      filename: string;
    }[];
    const photoFiles = db
      .prepare('SELECT filename, thumb_filename FROM trip_photos WHERE trip_id = ?')
      .all(req.params.id) as {
      filename: string;
      thumb_filename: string | null;
    }[];
    const result = db.prepare('DELETE FROM trips WHERE id = ?').run(req.params.id);

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    const filesToDelete = new Set<string>();

    for (const { filename } of attachmentFiles) {
      filesToDelete.add(filename);
    }

    for (const photo of photoFiles) {
      filesToDelete.add(photo.filename);

      if (photo.thumb_filename) {
        filesToDelete.add(photo.thumb_filename);
      }
    }

    for (const filename of filesToDelete) {
      await unlink(path.join(uploadsDir, filename)).catch(() => {});
    }

    return reply.code(204).send();
  });

  // Reiseregion-Infos fürs Dashboard (Sprache/Währung/Wechselkurs/Reisewarnung, siehe
  // utils/regionInfo.ts). country_code/country_name werden per Reverse-Geocoding aus
  // lat/lng ermittelt und dauerhaft in trips persistiert – ändert sich der Urlaubsort später
  // in PUT /trips/:id, werden sie geleert und hier automatisch für das neue Reiseziel neu aufgelöst.
  app.get<{ Params: { id: string }; Querystring: { home_currency?: string } }>(
    '/trips/:id/region-info',
    async (req, reply) => {
      if (!requireTripMember(reply, req.params.id, req.session.userId)) {
        return;
      }

      const trip = db.prepare('SELECT * FROM trips WHERE id = ?').get(req.params.id) as
        | {
            lat: number | null;
            lng: number | null;
            country_code: string | null;
            country_name: string | null;
          }
        | undefined;

      if (!trip) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      let countryCode = trip.country_code;
      let countryName = trip.country_name;

      if (!countryCode && trip.lat != null && trip.lng != null) {
        const resolved = await resolveCountry(trip.lat, trip.lng);

        if (resolved) {
          countryCode = resolved.code;
          countryName = resolved.name;
          db.prepare('UPDATE trips SET country_code = ?, country_name = ? WHERE id = ?').run(
            countryCode,
            countryName,
            req.params.id
          );
        }
      }

      if (!countryCode) {
        return {
          countryName: null,
          languages: [],
          currency: null,
          exchangeRate: null,
          advisory: null,
        };
      }

      const info = await fetchRegionInfo(countryCode, req.query.home_currency ?? null);
      return { countryName, ...info };
    }
  );

  // Dauerhaft gespeicherte Wetter-Ist-Werte vergangener Urlaubstage (weatherSnapshots.ts, siehe
  // db/index.ts's trip_weather_snapshots) - ergänzt im Frontend die live von Open-Meteo geholte
  // Vorhersage (die selbst nur ~16 Tage im Voraus/1 Tag rückwirkend abdeckt) um beliebig weit
  // zurückliegende Tage, damit das Wetter eines Urlaubs auch lange nach dessen Ende noch anzeigbar
  // bleibt (Dashboard-Rückblick, Tagebuch).
  app.get<{ Params: { id: string } }>('/trips/:id/weather-history', async (req, reply) => {
    if (!requireTripMember(reply, req.params.id, req.session.userId)) {
      return;
    }

    return db
      .prepare(
        'SELECT date, lat, lng, weathercode, temp_max, temp_min, precipitation_probability FROM trip_weather_snapshots WHERE trip_id = ? ORDER BY date'
      )
      .all(req.params.id);
  });

  // Serverseitiger Open-Meteo-Proxy für Forecast & Archiv (Issue #538) – verhindert, dass die
  // Client-IP-Adresse zusammen mit genauen Ortskoordinaten direkt aus dem Browser an Open-Meteo
  // übertragen wird, rundet Koordinaten auf 2 Nachkommastellen und cacht Antworten im Backend.
  app.get<{
    Querystring: {
      lat?: string | number;
      lng?: string | number;
      latitude?: string | number;
      longitude?: string | number;
      source?: string;
      daily?: string;
      hourly?: string;
      timezone?: string;
      past_days?: string | number;
      forecast_days?: string | number;
      start_date?: string;
      end_date?: string;
      models?: string;
    };
  }>('/weather', async (req, reply) => {
    const rawLat = req.query.lat ?? req.query.latitude;
    const rawLng = req.query.lng ?? req.query.longitude;
    const lat = rawLat != null && rawLat !== '' ? Number(rawLat) : NaN;
    const lng = rawLng != null && rawLng !== '' ? Number(rawLng) : NaN;

    const MIN_LAT = -90;
    const MAX_LAT = 90;
    const MIN_LNG = -180;

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < MIN_LAT ||
      lat > MAX_LAT ||
      lng < MIN_LNG ||
      lng > 180
    ) {
      return reply.code(400).send({ error: 'Gültige Koordinaten (lat, lng) erforderlich' });
    }

    if (req.query.source && req.query.source !== 'forecast' && req.query.source !== 'archive') {
      return reply
        .code(400)
        .send({ error: 'Ungültige Wetter-Quelle (nur forecast oder archive erlaubt)' });
    }

    const source = req.query.source === 'archive' ? 'archive' : 'forecast';

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

    if (
      (req.query.start_date && !dateRegex.test(req.query.start_date)) ||
      (req.query.end_date && !dateRegex.test(req.query.end_date))
    ) {
      return reply.code(400).send({ error: 'Ungültiges Datumsformat (YYYY-MM-DD erwartet)' });
    }

    try {
      return await fetchWeatherProxy({
        lat,
        lng,
        source,
        daily: req.query.daily,
        hourly: req.query.hourly,
        timezone: req.query.timezone,
        past_days: req.query.past_days,
        forecast_days: req.query.forecast_days,
        start_date: req.query.start_date,
        end_date: req.query.end_date,
        models: req.query.models,
      });
    } catch {
      return reply.code(500).send({ error: 'Wetterdaten konnten nicht geladen werden' });
    }
  });

  // --- Mitgliedschaft, Rollen & Einladung (Issue #1026) ---

  const countTripAdminsStmt = db.prepare(
    "SELECT COUNT(*) AS count FROM trip_members WHERE trip_id = ? AND role = 'admin'"
  );

  app.get<{ Params: { id: string } }>('/trips/:id/members', async (req, reply) => {
    if (!requireTripParticipant(reply, req.params.id, req.session.userId)) {
      return;
    }

    return tripMembersStmt.all(req.params.id) as TripMemberSummary[];
  });

  // Nur Urlaubs-Admins dürfen neue Mitglieder direkt einladen (WhatsApp-Prinzip).
  app.post<{ Params: { id: string }; Body: { user_id: number; role?: TripRole } }>(
    '/trips/:id/members',
    async (req, reply) => {
      if (!requireTripAdmin(reply, req.params.id, req.session.userId)) {
        return;
      }

      const { user_id, role: requestedRole } = req.body ?? {};

      if (!user_id) {
        return reply.code(400).send({ error: 'user_id erforderlich' });
      }

      const targetRole: TripRole = requestedRole ?? 'member';

      if (!VALID_TRIP_ROLES.has(targetRole)) {
        return reply.code(400).send({ error: 'Ungültige Rolle' });
      }

      if (isTripOwnerRestricted(req.params.id) && isUserRestricted(user_id)) {
        const memberCount = (
          db
            .prepare('SELECT COUNT(*) as count FROM trip_members WHERE trip_id = ?')
            .get(req.params.id) as {
            count: number;
          }
        ).count;

        if (memberCount >= RESTRICTED_MAX_MEMBERS) {
          return reply
            .code(403)
            .send({ error: 'Eingeschränkter Modus - Maximal drei Nutzer pro Urlaub' });
        }
      }

      const user = db
        .prepare('SELECT id, username, avatar FROM users WHERE id = ?')
        .get(user_id) as { id: number; username: string; avatar: string } | undefined;

      if (!user) {
        return reply.code(404).send({ error: 'Nutzer:in nicht gefunden' });
      }

      const numericTripId = Number(req.params.id);
      db.transaction(() => {
        db.prepare(
          'INSERT OR IGNORE INTO trip_members (trip_id, user_id, role, created_at) VALUES (?, ?, ?, ?)'
        ).run(numericTripId, user_id, targetRole, new Date().toISOString());

        if (targetRole !== 'guest') {
          ensureAccessibleBudgetForMember(numericTripId, user_id);
        }
      })();
      const actualRole = getTripRole(numericTripId, user_id) ?? targetRole;
      recordActivity(numericTripId, 'members', user_id, 'member_added', req.session.userId!);
      reply.code(201);
      return { ...user, role: actualRole };
    }
  );

  // Rollenwechsel durch Urlaubs-Admins – schützt davor, dass ein Urlaub ohne Admin zurückbleibt.
  app.patch<{ Params: { id: string; userId: string }; Body: { role?: TripRole } }>(
    '/trips/:id/members/:userId',
    async (req, reply) => {
      if (!requireTripAdmin(reply, req.params.id, req.session.userId)) {
        return;
      }

      const tripId = Number(req.params.id);
      const targetUserId = Number(req.params.userId);
      const newRole = req.body?.role;

      if (!newRole || !VALID_TRIP_ROLES.has(newRole)) {
        return reply.code(400).send({ error: 'Ungültige Rolle' });
      }

      const currentRole = getTripRole(tripId, targetUserId);

      if (currentRole === null) {
        return reply.code(404).send({ error: 'Mitglied nicht gefunden' });
      }

      if (currentRole === 'admin' && newRole !== 'admin') {
        const adminCount = (countTripAdminsStmt.get(tripId) as { count: number }).count;

        if (adminCount <= 1) {
          return reply
            .code(400)
            .send({ error: 'Mindestens ein Urlaubs-Admin muss im Urlaub verbleiben' });
        }
      }

      db.transaction(() => {
        db.prepare('UPDATE trip_members SET role = ? WHERE trip_id = ? AND user_id = ?').run(
          newRole,
          tripId,
          targetUserId
        );

        if (currentRole === 'guest' && newRole !== 'guest') {
          ensureAccessibleBudgetForMember(tripId, targetUserId);
        }
      })();

      if (newRole === 'guest') {
        clearPosition(tripId, targetUserId);
      }

      recordActivity(tripId, 'members', targetUserId, 'member_role_updated', req.session.userId!);
      const updatedUser = db
        .prepare('SELECT id, username, avatar FROM users WHERE id = ?')
        .get(targetUserId) as { id: number; username: string; avatar: string };
      return { ...updatedUser, role: newRole };
    }
  );

  // Mitglied entfernen (nur Urlaubs-Admin) oder Urlaub selbst verlassen (Mitglied/Gast immer,
  // Urlaubs-Admin nur, sofern mindestens ein weiterer Urlaubs-Admin verbleibt).
  app.delete<{ Params: { id: string; userId: string } }>(
    '/trips/:id/members/:userId',
    async (req, reply) => {
      const tripId = Number(req.params.id);
      const targetUserId = Number(req.params.userId);
      const isSelf = targetUserId === req.session.userId;

      if (isSelf) {
        if (!requireTripMember(reply, tripId, req.session.userId)) {
          return;
        }

        const currentRole = getTripRole(tripId, targetUserId);

        if (currentRole === 'admin') {
          const adminCount = (countTripAdminsStmt.get(tripId) as { count: number }).count;

          if (adminCount <= 1) {
            return reply.code(400).send({
              error:
                'Du bist der letzte Urlaubs-Admin. Ernenne zuerst ein anderes Mitglied zum Admin, bevor du den Urlaub verlässt.',
            });
          }
        }
      } else if (!requireTripAdmin(reply, tripId, req.session.userId)) {
        return;
      }

      db.transaction(() => {
        db.prepare('DELETE FROM trip_members WHERE trip_id = ? AND user_id = ?').run(
          tripId,
          targetUserId
        );
        db.prepare(
          'UPDATE todo_items SET assigned_to_user_id = NULL WHERE trip_id = ? AND assigned_to_user_id = ?'
        ).run(tripId, targetUserId);
        db.prepare(
          'UPDATE shopping_items SET assigned_to_user_id = NULL WHERE trip_id = ? AND assigned_to_user_id = ?'
        ).run(tripId, targetUserId);
        db.prepare(
          'UPDATE packing_items SET owner_id = NULL WHERE trip_id = ? AND owner_id = ?'
        ).run(tripId, targetUserId);
        db.prepare('DELETE FROM trip_user_preferences WHERE trip_id = ? AND user_id = ?').run(
          tripId,
          targetUserId
        );
      })();
      clearPosition(tripId, targetUserId);
      recordActivity(
        tripId,
        'members',
        targetUserId,
        isSelf ? 'member_left' : 'member_removed',
        req.session.userId!
      );
      return reply.code(204).send();
    }
  );

  // Nutzer- und urlaubsspezifische Darstellungs- & Filter-Präferenzen für die Spots-Liste (#928)
  const selectPreferencesStmt = db.prepare(
    `SELECT spots_view_mode, spots_group_by, spots_sort_mode,
            spots_category_filter, spots_status_filter, spots_tour_role_filter
     FROM trip_user_preferences
     WHERE trip_id = ? AND user_id = ?`
  );
  const upsertPreferencesStmt = db.prepare(
    `INSERT INTO trip_user_preferences (
       trip_id, user_id, spots_view_mode, spots_group_by, spots_sort_mode,
       spots_category_filter, spots_status_filter, spots_tour_role_filter, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(trip_id, user_id) DO UPDATE SET
       spots_view_mode = excluded.spots_view_mode,
       spots_group_by = excluded.spots_group_by,
       spots_sort_mode = excluded.spots_sort_mode,
       spots_category_filter = excluded.spots_category_filter,
       spots_status_filter = excluded.spots_status_filter,
       spots_tour_role_filter = excluded.spots_tour_role_filter,
       updated_at = datetime('now')`
  );

  app.get<{ Params: { id: string } }>('/trips/:id/preferences', async (req, reply) => {
    if (!requireTripMember(reply, req.params.id, req.session.userId)) {
      return;
    }

    const tripId = Number(req.params.id);
    const userId = req.session.userId!;
    const row = selectPreferencesStmt.get(tripId, userId) as TripUserPreferencesRow | undefined;
    return normalizePreferencesRow(row);
  });

  app.put<{ Params: { id: string }; Body: Partial<Record<keyof TripUserPreferences, unknown>> }>(
    '/trips/:id/preferences',
    async (req, reply) => {
      if (!requireTripMember(reply, req.params.id, req.session.userId)) {
        return;
      }

      const tripId = Number(req.params.id);
      const userId = req.session.userId!;
      const body = req.body;

      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return reply.code(400).send({ error: 'Ungültiger Request-Body' });
      }

      const existingRow = selectPreferencesStmt.get(tripId, userId) as
        TripUserPreferencesRow | undefined;
      const merged = normalizePreferencesRow(existingRow);

      if (body.spots_view_mode !== undefined) {
        if (
          typeof body.spots_view_mode !== 'string' ||
          !VALID_VIEW_MODES.has(body.spots_view_mode as SpotsViewMode)
        ) {
          return reply.code(400).send({ error: 'Ungültiger Wert für spots_view_mode' });
        }

        merged.spots_view_mode = body.spots_view_mode as SpotsViewMode;
      }

      if (body.spots_group_by !== undefined) {
        if (
          typeof body.spots_group_by !== 'string' ||
          !VALID_GROUP_BY_MODES.has(body.spots_group_by as SpotsGroupBy)
        ) {
          return reply.code(400).send({ error: 'Ungültiger Wert für spots_group_by' });
        }

        merged.spots_group_by = body.spots_group_by as SpotsGroupBy;
      }

      if (body.spots_sort_mode !== undefined) {
        if (
          typeof body.spots_sort_mode !== 'string' ||
          !VALID_SORT_MODES.has(body.spots_sort_mode as SpotsSortMode)
        ) {
          return reply.code(400).send({ error: 'Ungültiger Wert für spots_sort_mode' });
        }

        merged.spots_sort_mode = body.spots_sort_mode as SpotsSortMode;
      }

      if (body.spots_category_filter !== undefined) {
        const validatedCategories = validateCategoryFilterArray(body.spots_category_filter);

        if (!validatedCategories) {
          return reply.code(400).send({ error: 'Ungültiger Wert für spots_category_filter' });
        }

        merged.spots_category_filter = validatedCategories;
      }

      if (body.spots_status_filter !== undefined) {
        const validatedStatuses = validateEnumArray(body.spots_status_filter, VALID_STATUS_FILTERS);

        if (!validatedStatuses) {
          return reply.code(400).send({ error: 'Ungültiger Wert für spots_status_filter' });
        }

        merged.spots_status_filter = validatedStatuses;
      }

      if (body.spots_tour_role_filter !== undefined) {
        const validatedTourRoles = validateEnumArray(
          body.spots_tour_role_filter,
          VALID_TOUR_ROLE_FILTERS
        );

        if (!validatedTourRoles) {
          return reply.code(400).send({ error: 'Ungültiger Wert für spots_tour_role_filter' });
        }

        merged.spots_tour_role_filter = validatedTourRoles;
      }

      upsertPreferencesStmt.run(
        tripId,
        userId,
        merged.spots_view_mode,
        merged.spots_group_by,
        merged.spots_sort_mode,
        JSON.stringify(merged.spots_category_filter),
        JSON.stringify(merged.spots_status_filter),
        JSON.stringify(merged.spots_tour_role_filter)
      );

      return merged;
    }
  );
};
