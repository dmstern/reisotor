import type { FastifyPluginAsync } from 'fastify';
import { db } from '../db/index.js';
import { requireTripParticipant } from '../tripAccess.js';
import { recordActivity } from '../activity.js';
import { sanitizeHtml } from '../utils/sanitizeHtml.js';

interface NoteBody {
  trip_id: number;
  title?: string;
  content: string;
  content_format?: 'html' | 'legacy';
  is_draft?: boolean;
}

interface CommentBody {
  content: string;
}

const selectNotesByTripStmt = db.prepare(
  'SELECT * FROM notes WHERE trip_id = ? AND deleted_at IS NULL AND (is_draft = 0 OR created_by = ?) ORDER BY created_at DESC, id DESC'
);
const insertNoteStmt = db.prepare(
  'INSERT INTO notes (trip_id, title, content, content_format, created_by, created_at, is_draft) VALUES (?, ?, ?, ?, ?, ?, ?)'
);
const selectNoteByIdStmt = db.prepare('SELECT * FROM notes WHERE id = ?');
const selectNoteForAuthStmt = db.prepare(
  'SELECT trip_id, created_by, is_draft FROM notes WHERE id = ?'
);
const updateNoteStmt = db.prepare(
  'UPDATE notes SET title = ?, content = ?, content_format = ?, updated_at = ?, is_draft = ? WHERE id = ?'
);
const softDeleteNoteStmt = db.prepare(
  'UPDATE notes SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL'
);
const selectNoteLikesByTripStmt = db.prepare(
  `SELECT note_likes.* FROM note_likes
   JOIN notes ON notes.id = note_likes.note_id
   WHERE notes.trip_id = ? AND notes.deleted_at IS NULL`
);
const selectNoteCommentsByTripStmt = db.prepare(
  `SELECT note_comments.*,
     (SELECT COUNT(*) FROM note_comment_likes WHERE comment_id = note_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM note_comment_likes WHERE comment_id = note_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM note_comments
   JOIN notes ON notes.id = note_comments.note_id
   WHERE notes.trip_id = ? AND notes.deleted_at IS NULL
   ORDER BY note_comments.created_at ASC, note_comments.id ASC`
);
const selectNoteTripIdStmt = db.prepare('SELECT id, trip_id FROM notes WHERE id = ?');
const selectNoteLikeStmt = db.prepare(
  'SELECT id FROM note_likes WHERE note_id = ? AND user_id = ?'
);
const deleteNoteLikeStmt = db.prepare('DELETE FROM note_likes WHERE id = ?');
const insertNoteLikeStmt = db.prepare(
  'INSERT INTO note_likes (note_id, user_id, created_at) VALUES (?, ?, ?)'
);
const insertNoteCommentStmt = db.prepare(
  'INSERT INTO note_comments (note_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
);
const selectNoteCommentByIdStmt = db.prepare(
  `SELECT note_comments.*,
     (SELECT COUNT(*) FROM note_comment_likes WHERE comment_id = note_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM note_comment_likes WHERE comment_id = note_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM note_comments WHERE id = ?`
);
const selectNoteCommentAuthStmt = db.prepare(
  `SELECT note_comments.id, note_comments.author_id, notes.trip_id FROM note_comments
   JOIN notes ON notes.id = note_comments.note_id
   WHERE note_comments.id = ?`
);
const deleteNoteCommentStmt = db.prepare('DELETE FROM note_comments WHERE id = ?');
const updateNoteCommentStmt = db.prepare(
  'UPDATE note_comments SET content = ?, updated_at = ? WHERE id = ?'
);
const selectNoteCommentLikeStmt = db.prepare(
  'SELECT id FROM note_comment_likes WHERE comment_id = ? AND user_id = ?'
);
const insertNoteCommentLikeStmt = db.prepare(
  'INSERT INTO note_comment_likes (comment_id, user_id, created_at) VALUES (?, ?, ?)'
);
const deleteNoteCommentLikeStmt = db.prepare('DELETE FROM note_comment_likes WHERE id = ?');
const countNoteCommentLikesStmt = db.prepare(
  'SELECT COUNT(*) as count FROM note_comment_likes WHERE comment_id = ?'
);

export const notesRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: { trip_id?: string } }>('/notes', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripParticipant(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    // Entwürfe (is_draft) sind rein persönlich (#89) - nur für die eigene created_by sichtbar, damit
    // sie nicht schon vor dem Veröffentlichen für andere Trip-Mitglieder in der Liste auftauchen.
    return selectNotesByTripStmt.all(req.query.trip_id, req.session.userId);
  });

  app.post<{ Body: NoteBody }>('/notes', async (req, reply) => {
    const { trip_id, title, content } = req.body;

    if (!requireTripParticipant(reply, trip_id, req.session.userId)) {
      return;
    }

    const isHtml = req.body.content_format === 'html';
    const now = new Date().toISOString();
    const result = insertNoteStmt.run(
      trip_id,
      title ?? null,
      isHtml ? sanitizeHtml(content) : content,
      isHtml ? 'html' : 'legacy',
      req.session.userId,
      now,
      req.body.is_draft ? 1 : 0
    );
    recordActivity(
      trip_id,
      'notes',
      result.lastInsertRowid as number,
      'created',
      req.session.userId!
    );
    reply.code(201);
    return selectNoteByIdStmt.get(result.lastInsertRowid);
  });

  app.put<{ Params: { id: string }; Body: NoteBody }>('/notes/:id', async (req, reply) => {
    const existingNote = selectNoteForAuthStmt.get(req.params.id) as
      { trip_id: number; created_by: number | null; is_draft: number } | undefined;

    if (!existingNote) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existingNote.trip_id, req.session.userId)) {
      return;
    }

    // Ein Entwurf bleibt auch beim Bearbeiten rein persönlich - anders als veröffentlichte Notizen
    // (dort darf jedes Trip-Mitglied mitschreiben) darf ihn nur die anlegende Person anfassen.
    if (existingNote.is_draft && existingNote.created_by !== req.session.userId) {
      return reply
        .code(403)
        .send({ error: 'Nur die Autorin/der Autor kann diesen Entwurf bearbeiten' });
    }

    const { title, content } = req.body;
    const isHtml = req.body.content_format === 'html';
    const now = new Date().toISOString();
    let isDraft = existingNote.is_draft;

    if (req.body.is_draft !== undefined) {
      isDraft = req.body.is_draft ? 1 : 0;
    }

    const result = updateNoteStmt.run(
      title ?? null,
      isHtml ? sanitizeHtml(content) : content,
      isHtml ? 'html' : 'legacy',
      now,
      isDraft,
      req.params.id
    );

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    recordActivity(
      existingNote.trip_id,
      'notes',
      Number(req.params.id),
      'updated',
      req.session.userId!
    );
    return selectNoteByIdStmt.get(req.params.id);
  });

  // Weicher Löschvorgang (Papierkorb, routes/trash.ts): setzt nur deleted_at statt die Zeile
  // wirklich zu entfernen.
  app.delete<{ Params: { id: string } }>('/notes/:id', async (req, reply) => {
    const existingNote = selectNoteForAuthStmt.get(req.params.id) as
      { trip_id: number; created_by: number | null; is_draft: number } | undefined;

    if (!existingNote) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existingNote.trip_id, req.session.userId)) {
      return;
    }

    if (existingNote.is_draft && existingNote.created_by !== req.session.userId) {
      return reply
        .code(403)
        .send({ error: 'Nur die Autorin/der Autor kann diesen Entwurf löschen' });
    }

    const result = softDeleteNoteStmt.run(new Date().toISOString(), req.params.id);

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    recordActivity(
      existingNote.trip_id,
      'notes',
      Number(req.params.id),
      'deleted',
      req.session.userId!
    );
    return reply.code(204).send();
  });

  app.get<{ Querystring: { trip_id?: string } }>('/notes/likes', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripParticipant(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    return selectNoteLikesByTripStmt.all(req.query.trip_id);
  });

  app.get<{ Querystring: { trip_id?: string } }>('/notes/comments', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripParticipant(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    return selectNoteCommentsByTripStmt.all(req.session.userId ?? null, req.query.trip_id);
  });

  app.post<{ Params: { id: string } }>('/notes/:id/like', async (req, reply) => {
    const note = selectNoteTripIdStmt.get(req.params.id) as
      { id: number; trip_id: number } | undefined;

    if (!note) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, note.trip_id, req.session.userId)) {
      return;
    }

    const existing = selectNoteLikeStmt.get(req.params.id, req.session.userId) as
      { id: number } | undefined;

    if (existing) {
      deleteNoteLikeStmt.run(existing.id);
      return { liked: false };
    }

    insertNoteLikeStmt.run(req.params.id, req.session.userId, new Date().toISOString());
    // Nur beim Liken selbst, nicht beim Zurücknehmen (#97, Notification-Inbox) - ein Un-Like ist kein
    // neues, benachrichtigungswürdiges Ereignis.
    recordActivity(note.trip_id, 'notes', note.id, 'liked', req.session.userId!);
    return { liked: true };
  });

  app.post<{ Params: { id: string }; Body: CommentBody }>(
    '/notes/:id/comments',
    async (req, reply) => {
      const note = selectNoteTripIdStmt.get(req.params.id) as
        { id: number; trip_id: number } | undefined;

      if (!note) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, note.trip_id, req.session.userId)) {
        return;
      }

      const result = insertNoteCommentStmt.run(
        req.params.id,
        req.session.userId,
        req.body.content,
        new Date().toISOString()
      );
      recordActivity(note.trip_id, 'notes', note.id, 'commented', req.session.userId!);
      reply.code(201);
      return selectNoteCommentByIdStmt.get(req.session.userId ?? null, result.lastInsertRowid);
    }
  );

  app.delete<{ Params: { id: string } }>('/notes/comments/:id', async (req, reply) => {
    const comment = selectNoteCommentAuthStmt.get(req.params.id) as
      { id: number; author_id: number; trip_id: number } | undefined;

    if (!comment) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, comment.trip_id, req.session.userId)) {
      return;
    }

    if (comment.author_id !== req.session.userId) {
      return reply
        .code(403)
        .send({ error: 'Nur die Autorin/der Autor kann diesen Kommentar löschen' });
    }

    deleteNoteCommentStmt.run(req.params.id);
    return reply.code(204).send();
  });

  app.put<{ Params: { id: string }; Body: CommentBody }>(
    '/notes/comments/:id',
    async (req, reply) => {
      const content = req.body?.content?.trim();

      if (!content) {
        return reply.code(400).send({ error: 'Inhalt darf nicht leer sein' });
      }

      const comment = selectNoteCommentAuthStmt.get(req.params.id) as
        { id: number; author_id: number; trip_id: number } | undefined;

      if (!comment) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, comment.trip_id, req.session.userId)) {
        return;
      }

      if (comment.author_id !== req.session.userId) {
        return reply
          .code(403)
          .send({ error: 'Nur die Autorin/der Autor kann diesen Kommentar bearbeiten' });
      }

      updateNoteCommentStmt.run(content, new Date().toISOString(), req.params.id);
      return selectNoteCommentByIdStmt.get(req.session.userId ?? null, req.params.id);
    }
  );

  app.post<{ Params: { id: string } }>('/notes/comments/:id/like', async (req, reply) => {
    const comment = selectNoteCommentAuthStmt.get(req.params.id) as
      { id: number; author_id: number; trip_id: number } | undefined;

    if (!comment) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, comment.trip_id, req.session.userId)) {
      return;
    }

    const existing = selectNoteCommentLikeStmt.get(req.params.id, req.session.userId) as
      { id: number } | undefined;

    let liked: boolean;

    if (existing) {
      deleteNoteCommentLikeStmt.run(existing.id);
      liked = false;
    } else {
      insertNoteCommentLikeStmt.run(req.params.id, req.session.userId, new Date().toISOString());
      recordActivity(comment.trip_id, 'notes', comment.id, 'liked', req.session.userId!);
      liked = true;
    }

    const countRow = countNoteCommentLikesStmt.get(req.params.id) as { count: number };
    return { liked, like_count: countRow.count };
  });
};
