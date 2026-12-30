import type { FastifyPluginAsync } from 'fastify';
import {
  db,
  TRASH_TABLES,
  hardDeleteTrashItems,
  resolveDefaultBudgetForExpense,
} from '../db/index.js';
import { isTripAdmin, requireTripParticipant } from '../tripAccess.js';
import { recordActivity } from '../activity.js';
import { isPhotoVisibleInTrash } from '../services/photoSync.js';

// Zuordnung des Papierkorb-Typs (TRASH_CONFIG unten) zur Nav-Item-Domäne für Echtzeit-Sync/
// Nav-Badges (stores/liveSync.ts im Frontend) – Wiederherstellen soll dieselbe Domäne "aufleuchten"
// lassen, in der das Objekt ursprünglich lebt, nicht einen generischen "trash"-Punkt.
const DOMAIN_BY_TYPE: Record<string, string> = {
  schedule_item: 'schedule',
  excursion: 'ideas',
  spot: 'spots',
  budget_item: 'budget',
  budget_transfer: 'budget',
  todo: 'todos',
  packing_item: 'packing',
  shopping_item: 'shopping',
  note: 'notes',
  diary_entry: 'diary',
  location_track: 'ideas',
  trip_category: 'trip',
  trip_photo: 'photos',
};

// Konfiguration für den Papierkorb (weicher Löschvorgang, siehe db/index.ts's TRASH_TABLES):
// je Objekttyp Tabelle, deutsches Label (für die Papierkorb-Ansicht) und optional eine
// Restore-Kopplung für Zeilen, die beim Löschen des Haupt-Objekts mit "weggelöscht" wurden
// (siehe routes/ideas.ts/spots.ts/travel.ts) und beim Wiederherstellen ebenfalls
// zurückgeholt werden müssen.
interface TrashConfig {
  type: string;
  table: string;
  label: string;
  onRestore?: (id: string) => void;
  // Überschreibt die generische "SELECT * FROM table"-Listen-Query, falls ein Typ mehr als reine
  // Trip-Mitgliedschaft prüfen muss (siehe budget_item unten: private Budget-Töpfe dürfen nicht über
  // den Papierkorb an andere Mitglieder durchsickern).
  listQuery?: (tripId: string, userId: number | undefined) => Record<string, unknown>[];
  // Zusätzlicher Sichtbarkeits-Check vor dem Wiederherstellen (analog zu listQuery).
  checkVisible?: (id: string, userId: number | undefined) => boolean;
  // Zusätzlicher Berechtigungs-Check vor dem endgültigen Löschen (z. B. Uploader/Admin bei Fotos).
  checkCanHardDelete?: (id: string, userId: number | undefined) => boolean;
}

// Private Standort-Aufzeichnungen (visibility='private', Standard beim Start, siehe routes/tracks.ts)
// dürfen auch gelöscht nicht über den Papierkorb an andere Mitglieder durchsickern - gleiches
// Prinzip wie private Budget-Töpfe unten.
function isTrackVisible(id: string, userId: number | undefined): boolean {
  const row = db.prepare('SELECT user_id, visibility FROM location_tracks WHERE id = ?').get(id) as
    { user_id: number; visibility: string } | undefined;

  if (!row) {
    return true;
  } // nicht gefunden - lässt den 404-Pfad des Aufrufers greifen

  return row.user_id === userId || row.visibility === 'shared' || row.visibility === 'guests';
}

function isBudgetItemVisible(id: string, userId: number | undefined): boolean {
  const row = db
    .prepare(
      `SELECT bi.budget_id, b.owner_id FROM budget_items bi
       LEFT JOIN budgets b ON b.id = bi.budget_id
       WHERE bi.id = ?`
    )
    .get(id) as { budget_id: number | null; owner_id: number | null } | undefined;

  if (!row) {
    return true;
  } // nicht gefunden - lässt den 404-Pfad des Aufrufers greifen

  return row.budget_id == null || row.owner_id == null || row.owner_id === userId;
}

function canHardDeletePhoto(id: string, userId: number | undefined): boolean {
  const row = db.prepare('SELECT trip_id, uploaded_by FROM trip_photos WHERE id = ?').get(id) as
    { trip_id: number; uploaded_by: number | null } | undefined;

  if (!row) {
    return true;
  }

  return userId != null && (row.uploaded_by === userId || isTripAdmin(row.trip_id, userId));
}

const TRASH_CONFIG: TrashConfig[] = [
  { type: 'schedule_item', table: 'schedule_items', label: 'Kalender-Termin' },
  {
    type: 'excursion',
    table: 'ideas',
    label: 'Ausflug',
    // Seit #176 kann eine Tour (role gesetzt, ehemalige Reise-Etappe) eigene budget_expense_ids
    // tragen - restoreLinkedBudgetExpense() ist bei einer normalen Tour ohne Budget-Sync ein No-Op.
    onRestore: (id) => {
      restoreLinkedBudgetExpense('ideas', id);
      const legs = db
        .prepare('SELECT budget_expense_id FROM excursion_legs WHERE idea_id = ?')
        .all(id) as { budget_expense_id: number | null }[];

      for (const leg of legs) {
        if (leg.budget_expense_id) {
          db.prepare(
            'UPDATE budget_items SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL'
          ).run(leg.budget_expense_id);
          ensureRestoredBudgetExpenseHasBudget(leg.budget_expense_id);
        }
      }
    },
  },
  {
    type: 'spot',
    table: 'spots',
    label: 'Spot',
    // Betrifft alle Spots mit verknüpftem Budget-Eintrag (budget_expense_id gesetzt) – bei Spots
    // ohne Budget-Sync ist die Spalte leer, restoreLinkedBudgetExpense() ist dann ein No-Op.
    onRestore: (id) => restoreLinkedBudgetExpense('spots', id),
  },
  {
    type: 'budget_item',
    table: 'budget_items',
    label: 'Ausgabe',
    onRestore: (id) => ensureRestoredBudgetExpenseHasBudget(Number(id)),
    // Ausgaben aus einem fremden privaten Budget-Topf dürfen auch gelöscht nicht über den
    // Papierkorb an andere Mitglieder durchsickern (gleiche Regel wie bei GET /budget).
    listQuery: (tripId, userId) =>
      db
        .prepare(
          `SELECT bi.* FROM budget_items bi
           LEFT JOIN budgets b ON b.id = bi.budget_id
           WHERE bi.trip_id = ? AND bi.deleted_at IS NOT NULL
             AND (bi.budget_id IS NULL OR b.owner_id IS NULL OR b.owner_id = ?)`
        )
        .all(tripId, userId ?? null) as Record<string, unknown>[],
    checkVisible: isBudgetItemVisible,
  },
  { type: 'budget_transfer', table: 'budget_transfers', label: 'Überweisung' },
  { type: 'todo', table: 'todo_items', label: 'ToDo' },
  { type: 'packing_item', table: 'packing_items', label: 'Packlisten-Eintrag' },
  { type: 'shopping_item', table: 'shopping_items', label: 'Einkaufslisten-Eintrag' },
  { type: 'note', table: 'notes', label: 'Notiz' },
  { type: 'diary_entry', table: 'diary_entries', label: 'Tagebuch-Eintrag' },
  {
    type: 'location_track',
    table: 'location_tracks',
    label: 'Standort-Aufzeichnung',
    // Private Aufzeichnungen anderer Mitglieder dürfen weder gelistet noch wiederhergestellt
    // sichtbar sein (gleiches Muster wie bei budget_item oben).
    listQuery: (tripId, userId) =>
      db
        .prepare(
          `SELECT * FROM location_tracks
           WHERE trip_id = ? AND deleted_at IS NOT NULL AND (user_id = ? OR visibility IN ('shared', 'guests'))`
        )
        .all(tripId, userId ?? null) as Record<string, unknown>[],
    checkVisible: isTrackVisible,
  },
  {
    type: 'trip_category',
    table: 'trip_categories',
    label: 'Kategorie',
  },
  {
    type: 'trip_photo',
    table: 'trip_photos',
    label: 'Foto',
    listQuery: (tripId, userId) => {
      const rows = db
        .prepare('SELECT * FROM trip_photos WHERE trip_id = ? AND deleted_at IS NOT NULL')
        .all(tripId) as Record<string, unknown>[];
      return rows.filter((row) => isPhotoVisibleInTrash(row.id as number, userId));
    },
    checkVisible: (id, userId) => isPhotoVisibleInTrash(Number(id), userId),
    checkCanHardDelete: canHardDeletePhoto,
  },
];

function ensureRestoredBudgetExpenseHasBudget(expenseId: number) {
  const item = db
    .prepare('SELECT id, trip_id, budget_id, paid_by_user_id FROM budget_items WHERE id = ?')
    .get(expenseId) as
    | { id: number; trip_id: number; budget_id: number | null; paid_by_user_id: number | null }
    | undefined;

  if (!item) {
    return;
  }

  const validBudget =
    item.budget_id != null
      ? db
          .prepare('SELECT id FROM budgets WHERE id = ? AND trip_id = ?')
          .get(item.budget_id, item.trip_id)
      : undefined;

  if (!validBudget) {
    const fallbackBudgetId = resolveDefaultBudgetForExpense(item.trip_id, item.paid_by_user_id);
    db.prepare('UPDATE budget_items SET budget_id = ? WHERE id = ?').run(fallbackBudgetId, item.id);
  }
}

function restoreLinkedBudgetExpense(table: string, id: string) {
  const row = db.prepare(`SELECT budget_expense_id FROM ${table} WHERE id = ?`).get(id) as
    { budget_expense_id: number | null } | undefined;

  if (row?.budget_expense_id) {
    db.prepare(
      'UPDATE budget_items SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL'
    ).run(row.budget_expense_id);
    ensureRestoredBudgetExpenseHasBudget(row.budget_expense_id);
  }
}

export const trashRoutes: FastifyPluginAsync = async (app) => {
  // Listet alle weich gelöschten Objekte eines Urlaubs über alle Objekttypen hinweg, neueste
  // Löschung zuerst. `data` trägt die komplette Zeile (statt eines vorformatierten Titels) – die
  // Papierkorb-Ansicht im Frontend kennt pro Typ bereits die passenden Icons/Formatierungen
  // (spotCategoryMeta, scheduleCategory, …) und formatiert damit selbst.
  app.get<{ Querystring: { trip_id?: string } }>('/trash', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripParticipant(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    const entries = TRASH_CONFIG.flatMap((config) => {
      const rows = config.listQuery
        ? config.listQuery(req.query.trip_id as string, req.session.userId)
        : (db
            .prepare(`SELECT * FROM ${config.table} WHERE trip_id = ? AND deleted_at IS NOT NULL`)
            .all(req.query.trip_id) as Record<string, unknown>[]);
      return rows.map((row) => ({
        type: config.type,
        id: row.id as number,
        label: config.label,
        deletedAt: row.deleted_at as string,
        data: row,
      }));
    });
    entries.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    return entries;
  });

  app.post<{ Params: { type: string; id: string } }>(
    '/trash/:type/:id/restore',
    async (req, reply) => {
      const config = TRASH_CONFIG.find((item) => item.type === req.params.type);

      if (!config) {
        return reply.code(400).send({ error: 'Unbekannter Objekttyp' });
      }

      const existingRow = db
        .prepare(`SELECT trip_id FROM ${config.table} WHERE id = ?`)
        .get(req.params.id) as { trip_id: number } | undefined;

      if (!existingRow) {
        return reply.code(404).send({ error: 'Nicht gefunden oder nicht gelöscht' });
      }

      if (!requireTripParticipant(reply, existingRow.trip_id, req.session.userId)) {
        return;
      }

      if (config.checkVisible && !config.checkVisible(req.params.id, req.session.userId)) {
        return reply.code(403).send({ error: 'Kein Zugriff auf dieses Objekt' });
      }

      if (config.type === 'trip_category') {
        const cat = db
          .prepare('SELECT trip_id, type, name FROM trip_categories WHERE id = ?')
          .get(req.params.id) as { trip_id: number; type: string; name: string } | undefined;

        if (cat) {
          db.prepare(
            'DELETE FROM trip_categories WHERE trip_id = ? AND type = ? AND name = ? AND id != ? AND deleted_at IS NULL'
          ).run(cat.trip_id, cat.type, cat.name, req.params.id);
        }
      }

      const result = db
        .prepare(
          `UPDATE ${config.table} SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL`
        )
        .run(req.params.id);

      if (result.changes === 0) {
        return reply.code(404).send({ error: 'Nicht gefunden oder nicht gelöscht' });
      }

      config.onRestore?.(req.params.id);
      recordActivity(
        existingRow.trip_id,
        DOMAIN_BY_TYPE[req.params.type] ?? req.params.type,
        Number(req.params.id),
        'restored',
        req.session.userId!
      );
      return db.prepare(`SELECT * FROM ${config.table} WHERE id = ?`).get(req.params.id);
    }
  );

  app.delete<{ Params: { type: string; id: string } }>('/trash/:type/:id', async (req, reply) => {
    const config = TRASH_CONFIG.find((item) => item.type === req.params.type);

    if (!config) {
      return reply.code(400).send({ error: 'Unbekannter Objekttyp' });
    }

    const existingRow = db
      .prepare(`SELECT trip_id FROM ${config.table} WHERE id = ? AND deleted_at IS NOT NULL`)
      .get(req.params.id) as { trip_id: number } | undefined;

    if (!existingRow) {
      return reply.code(404).send({ error: 'Nicht gefunden oder nicht gelöscht' });
    }

    if (!requireTripParticipant(reply, existingRow.trip_id, req.session.userId)) {
      return;
    }

    if (config.checkVisible && !config.checkVisible(req.params.id, req.session.userId)) {
      return reply.code(403).send({ error: 'Kein Zugriff auf dieses Objekt' });
    }

    if (
      config.checkCanHardDelete &&
      !config.checkCanHardDelete(req.params.id, req.session.userId)
    ) {
      return reply.code(403).send({
        error:
          'Nur die Uploaderin/der Uploader oder Trip-Admins dürfen dieses Foto endgültig löschen',
      });
    }

    // table is validated by TRASH_CONFIG which maps to TRASH_TABLES
    hardDeleteTrashItems(config.table as (typeof TRASH_TABLES)[number], [Number(req.params.id)]);
    return { success: true };
  });

  app.delete<{ Querystring: { trip_id?: string } }>('/trash', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripParticipant(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    const tripId = req.query.trip_id;

    for (const config of TRASH_CONFIG) {
      // Find all items that are soft deleted for this trip in this table
      const rows = config.listQuery
        ? config.listQuery(tripId, req.session.userId)
        : (db
            .prepare(`SELECT id FROM ${config.table} WHERE trip_id = ? AND deleted_at IS NOT NULL`)
            .all(tripId) as { id: number }[]);

      const ids = rows.map((row) => (row as { id: number }).id);
      const deletableIds = config.checkCanHardDelete
        ? ids.filter((id) => config.checkCanHardDelete!(String(id), req.session.userId))
        : ids;

      if (deletableIds.length) {
        hardDeleteTrashItems(config.table as (typeof TRASH_TABLES)[number], deletableIds);
      }
    }

    return { success: true };
  });
};
