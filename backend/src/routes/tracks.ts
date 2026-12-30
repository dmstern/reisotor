import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import {
  getTripRole,
  requireTripMember,
  requireTripParticipant,
  type TripRole,
} from '../tripAccess.js';
import { recordActivity } from '../activity.js';
import { generateSmartTrackTitle } from '../utils/trackTitleGenerator.js';

type TrackVisibility = 'private' | 'shared' | 'guests';

const VALID_TRACK_VISIBILITIES = new Set<TrackVisibility>(['private', 'shared', 'guests']);

function normalizeTrackVisibility(
  value: unknown,
  fallback: TrackVisibility = 'private'
): TrackVisibility {
  if (typeof value === 'string' && VALID_TRACK_VISIBILITIES.has(value as TrackVisibility)) {
    return value as TrackVisibility;
  }

  return fallback;
}

interface TrackRow {
  id: number;
  trip_id: number;
  user_id: number;
  author_username?: string | null;
  author_avatar?: string | null;
  excursion_id: number | null;
  title: string | null;
  visibility: TrackVisibility;
  started_at: string;
  ended_at: string | null;
  end_reason: 'completed' | 'aborted' | null;
  deleted_at: string | null;
}

interface StartTrackBody {
  trip_id: number;
  excursion_id?: number | null;
  visibility?: TrackVisibility;
  title?: string;
}

interface UpdateTrackBody {
  title?: string | null;
  visibility?: TrackVisibility;
  excursion_id?: number | null;
  started_at?: string;
}

interface TrackPointInput {
  lat: number;
  lng: number;
  recorded_at: string;
  accuracy?: number;
  altitude?: number | null;
}

interface AppendPointsBody {
  points: TrackPointInput[];
}

/** Ein Track ist für Gäste nur bei visibility='guests' sichtbar, für seine Aufzeichnerin immer,
 *  und für andere Reisegruppen-Mitglieder bei visibility='shared' oder 'guests' (Standard beim
 *  Start: 'private', siehe DESIGN.md's Sichtbarkeitskonzept). */
function isTrackVisible(
  track: Pick<TrackRow, 'user_id' | 'visibility'>,
  userId: number | undefined,
  role: TripRole | null
): boolean {
  if (role === 'guest') {
    return track.visibility === 'guests';
  }

  return track.user_id === userId || track.visibility === 'shared' || track.visibility === 'guests';
}

function isExcursionInTrip(excursionId: number, tripId: number): boolean {
  if (!Number.isFinite(excursionId)) {
    return false;
  }

  return Boolean(
    db
      .prepare('SELECT 1 FROM ideas WHERE id = ? AND trip_id = ? AND deleted_at IS NULL')
      .get(excursionId, tripId)
  );
}

export const tracksRoutes: FastifyPluginAsync = async (app) => {
  const selectTrackByIdStmt = db.prepare(
    `SELECT location_tracks.*, users.username as author_username, users.avatar as author_avatar
     FROM location_tracks
     LEFT JOIN users ON location_tracks.user_id = users.id
     WHERE location_tracks.id = ?`
  );

  app.get<{ Querystring: { trip_id?: string } }>('/tracks', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    const role = getTripRole(Number(req.query.trip_id), req.session.userId!);

    if (role === 'guest') {
      const guestRows = db
        .prepare(
          `SELECT location_tracks.*, users.username as author_username, users.avatar as author_avatar
           FROM location_tracks
           LEFT JOIN users ON location_tracks.user_id = users.id
           WHERE location_tracks.trip_id = ? AND location_tracks.deleted_at IS NULL AND location_tracks.visibility = 'guests'
           ORDER BY location_tracks.started_at DESC`
        )
        .all(req.query.trip_id) as TrackRow[];
      return guestRows;
    }

    const rows = db
      .prepare(
        `SELECT location_tracks.*, users.username as author_username, users.avatar as author_avatar
         FROM location_tracks
         LEFT JOIN users ON location_tracks.user_id = users.id
         WHERE location_tracks.trip_id = ? AND location_tracks.deleted_at IS NULL AND (location_tracks.user_id = ? OR location_tracks.visibility IN ('shared', 'guests'))
         ORDER BY location_tracks.started_at DESC`
      )
      .all(req.query.trip_id, req.session.userId) as TrackRow[];
    return rows;
  });

  app.post<{ Body: StartTrackBody }>('/tracks', async (req, reply) => {
    const { trip_id, excursion_id, visibility, title } = req.body;

    if (!requireTripParticipant(reply, trip_id, req.session.userId)) {
      return;
    }

    if (
      excursion_id !== undefined &&
      excursion_id !== null &&
      !isExcursionInTrip(Number(excursion_id), trip_id)
    ) {
      return reply.code(400).send({ error: 'Ungültige Tour' });
    }

    const startedAt = new Date().toISOString();
    const resolvedVisibility = normalizeTrackVisibility(visibility, 'private');
    const result = db
      .prepare(
        `INSERT INTO location_tracks (trip_id, user_id, excursion_id, title, visibility, started_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        trip_id,
        req.session.userId,
        excursion_id ?? null,
        title ?? null,
        resolvedVisibility,
        startedAt
      );
    reply.code(201);
    return selectTrackByIdStmt.get(result.lastInsertRowid) as TrackRow;
  });

  // Batched Anhängen von GPS-Punkten (stores/trackRecording.ts flusht periodisch statt jeden
  // einzelnen Punkt zu senden). Bewusst KEIN recordActivity() hier - analog zum Kommentar bei
  // POST /realtime/position: einzelne GPS-Punkte sollen weder Aktivitäts-Log noch Push auslösen,
  // erst recht nicht in dieser Frequenz.
  app.post<{ Params: { id: string }; Body: AppendPointsBody }>(
    '/tracks/:id/points',
    async (req, reply) => {
      const track = db.prepare('SELECT * FROM location_tracks WHERE id = ?').get(req.params.id) as
        TrackRow | undefined;

      if (!track || track.deleted_at) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, track.trip_id, req.session.userId)) {
        return;
      }

      if (track.user_id !== req.session.userId) {
        return reply
          .code(403)
          .send({ error: 'Nur die aufzeichnende Person kann Punkte hinzufügen' });
      }

      const points = req.body.points ?? [];

      if (!points.length) {
        return reply.code(204).send();
      }

      const insert = db.prepare(
        'INSERT INTO location_track_points (track_id, lat, lng, recorded_at, accuracy, altitude) VALUES (?, ?, ?, ?, ?, ?)'
      );
      const insertAll = db.transaction((rows: TrackPointInput[]) => {
        for (const point of rows) {
          insert.run(
            track.id,
            point.lat,
            point.lng,
            point.recorded_at,
            point.accuracy ?? null,
            point.altitude !== undefined ? point.altitude : null
          );
        }
      });
      insertAll(points);
      return reply.code(204).send();
    }
  );

  app.get<{ Params: { id: string } }>('/tracks/:id/points', async (req, reply) => {
    const track = db.prepare('SELECT * FROM location_tracks WHERE id = ?').get(req.params.id) as
      TrackRow | undefined;

    if (!track) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, track.trip_id, req.session.userId)) {
      return;
    }

    const role = getTripRole(track.trip_id, req.session.userId!);

    if (track.deleted_at && role === 'guest') {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!isTrackVisible(track, req.session.userId, role)) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diese Aufzeichnung' });
    }

    return db
      .prepare('SELECT * FROM location_track_points WHERE track_id = ? ORDER BY recorded_at ASC')
      .all(track.id);
  });

  interface StopTrackBody {
    end_reason?: 'completed' | 'aborted';
  }

  app.post<{ Params: { id: string }; Body?: StopTrackBody }>(
    '/tracks/:id/stop',
    async (req, reply) => {
      const track = db.prepare('SELECT * FROM location_tracks WHERE id = ?').get(req.params.id) as
        TrackRow | undefined;

      if (!track || track.deleted_at) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, track.trip_id, req.session.userId)) {
        return;
      }

      if (track.user_id !== req.session.userId) {
        return reply
          .code(403)
          .send({ error: 'Nur die aufzeichnende Person kann die Aufzeichnung beenden' });
      }

      const endReason = req.body?.end_reason === 'aborted' ? 'aborted' : 'completed';
      const endedAt = new Date().toISOString();

      let finalTitle = track.title;

      if (!finalTitle || !finalTitle.trim()) {
        const points = db
          .prepare(
            'SELECT lat, lng, recorded_at, altitude FROM location_track_points WHERE track_id = ? ORDER BY recorded_at ASC'
          )
          .all(track.id) as {
          lat: number;
          lng: number;
          recorded_at: string;
          altitude?: number | null;
        }[];

        finalTitle = await generateSmartTrackTitle({
          startedAt: track.started_at,
          endedAt,
          points,
        });
      }

      db.prepare(
        'UPDATE location_tracks SET ended_at = ?, end_reason = ?, title = ? WHERE id = ?'
      ).run(endedAt, endReason, finalTitle, track.id);
      return selectTrackByIdStmt.get(track.id) as TrackRow;
    }
  );

  app.post<{ Params: { id: string } }>('/tracks/:id/suggest-title', async (req, reply) => {
    const track = db.prepare('SELECT * FROM location_tracks WHERE id = ?').get(req.params.id) as
      TrackRow | undefined;

    if (!track || track.deleted_at) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, track.trip_id, req.session.userId)) {
      return;
    }

    if (track.visibility === 'private' && track.user_id !== req.session.userId) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diese Aufzeichnung' });
    }

    const points = db
      .prepare(
        'SELECT lat, lng, recorded_at, altitude FROM location_track_points WHERE track_id = ? ORDER BY recorded_at ASC'
      )
      .all(track.id) as {
      lat: number;
      lng: number;
      recorded_at: string;
      altitude?: number | null;
    }[];

    const suggestedTitle = await generateSmartTrackTitle({
      startedAt: track.started_at,
      endedAt: track.ended_at,
      points,
    });

    return { title: suggestedTitle };
  });

  app.put<{ Params: { id: string }; Body: UpdateTrackBody }>('/tracks/:id', async (req, reply) => {
    const track = db.prepare('SELECT * FROM location_tracks WHERE id = ?').get(req.params.id) as
      TrackRow | undefined;

    if (!track || track.deleted_at) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, track.trip_id, req.session.userId)) {
      return;
    }

    const isOwner = track.user_id === req.session.userId;

    if (!isOwner && track.visibility === 'private') {
      return reply
        .code(403)
        .send({ error: 'Nur die aufzeichnende Person kann private Aufzeichnungen bearbeiten' });
    }

    const title = req.body.title !== undefined ? req.body.title : track.title;
    const visibility = normalizeTrackVisibility(req.body.visibility, track.visibility);

    if (!isOwner && visibility === 'private') {
      return reply
        .code(403)
        .send({ error: 'Nur die aufzeichnende Person kann private Aufzeichnungen ändern' });
    }

    const excursionId =
      req.body.excursion_id !== undefined ? req.body.excursion_id : track.excursion_id;

    if (
      req.body.excursion_id !== undefined &&
      req.body.excursion_id !== null &&
      !isExcursionInTrip(Number(req.body.excursion_id), track.trip_id)
    ) {
      return reply.code(400).send({ error: 'Ungültige Tour' });
    }

    let startedAt = track.started_at;
    let endedAt = track.ended_at;

    if (req.body.started_at !== undefined) {
      const parsed = new Date(req.body.started_at);

      if (isNaN(parsed.getTime())) {
        return reply.code(400).send({ error: 'Ungültiges Datumsformat für started_at' });
      }

      const newStartMs = parsed.getTime();
      const oldStartMs = new Date(track.started_at).getTime();
      const deltaMs = newStartMs - oldStartMs;
      startedAt = parsed.toISOString();

      if (deltaMs !== 0) {
        if (endedAt) {
          const oldEndMs = new Date(endedAt).getTime();

          if (!isNaN(oldEndMs)) {
            endedAt = new Date(oldEndMs + deltaMs).toISOString();
          }
        }

        const points = db
          .prepare('SELECT id, recorded_at FROM location_track_points WHERE track_id = ?')
          .all(track.id) as { id: number; recorded_at: string }[];

        if (points.length > 0) {
          const updatePoint = db.prepare(
            'UPDATE location_track_points SET recorded_at = ? WHERE id = ?'
          );
          const updateAllPoints = db.transaction((pts: typeof points) => {
            for (const pt of pts) {
              const timeMs = new Date(pt.recorded_at).getTime();

              if (!isNaN(timeMs)) {
                updatePoint.run(new Date(timeMs + deltaMs).toISOString(), pt.id);
              }
            }
          });
          updateAllPoints(points);
        }
      }
    }

    db.prepare(
      'UPDATE location_tracks SET title = ?, visibility = ?, excursion_id = ?, started_at = ?, ended_at = ? WHERE id = ?'
    ).run(title, visibility, excursionId, startedAt, endedAt, track.id);

    // Erst beim Wechsel auf "geteilt" benachrichtigen/hervorheben (nicht bei jeder sonstigen
    // Bearbeitung wie Titel/Tour-Kopplung) - Domäne 'ideas' wiederverwendet statt einer eigenen
    // LiveDomain, da Aufzeichnungen visuell/organisatorisch in ExcursionsView.vue/der Karte leben
    // und kein eigenes Nav-Item haben (siehe Plan-Kommentar).
    if (track.visibility === 'private' && (visibility === 'shared' || visibility === 'guests')) {
      recordActivity(
        track.trip_id,
        'ideas',
        track.excursion_id ?? track.id,
        'track-shared',
        req.session.userId!
      );
    }

    return selectTrackByIdStmt.get(track.id) as TrackRow;
  });

  app.patch<{ Params: { id: string }; Body: { visibility?: TrackVisibility } }>(
    '/tracks/:id/visibility',
    async (req, reply) => {
      const track = db.prepare('SELECT * FROM location_tracks WHERE id = ?').get(req.params.id) as
        TrackRow | undefined;

      if (!track || track.deleted_at) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, track.trip_id, req.session.userId)) {
        return;
      }

      const rawVisibility = req.body?.visibility;

      if (
        typeof rawVisibility !== 'string' ||
        !VALID_TRACK_VISIBILITIES.has(rawVisibility as TrackVisibility)
      ) {
        return reply.code(400).send({ error: 'Ungültige Sichtbarkeit' });
      }

      const nextVisibility = rawVisibility as TrackVisibility;
      const isOwner = track.user_id === req.session.userId;

      if (!isOwner) {
        if (track.visibility === 'private' || nextVisibility === 'private') {
          return reply
            .code(403)
            .send({ error: 'Nur die aufzeichnende Person kann private Aufzeichnungen ändern' });
        }
      }

      db.prepare('UPDATE location_tracks SET visibility = ? WHERE id = ?').run(
        nextVisibility,
        track.id
      );

      if (
        track.visibility === 'private' &&
        (nextVisibility === 'shared' || nextVisibility === 'guests')
      ) {
        recordActivity(
          track.trip_id,
          'ideas',
          track.excursion_id ?? track.id,
          'track-shared',
          req.session.userId!
        );
      }

      return selectTrackByIdStmt.get(track.id) as TrackRow;
    }
  );

  app.delete<{ Params: { id: string } }>('/tracks/:id', async (req, reply) => {
    const track = db.prepare('SELECT * FROM location_tracks WHERE id = ?').get(req.params.id) as
      TrackRow | undefined;

    if (!track || track.deleted_at) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, track.trip_id, req.session.userId)) {
      return;
    }

    const isOwner = track.user_id === req.session.userId;

    if (!isOwner && track.visibility === 'private') {
      return reply
        .code(403)
        .send({ error: 'Nur die aufzeichnende Person kann private Aufzeichnungen löschen' });
    }

    if (!isOwner && !track.ended_at) {
      return reply
        .code(403)
        .send({ error: 'Nur die aufzeichnende Person kann eine laufende Aufzeichnung löschen' });
    }

    db.prepare('UPDATE location_tracks SET deleted_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      track.id
    );
    return reply.code(204).send();
  });
};
