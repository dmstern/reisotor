import type { FastifyPluginAsync } from 'fastify';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { db, ensureDefaultSharedBudget } from '../db/index.js';
import { resolveLatLng, tilePreviewUrl } from '../utils/mapsLink.js';
import { localizeImageUrl } from '../utils/remoteImage.js';
import { associateUploadWithTrip } from '../uploadRegistry.js';
import { requireTripMember } from '../tripAccess.js';
import { recordActivity } from '../activity.js';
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
  create_default_entries?: boolean;
}

interface TripMemberSummary {
  id: number;
  username: string;
  avatar: string;
}

interface TripStats {
  spots: number;
  tours: number;
  diary: number;
  packing_packed: number;
  packing_total: number;
}

export const tripsRoutes: FastifyPluginAsync = async (app) => {
  const tripMembersStmt = db.prepare(
    `SELECT users.id, users.username, users.avatar FROM users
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

  function enrichTrip<T extends { id: number | string }>(trip: T, userId: number | undefined) {
    const members = tripMembersStmt.all(trip.id) as TripMemberSummary[];
    const stats = tripStatsStmt.get(
      trip.id,
      trip.id,
      trip.id,
      userId ?? -1,
      trip.id,
      trip.id
    ) as TripStats;
    return {
      ...trip,
      owner_restricted: isTripOwnerRestricted(trip.id),
      created_by_me: isTripCreatedBy(trip.id, userId),
      members,
      stats,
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
    const result = db
      .prepare(
        'INSERT INTO trips (name, destination, start_date, end_date, maps_link, lat, lng, image_url, packing_category_required, weather_model) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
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
        weatherModel
      );
    const tripId = result.lastInsertRowid as number;

    if (image_url?.startsWith('/api/uploads/')) {
      associateUploadWithTrip(image_url.slice('/api/uploads/'.length), tripId, req.session.userId);
    }

    // Neu angelegter Urlaub ist zunächst nur für die anlegende Person sichtbar – weitere
    // Mitglieder kommen nur per Einladung dazu (routes/trips.ts's POST /trips/:id/members).
    db.prepare('INSERT INTO trip_members (trip_id, user_id, created_at) VALUES (?, ?, ?)').run(
      tripId,
      req.session.userId,
      new Date().toISOString()
    );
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
    if (!requireTripMember(reply, req.params.id, req.session.userId)) {
      return;
    }

    const existing = db
      .prepare('SELECT lat, lng, weather_model FROM trips WHERE id = ?')
      .get(req.params.id) as
      { lat: number | null; lng: number | null; weather_model: string | null } | undefined;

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

    const result = db
      .prepare(
        'UPDATE trips SET name = ?, destination = ?, start_date = ?, end_date = ?, maps_link = ?, lat = ?, lng = ?, image_url = ?, packing_category_required = ?, weather_model = ? WHERE id = ?'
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

  app.delete<{ Params: { id: string } }>('/trips/:id', async (req, reply) => {
    if (!requireTripMember(reply, req.params.id, req.session.userId)) {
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
    const result = db.prepare('DELETE FROM trips WHERE id = ?').run(req.params.id);

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    for (const { filename } of attachmentFiles) {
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

  // --- Mitgliedschaft/Einladung (Batch: Registrierung + Einladung) ---

  app.get<{ Params: { id: string } }>('/trips/:id/members', async (req, reply) => {
    if (!requireTripMember(reply, req.params.id, req.session.userId)) {
      return;
    }

    return db
      .prepare(
        `SELECT users.id, users.username, users.avatar FROM users
         JOIN trip_members ON trip_members.user_id = users.id
         WHERE trip_members.trip_id = ?
         ORDER BY users.id`
      )
      .all(req.params.id);
  });

  // Einladen kann nur, wer selbst schon Mitglied ist – die einzuladende Person wird per
  // Autocomplete-Suche gefunden (GET /users/search, routes/users.ts), damit hier keine
  // Rollenprüfung über die reine Mitgliedschaft hinaus nötig ist (kein Owner-/Admin-Konzept,
  // jedes Mitglied kann weitere Mitglieder einladen).
  app.post<{ Params: { id: string }; Body: { user_id: number } }>(
    '/trips/:id/members',
    async (req, reply) => {
      if (!requireTripMember(reply, req.params.id, req.session.userId)) {
        return;
      }

      const { user_id } = req.body ?? {};

      if (!user_id) {
        return reply.code(400).send({ error: 'user_id erforderlich' });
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

      const user = db.prepare('SELECT id, username, avatar FROM users WHERE id = ?').get(user_id);

      if (!user) {
        return reply.code(404).send({ error: 'Nutzer:in nicht gefunden' });
      }

      const numericTripId = Number(req.params.id);
      db.transaction(() => {
        db.prepare(
          'INSERT OR IGNORE INTO trip_members (trip_id, user_id, created_at) VALUES (?, ?, ?)'
        ).run(numericTripId, user_id, new Date().toISOString());

        const hasAccessibleBudget = db
          .prepare(
            'SELECT 1 FROM budgets WHERE trip_id = ? AND (owner_id IS NULL OR owner_id = ?) LIMIT 1'
          )
          .get(numericTripId, user_id);

        if (!hasAccessibleBudget) {
          ensureDefaultSharedBudget(numericTripId);
        }
      })();
      recordActivity(numericTripId, 'members', user_id, 'member_added', req.session.userId!);
      reply.code(201);
      return user;
    }
  );

  // Mitgliedschaft wieder entfernen – bewusst ohne Sonderregel für die letzte verbleibende Person
  // oder die anlegende Person (kein Owner-Konzept, siehe oben): würde das den Urlaub komplett ohne
  // Mitglieder zurücklassen, bleibt er weiterhin über die trip_id direkt erreichbar für niemanden
  // mehr – ein bewusst einfaches Verhalten statt zusätzlicher Sonderfälle.
  app.delete<{ Params: { id: string; userId: string } }>(
    '/trips/:id/members/:userId',
    async (req, reply) => {
      if (!requireTripMember(reply, req.params.id, req.session.userId)) {
        return;
      }

      if (Number(req.params.userId) === req.session.userId) {
        return reply
          .code(400)
          .send({ error: 'Du kannst dich nicht selbst aus dem Urlaub entfernen' });
      }

      const tripId = Number(req.params.id);
      const targetUserId = Number(req.params.userId);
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
      })();
      recordActivity(tripId, 'members', targetUserId, 'member_removed', req.session.userId!);
      return reply.code(204).send();
    }
  );
};
