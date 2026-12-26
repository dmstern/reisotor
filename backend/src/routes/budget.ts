import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { db, purgeAttachmentsForEntities } from '../db/index.js';
import { isTripParticipant, requireTripParticipant } from '../tripAccess.js';
import { recordActivity } from '../activity.js';
import { ensureTripCategory } from './tripCategories.js';
import { sanitizeHtml } from '../utils/sanitizeHtml.js';

interface ExpenseBody {
  trip_id: number;
  title: string;
  category?: string;
  amount: number;
  paid_by_user_id?: number | null;
  date?: string;
  note?: string;
  budget_id?: number | null;
}

interface BudgetBody {
  trip_id: number;
  name: string;
  owner_id?: number | null;
  target_amount?: number | null;
}

interface TransferBody {
  trip_id: number;
  from_user_id: number;
  to_user_id: number;
  amount: number;
  date?: string;
  note?: string;
}

function requireTripId(
  query: { trip_id?: string },
  reply: { code: (n: number) => { send: (b: unknown) => unknown } }
) {
  if (!query.trip_id) {
    reply.code(400).send({ error: 'trip_id erforderlich' });
    return false;
  }

  return true;
}

// Ein Budget ist für alle sichtbar/veränderbar, deren owner_id NULL ist (geteilt); ein persönliches
// Budget (owner_id gesetzt) nur für seinen Besitzer. "Echte" Privatsphäre statt nur eines UI-Labels
// - siehe CLAUDE.md-Plan zur Budget-Überarbeitung.
function isBudgetVisibleTo(
  budget: { owner_id: number | null },
  userId: number | undefined
): boolean {
  return budget.owner_id == null || budget.owner_id === userId;
}

// Zentraler Zugriffs-Check für Ausgaben, die (optional) einem Budget-Topf zugeordnet sind: ohne
// budget_id gibt es nichts zu prüfen; mit budget_id muss der Topf existieren und für die anfragende
// Person sichtbar sein (sonst könnte man z. B. eine Ausgabe in einen fremden privaten Topf
// verschieben oder eine dort bereits verknüpfte Ausgabe trotzdem bearbeiten/löschen). Analag zu
// requireTripParticipant: sendet bei `false` bereits selbst eine Antwort, Aufrufer müssen dann sofort
// zurückkehren.
const selectBudgetOwnerByIdStmt = db.prepare('SELECT owner_id FROM budgets WHERE id = ?');
const selectBudgetItemsByTripStmt = db.prepare(
  `SELECT bi.* FROM budget_items bi
   LEFT JOIN budgets b ON b.id = bi.budget_id
   WHERE bi.trip_id = ? AND bi.deleted_at IS NULL
     AND (bi.budget_id IS NULL OR b.owner_id IS NULL OR b.owner_id = ?)
   ORDER BY bi.date DESC, bi.id DESC`
);
const insertBudgetItemStmt = db.prepare(
  `INSERT INTO budget_items (trip_id, title, category, amount, paid_by_user_id, date, note, budget_id)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
);
const selectBudgetItemByIdStmt = db.prepare('SELECT * FROM budget_items WHERE id = ?');
const selectBudgetItemAuthStmt = db.prepare(
  'SELECT trip_id, budget_id FROM budget_items WHERE id = ?'
);
const updateBudgetItemStmt = db.prepare(
  `UPDATE budget_items SET title = ?, category = ?, amount = ?, paid_by_user_id = ?, date = ?, note = ?, budget_id = ?
   WHERE id = ?`
);
const softDeleteBudgetItemStmt = db.prepare(
  'UPDATE budget_items SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL'
);
const selectBudgetsByTripStmt = db.prepare(
  'SELECT * FROM budgets WHERE trip_id = ? AND (owner_id IS NULL OR owner_id = ?) ORDER BY owner_id IS NOT NULL, id'
);
const insertBudgetStmt = db.prepare(
  'INSERT INTO budgets (trip_id, name, owner_id, target_amount) VALUES (?, ?, ?, ?)'
);
const selectBudgetByIdStmt = db.prepare('SELECT * FROM budgets WHERE id = ?');
const selectBudgetAuthStmt = db.prepare('SELECT trip_id, owner_id FROM budgets WHERE id = ?');
const updateBudgetStmt = db.prepare(
  'UPDATE budgets SET name = ?, owner_id = ?, target_amount = ? WHERE id = ?'
);
const deleteBudgetStmt = db.prepare('DELETE FROM budgets WHERE id = ?');
const countActiveBudgetItemsStmt = db.prepare(
  'SELECT COUNT(*) as cnt FROM budget_items WHERE budget_id = ? AND deleted_at IS NULL'
);
const selectBudgetItemIdsByBudgetStmt = db.prepare(
  'SELECT id FROM budget_items WHERE budget_id = ?'
);
const moveBudgetItemsStmt = db.prepare('UPDATE budget_items SET budget_id = ? WHERE budget_id = ?');
const deleteBudgetItemsByBudgetStmt = db.prepare('DELETE FROM budget_items WHERE budget_id = ?');
const countTripBudgetsExceptStmt = db.prepare(
  'SELECT COUNT(*) as cnt FROM budgets WHERE trip_id = ? AND id != ?'
);
const findMemberWithoutBudgetStmt = db.prepare(
  `SELECT tm.user_id
   FROM trip_members tm
   WHERE tm.trip_id = ?
     AND NOT EXISTS (
       SELECT 1
       FROM budgets b
       WHERE b.trip_id = ?
         AND b.id != ?
         AND (b.owner_id IS NULL OR b.owner_id = tm.user_id)
     )
   LIMIT 1`
);
const findOtherMemberWithoutBudgetStmt = db.prepare(
  `SELECT tm.user_id
   FROM trip_members tm
   WHERE tm.trip_id = ?
     AND tm.user_id != ?
     AND NOT EXISTS (
       SELECT 1
       FROM budgets b
       WHERE b.trip_id = ?
         AND b.id != ?
         AND (b.owner_id IS NULL OR b.owner_id = tm.user_id)
     )
   LIMIT 1`
);
const selectTransfersByTripStmt = db.prepare(
  'SELECT * FROM budget_transfers WHERE trip_id = ? AND deleted_at IS NULL ORDER BY date DESC, id DESC'
);
const insertTransferStmt = db.prepare(
  'INSERT INTO budget_transfers (trip_id, from_user_id, to_user_id, amount, date, note) VALUES (?, ?, ?, ?, ?, ?)'
);
const selectTransferByIdStmt = db.prepare('SELECT * FROM budget_transfers WHERE id = ?');
const selectTransferTripIdStmt = db.prepare('SELECT trip_id FROM budget_transfers WHERE id = ?');
const updateTransferStmt = db.prepare(
  'UPDATE budget_transfers SET from_user_id = ?, to_user_id = ?, amount = ?, date = ?, note = ? WHERE id = ?'
);
const softDeleteTransferStmt = db.prepare(
  'UPDATE budget_transfers SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL'
);

function requireBudgetAccessIfLinked(
  reply: FastifyReply,
  budgetId: number | null | undefined,
  userId: number | undefined
): boolean {
  if (budgetId == null) {
    return true;
  }

  const budget = selectBudgetOwnerByIdStmt.get(budgetId) as { owner_id: number | null } | undefined;

  if (!budget) {
    reply.code(400).send({ error: 'Budget nicht gefunden' });
    return false;
  }

  if (!isBudgetVisibleTo(budget, userId)) {
    reply.code(403).send({ error: 'Kein Zugriff auf dieses Budget' });
    return false;
  }

  return true;
}

function requireAccessibleTripBudget(
  reply: FastifyReply,
  budgetId: unknown,
  tripId: number,
  userId: number | undefined
): budgetId is number {
  if (typeof budgetId !== 'number' || !Number.isInteger(budgetId) || budgetId <= 0) {
    reply.code(400).send({ error: 'Gültiges Budget erforderlich' });
    return false;
  }

  const budget = selectBudgetAuthStmt.get(budgetId) as
    { trip_id: number; owner_id: number | null } | undefined;

  if (!budget || budget.trip_id !== Number(tripId)) {
    reply.code(400).send({ error: 'Budget nicht gefunden' });
    return false;
  }

  if (!isBudgetVisibleTo(budget, userId)) {
    reply.code(403).send({ error: 'Kein Zugriff auf dieses Budget' });
    return false;
  }

  return true;
}

function hasRemainingBudgetForAllMembers(tripId: number, excludedBudgetId: number): boolean {
  const remaining = countTripBudgetsExceptStmt.get(tripId, excludedBudgetId) as { cnt: number };

  if (remaining.cnt === 0) {
    return false;
  }

  return !findMemberWithoutBudgetStmt.get(tripId, tripId, excludedBudgetId);
}

function purgeBudgetAndItems(budgetId: number): number {
  const itemIds = (selectBudgetItemIdsByBudgetStmt.all(budgetId) as { id: number }[]).map(
    (row) => row.id
  );

  if (itemIds.length > 0) {
    for (const refTable of ['spots', 'ideas', 'excursion_legs']) {
      db.prepare(
        `UPDATE ${refTable}
         SET budget_expense_id = NULL
         WHERE budget_expense_id IN (SELECT id FROM budget_items WHERE budget_id = ?)`
      ).run(budgetId);
    }

    purgeAttachmentsForEntities('budget', itemIds);
    deleteBudgetItemsByBudgetStmt.run(budgetId);
  }

  return deleteBudgetStmt.run(budgetId).changes;
}

export const budgetRoutes: FastifyPluginAsync = async (app) => {
  // --- Ausgaben (Bezahlungen) ---

  app.get<{ Querystring: { trip_id?: string } }>('/budget', async (req, reply) => {
    if (!requireTripId(req.query, reply)) {
      return;
    }

    if (!requireTripParticipant(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    return selectBudgetItemsByTripStmt.all(req.query.trip_id, req.session.userId ?? null);
  });

  app.post<{ Body: ExpenseBody }>('/budget', async (req, reply) => {
    const { trip_id, title, category, amount, paid_by_user_id, date, note, budget_id } = req.body;

    if (!requireTripParticipant(reply, trip_id, req.session.userId)) {
      return;
    }

    if (typeof amount !== 'number' || isNaN(amount) || amount === 0) {
      return reply.code(400).send({ error: 'Betrag darf nicht 0 sein' });
    }

    if (!requireAccessibleTripBudget(reply, budget_id, trip_id, req.session.userId)) {
      return;
    }

    if (category?.trim()) {
      ensureTripCategory(trip_id, 'expense', category);
    }

    const result = insertBudgetItemStmt.run(
      trip_id,
      title,
      category ?? null,
      amount,
      paid_by_user_id ?? null,
      date ?? null,
      note ?? null,
      budget_id
    );
    recordActivity(
      trip_id,
      'budget',
      result.lastInsertRowid as number,
      'created',
      req.session.userId!
    );
    reply.code(201);
    return selectBudgetItemByIdStmt.get(result.lastInsertRowid);
  });

  app.put<{ Params: { id: string }; Body: ExpenseBody }>('/budget/:id', async (req, reply) => {
    const existingExpense = selectBudgetItemAuthStmt.get(req.params.id) as
      { trip_id: number; budget_id: number | null } | undefined;

    if (!existingExpense) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existingExpense.trip_id, req.session.userId)) {
      return;
    }

    if (!requireBudgetAccessIfLinked(reply, existingExpense.budget_id, req.session.userId)) {
      return;
    }

    const { title, category, amount, paid_by_user_id, date, note, budget_id } = req.body;

    if (typeof amount !== 'number' || isNaN(amount) || amount === 0) {
      return reply.code(400).send({ error: 'Betrag darf nicht 0 sein' });
    }

    if (
      !requireAccessibleTripBudget(reply, budget_id, existingExpense.trip_id, req.session.userId)
    ) {
      return;
    }

    if (category?.trim()) {
      ensureTripCategory(existingExpense.trip_id, 'expense', category);
    }

    const result = updateBudgetItemStmt.run(
      title,
      category ?? null,
      amount,
      paid_by_user_id ?? null,
      date ?? null,
      note ?? null,
      budget_id,
      req.params.id
    );

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    recordActivity(
      existingExpense.trip_id,
      'budget',
      Number(req.params.id),
      'updated',
      req.session.userId!
    );
    return selectBudgetItemByIdStmt.get(req.params.id);
  });

  // Weicher Löschvorgang (Papierkorb, routes/trash.ts): setzt nur deleted_at statt die Zeile
  // wirklich zu entfernen.
  app.delete<{ Params: { id: string } }>('/budget/:id', async (req, reply) => {
    const existingExpense = selectBudgetItemAuthStmt.get(req.params.id) as
      { trip_id: number; budget_id: number | null } | undefined;

    if (!existingExpense) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existingExpense.trip_id, req.session.userId)) {
      return;
    }

    if (!requireBudgetAccessIfLinked(reply, existingExpense.budget_id, req.session.userId)) {
      return;
    }

    const result = softDeleteBudgetItemStmt.run(new Date().toISOString(), req.params.id);

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    recordActivity(
      existingExpense.trip_id,
      'budget',
      Number(req.params.id),
      'deleted',
      req.session.userId!
    );
    return reply.code(204).send();
  });

  // --- Budgets (persönlich oder geteilt) ---

  app.get<{ Querystring: { trip_id?: string } }>('/budget/budgets', async (req, reply) => {
    if (!requireTripId(req.query, reply)) {
      return;
    }

    if (!requireTripParticipant(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    return selectBudgetsByTripStmt.all(req.query.trip_id, req.session.userId ?? null);
  });

  app.post<{ Body: BudgetBody }>('/budget/budgets', async (req, reply) => {
    const { trip_id, name, owner_id, target_amount } = req.body;

    if (!requireTripParticipant(reply, trip_id, req.session.userId)) {
      return;
    }

    if (!name?.trim()) {
      return reply.code(400).send({ error: 'Name erforderlich' });
    }

    if (target_amount != null && !(target_amount > 0)) {
      return reply.code(400).send({ error: 'Zielbetrag muss positiv sein oder leer bleiben' });
    }

    if (owner_id != null && !isTripParticipant(trip_id, owner_id)) {
      return reply.code(400).send({ error: 'Besitzer:in muss Mitglied dieses Urlaubs sein' });
    }

    const result = insertBudgetStmt.run(
      trip_id,
      name.trim(),
      owner_id ?? null,
      target_amount ?? null
    );

    if (owner_id == null) {
      db.prepare("UPDATE trips SET budget_mode = 'shared' WHERE id = ?").run(trip_id);
    }

    recordActivity(
      trip_id,
      'budget',
      result.lastInsertRowid as number,
      'created',
      req.session.userId!
    );
    reply.code(201);
    return selectBudgetByIdStmt.get(result.lastInsertRowid);
  });

  app.put<{ Params: { id: string }; Body: BudgetBody }>(
    '/budget/budgets/:id',
    async (req, reply) => {
      const existingBudget = selectBudgetAuthStmt.get(req.params.id) as
        { trip_id: number; owner_id: number | null } | undefined;

      if (!existingBudget) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, existingBudget.trip_id, req.session.userId)) {
        return;
      }

      if (!isBudgetVisibleTo(existingBudget, req.session.userId)) {
        return reply.code(403).send({ error: 'Kein Zugriff auf dieses Budget' });
      }

      const { name, owner_id, target_amount } = req.body;

      if (!name?.trim()) {
        return reply.code(400).send({ error: 'Name erforderlich' });
      }

      if (target_amount != null && !(target_amount > 0)) {
        return reply.code(400).send({ error: 'Zielbetrag muss positiv sein oder leer bleiben' });
      }

      if (owner_id != null && !isTripParticipant(existingBudget.trip_id, owner_id)) {
        return reply.code(400).send({ error: 'Besitzer:in muss Mitglied dieses Urlaubs sein' });
      }

      if (
        owner_id != null &&
        owner_id !== req.session.userId &&
        owner_id !== existingBudget.owner_id
      ) {
        return reply
          .code(403)
          .send({ error: 'Private Budgets können nur dir selbst zugeordnet werden' });
      }

      const budgetId = Number(req.params.id);

      if (
        owner_id != null &&
        findOtherMemberWithoutBudgetStmt.get(
          existingBudget.trip_id,
          owner_id,
          existingBudget.trip_id,
          budgetId
        )
      ) {
        return reply
          .code(400)
          .send({ error: 'Das letzte gemeinsame Budget kann nicht privat gemacht werden' });
      }

      const result = updateBudgetStmt.run(
        name.trim(),
        owner_id ?? null,
        target_amount ?? null,
        req.params.id
      );

      if (result.changes === 0) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      recordActivity(existingBudget.trip_id, 'budget', budgetId, 'updated', req.session.userId!);
      return selectBudgetByIdStmt.get(req.params.id);
    }
  );

  app.delete<{
    Params: { id: string };
    Querystring: { target_budget_id?: string; delete_expenses?: string };
  }>('/budget/budgets/:id', async (req, reply) => {
    const existingBudget = selectBudgetAuthStmt.get(req.params.id) as
      { trip_id: number; owner_id: number | null } | undefined;

    if (!existingBudget) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existingBudget.trip_id, req.session.userId)) {
      return;
    }

    if (!isBudgetVisibleTo(existingBudget, req.session.userId)) {
      return reply.code(403).send({ error: 'Kein Zugriff auf dieses Budget' });
    }

    const budgetId = Number(req.params.id);

    if (!hasRemainingBudgetForAllMembers(existingBudget.trip_id, budgetId)) {
      return reply
        .code(400)
        .send({ error: 'Das letzte gemeinsame Budget kann nicht gelöscht werden' });
    }

    const targetBudgetIdRaw = req.query.target_budget_id;
    const hasTargetBudget = targetBudgetIdRaw !== undefined && targetBudgetIdRaw !== '';
    const deleteExpenses = req.query.delete_expenses === 'true';

    if (hasTargetBudget && deleteExpenses) {
      return reply.code(400).send({ error: 'Ungültige Lösch-Optionen' });
    }

    let changes = 0;

    if (hasTargetBudget) {
      const targetBudgetId = Number(targetBudgetIdRaw);

      if (!Number.isInteger(targetBudgetId) || targetBudgetId <= 0 || targetBudgetId === budgetId) {
        return reply.code(400).send({ error: 'Ungültiges Ziel-Budget' });
      }

      const targetBudget = selectBudgetAuthStmt.get(targetBudgetId) as
        { trip_id: number; owner_id: number | null } | undefined;

      if (!targetBudget || targetBudget.trip_id !== existingBudget.trip_id) {
        return reply.code(400).send({ error: 'Ziel-Budget nicht gefunden' });
      }

      if (!isBudgetVisibleTo(targetBudget, req.session.userId)) {
        return reply.code(403).send({ error: 'Kein Zugriff auf das Ziel-Budget' });
      }

      const moveAndDeleteTx = db.transaction(() => {
        moveBudgetItemsStmt.run(targetBudgetId, budgetId);
        return deleteBudgetStmt.run(budgetId).changes;
      });
      changes = moveAndDeleteTx();
    } else {
      const { cnt: expenseCount } = countActiveBudgetItemsStmt.get(budgetId) as { cnt: number };

      if (!deleteExpenses && expenseCount > 0) {
        return reply.code(409).send({
          error: 'Budget enthält noch Ausgaben',
          expense_count: expenseCount,
        });
      }

      const deleteWithItemsTx = db.transaction(() => purgeBudgetAndItems(budgetId));
      changes = deleteWithItemsTx();
    }

    if (changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    recordActivity(existingBudget.trip_id, 'budget', budgetId, 'deleted', req.session.userId!);
    return reply.code(204).send();
  });

  // --- Überweisungen (Schulden begleichen) ---

  app.get<{ Querystring: { trip_id?: string } }>('/budget/transfers', async (req, reply) => {
    if (!requireTripId(req.query, reply)) {
      return;
    }

    if (!requireTripParticipant(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    return selectTransfersByTripStmt.all(req.query.trip_id);
  });

  app.post<{ Body: TransferBody }>('/budget/transfers', async (req, reply) => {
    const { trip_id, from_user_id, to_user_id, amount, date, note } = req.body;

    if (!requireTripParticipant(reply, trip_id, req.session.userId)) {
      return;
    }

    if (!(amount > 0)) {
      return reply.code(400).send({ error: 'Betrag muss größer als 0 sein' });
    }

    if (from_user_id === to_user_id) {
      return reply.code(400).send({ error: 'Von und An dürfen nicht identisch sein' });
    }

    if (!isTripParticipant(trip_id, from_user_id) || !isTripParticipant(trip_id, to_user_id)) {
      return reply.code(400).send({ error: 'Von/An müssen Mitglieder dieses Urlaubs sein' });
    }

    const sanitizedNote = note ? sanitizeHtml(note) : null;
    const result = insertTransferStmt.run(
      trip_id,
      from_user_id,
      to_user_id,
      amount,
      date ?? null,
      sanitizedNote
    );
    recordActivity(
      trip_id,
      'budget',
      result.lastInsertRowid as number,
      'created',
      req.session.userId!
    );
    reply.code(201);
    return selectTransferByIdStmt.get(result.lastInsertRowid);
  });

  app.put<{ Params: { id: string }; Body: TransferBody }>(
    '/budget/transfers/:id',
    async (req, reply) => {
      const existingTransfer = selectTransferTripIdStmt.get(req.params.id) as
        { trip_id: number } | undefined;

      if (!existingTransfer) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, existingTransfer.trip_id, req.session.userId)) {
        return;
      }

      const { from_user_id, to_user_id, amount, date, note } = req.body;

      if (!(amount > 0)) {
        return reply.code(400).send({ error: 'Betrag muss größer als 0 sein' });
      }

      if (from_user_id === to_user_id) {
        return reply.code(400).send({ error: 'Von und An dürfen nicht identisch sein' });
      }

      if (
        !isTripParticipant(existingTransfer.trip_id, from_user_id) ||
        !isTripParticipant(existingTransfer.trip_id, to_user_id)
      ) {
        return reply.code(400).send({ error: 'Von/An müssen Mitglieder dieses Urlaubs sein' });
      }

      const sanitizedNote = note ? sanitizeHtml(note) : null;
      const result = updateTransferStmt.run(
        from_user_id,
        to_user_id,
        amount,
        date ?? null,
        sanitizedNote,
        req.params.id
      );

      if (result.changes === 0) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      recordActivity(
        existingTransfer.trip_id,
        'budget',
        Number(req.params.id),
        'updated',
        req.session.userId!
      );
      return selectTransferByIdStmt.get(req.params.id);
    }
  );

  // Weicher Löschvorgang (Papierkorb, routes/trash.ts): setzt nur deleted_at statt die Zeile
  // wirklich zu entfernen.
  app.delete<{ Params: { id: string } }>('/budget/transfers/:id', async (req, reply) => {
    const existingTransfer = selectTransferTripIdStmt.get(req.params.id) as
      { trip_id: number } | undefined;

    if (!existingTransfer) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existingTransfer.trip_id, req.session.userId)) {
      return;
    }

    const result = softDeleteTransferStmt.run(new Date().toISOString(), req.params.id);

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    recordActivity(
      existingTransfer.trip_id,
      'budget',
      Number(req.params.id),
      'deleted',
      req.session.userId!
    );
    return reply.code(204).send();
  });
};
