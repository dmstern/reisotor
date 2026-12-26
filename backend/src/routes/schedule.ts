import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { requireTripParticipant } from '../tripAccess.js';
import { recordActivity } from '../activity.js';
import { sanitizeHtml } from '../utils/sanitizeHtml.js';
import { resolveLatLng } from '../utils/mapsLink.js';

interface ScheduleBody {
  trip_id: number;
  date: string;
  end_date?: string | null;
  time?: string;
  end_time?: string;
  title: string;
  note?: string;
  location?: string;
  maps_link?: string;
  lat?: number | null;
  lng?: number | null;
  spot_id?: number | null;
  idea_id?: number | null;
  auto_created?: number | boolean | null;
  user_modified?: number | boolean | null;
  done?: number | boolean | null;
}

// Ist der Termin mit einem Spot verknüpft, kommen Standort-Koordinaten/Maps-Link vom Spot selbst
// statt aus separat gepflegten Feldern – Auswahl eines Spots (siehe ScheduleView.vue's
// Verknüpfungs-Auswahl) ersetzt damit die manuelle Standort-Eingabe, sie bleibt bei verknüpften
// Terminen unbenutzt/ausgeblendet (kein zweites, potenziell abweichendes Standort-Feld).
const selectSpotLocationStmt = db.prepare('SELECT maps_link, lat, lng FROM spots WHERE id = ?');
const selectScheduleByTripStmt = db.prepare(
  'SELECT * FROM schedule_items WHERE trip_id = ? AND deleted_at IS NULL ORDER BY date, time'
);
const insertScheduleStmt = db.prepare(
  `INSERT INTO schedule_items
    (trip_id, date, end_date, time, end_time, title, note, location, maps_link, lat, lng, spot_id, idea_id, auto_created, user_modified, done)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const selectScheduleItemByIdStmt = db.prepare('SELECT * FROM schedule_items WHERE id = ?');
const selectScheduleTripIdStmt = db.prepare('SELECT trip_id FROM schedule_items WHERE id = ?');
const updateScheduleStmt = db.prepare(
  `UPDATE schedule_items
   SET date = ?, end_date = ?, time = ?, end_time = ?, title = ?, note = ?, location = ?, maps_link = ?, lat = ?, lng = ?,
       spot_id = ?, idea_id = ?, auto_created = ?, user_modified = ?, done = ?
   WHERE id = ?`
);
const updateScheduleDoneStmt = db.prepare('UPDATE schedule_items SET done = ? WHERE id = ?');
const softDeleteScheduleStmt = db.prepare(
  'UPDATE schedule_items SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL'
);

function locationFromSpot(spotId: number | null | undefined) {
  if (!spotId) {
    return null;
  }

  return selectSpotLocationStmt.get(spotId) as
    { maps_link: string | null; lat: number | null; lng: number | null } | undefined;
}

function sanitizeScheduleNote(note: string | undefined): string | null {
  if (!note) {
    return null;
  }

  if (note.trimStart().startsWith('<')) {
    return sanitizeHtml(note);
  }

  return note;
}

export const scheduleRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: { trip_id?: string } }>('/schedule', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripParticipant(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    return selectScheduleByTripStmt.all(req.query.trip_id);
  });

  app.post<{ Body: ScheduleBody }>('/schedule', async (req, reply) => {
    const {
      trip_id,
      date,
      end_date,
      time,
      end_time,
      title,
      note,
      location,
      maps_link,
      lat,
      lng,
      spot_id,
      idea_id,
      auto_created,
      user_modified,
    } = req.body;

    if (!requireTripParticipant(reply, trip_id, req.session.userId)) {
      return;
    }

    const spot = locationFromSpot(spot_id);
    let resolvedLat = lat ?? null;
    let resolvedLng = lng ?? null;

    if (!spot && (resolvedLat == null || resolvedLng == null) && maps_link) {
      const resolved = await resolveLatLng(maps_link);
      resolvedLat = resolved?.lat ?? null;
      resolvedLng = resolved?.lng ?? null;
    }

    const result = insertScheduleStmt.run(
      trip_id,
      date,
      end_date ?? null,
      time ?? null,
      end_time ?? null,
      title,
      sanitizeScheduleNote(note),
      location ?? null,
      spot?.maps_link ?? maps_link ?? null,
      spot?.lat ?? resolvedLat,
      spot?.lng ?? resolvedLng,
      spot_id ?? null,
      idea_id ?? null,
      auto_created ? 1 : 0,
      user_modified ? 1 : 0,
      req.body.done ? 1 : 0
    );

    recordActivity(
      trip_id,
      'schedule',
      result.lastInsertRowid as number,
      'created',
      req.session.userId!
    );
    reply.code(201);
    return selectScheduleItemByIdStmt.get(result.lastInsertRowid);
  });

  app.put<{ Params: { id: string }; Body: ScheduleBody }>('/schedule/:id', async (req, reply) => {
    const existingItem = selectScheduleItemByIdStmt.get(req.params.id) as
      | {
          trip_id: number;
          auto_created?: number;
          user_modified?: number;
          done?: number;
          maps_link?: string | null;
          lat?: number | null;
          lng?: number | null;
        }
      | undefined;

    if (!existingItem) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existingItem.trip_id, req.session.userId)) {
      return;
    }

    const {
      date,
      end_date,
      time,
      end_time,
      title,
      note,
      location,
      maps_link,
      lat,
      lng,
      spot_id,
      idea_id,
      auto_created,
      user_modified,
      done,
    } = req.body;
    const spot = locationFromSpot(spot_id);
    let resolvedLat = lat ?? null;
    let resolvedLng = lng ?? null;

    if (!spot && (resolvedLat == null || resolvedLng == null) && maps_link) {
      const resolved = await resolveLatLng(maps_link);
      resolvedLat = resolved?.lat ?? null;
      resolvedLng = resolved?.lng ?? null;

      // Schlägt die Auflösung bei unverändertem Maps-Link transient fehl, bestehende Koordinaten behalten:
      if ((resolvedLat == null || resolvedLng == null) && maps_link === existingItem.maps_link) {
        resolvedLat = resolvedLat ?? existingItem.lat ?? null;
        resolvedLng = resolvedLng ?? existingItem.lng ?? null;
      }
    }

    let resolvedUserModified = existingItem.user_modified ?? 1;

    if (user_modified !== undefined) {
      resolvedUserModified = user_modified ? 1 : 0;
    }

    let resolvedAutoCreated = existingItem.auto_created ?? 0;

    if (auto_created !== undefined) {
      resolvedAutoCreated = auto_created ? 1 : 0;
    }

    let resolvedDone = existingItem.done ?? 0;

    if (done !== undefined) {
      resolvedDone = done ? 1 : 0;
    }

    const result = updateScheduleStmt.run(
      date,
      end_date ?? null,
      time ?? null,
      end_time ?? null,
      title,
      sanitizeScheduleNote(note),
      location ?? null,
      spot?.maps_link ?? maps_link ?? null,
      spot?.lat ?? resolvedLat,
      spot?.lng ?? resolvedLng,
      spot_id ?? null,
      idea_id ?? null,
      resolvedAutoCreated,
      resolvedUserModified,
      resolvedDone,
      req.params.id
    );

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    recordActivity(
      existingItem.trip_id,
      'schedule',
      Number(req.params.id),
      'updated',
      req.session.userId!
    );
    return selectScheduleItemByIdStmt.get(req.params.id);
  });

  app.post<{ Params: { id: string }; Body: { done: boolean } }>(
    '/schedule/:id/done',
    async (req, reply) => {
      const existing = selectScheduleItemByIdStmt.get(req.params.id) as
        { id: number; trip_id: number } | undefined;

      if (!existing) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, existing.trip_id, req.session.userId)) {
        return;
      }

      const done = req.body.done ? 1 : 0;
      updateScheduleDoneStmt.run(done, req.params.id);
      recordActivity(existing.trip_id, 'schedule', existing.id, 'updated', req.session.userId!);
      return { done: done === 1 };
    }
  );

  // Weicher Löschvorgang (Papierkorb, routes/trash.ts): setzt nur deleted_at statt die Zeile
  // wirklich zu entfernen, damit sie sich wiederherstellen lässt.
  app.delete<{ Params: { id: string } }>('/schedule/:id', async (req, reply) => {
    const existingItem = selectScheduleTripIdStmt.get(req.params.id) as
      { trip_id: number } | undefined;

    if (!existingItem) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existingItem.trip_id, req.session.userId)) {
      return;
    }

    const result = softDeleteScheduleStmt.run(new Date().toISOString(), req.params.id);

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    recordActivity(
      existingItem.trip_id,
      'schedule',
      Number(req.params.id),
      'deleted',
      req.session.userId!
    );
    return reply.code(204).send();
  });
};
