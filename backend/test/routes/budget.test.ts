import { beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { buildTestApp } from '../helpers/buildTestApp.js';

describe('budget routes', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
    db = built.db;
  });

  async function register(username: string, email: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username, email, password: 'correct-horse' },
    });
    const setCookie = res.headers['set-cookie'];
    const cookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);
    return { cookie, userId: res.json().id as number };
  }

  async function createTrip(cookie: string, name: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie },
      payload: { name, start_date: '2026-01-01', end_date: '2026-01-10' },
    });
    return res.json().id as number;
  }

  async function invite(ownerCookie: string, tripId: number, userId: number) {
    const res = await app.inject({
      method: 'POST',
      url: `/api/trips/${tripId}/members`,
      headers: { cookie: ownerCookie },
      payload: { user_id: userId },
    });
    expect(res.statusCode).toBe(201);
  }

  async function getDefaultBudgetId(cookie: string, tripId: number) {
    const res = await app.inject({
      method: 'GET',
      url: `/api/budget/budgets?trip_id=${tripId}`,
      headers: { cookie },
    });
    return res.json()[0].id as number;
  }

  async function setupTripWithTwoMembers(prefix: string) {
    const owner = await register(`${prefix}owner`, `${prefix}owner@example.com`);
    const member = await register(`${prefix}member`, `${prefix}member@example.com`);
    const tripId = await createTrip(owner.cookie, `${prefix} Trip`);
    await invite(owner.cookie, tripId, member.userId);
    const defaultBudgetId = await getDefaultBudgetId(owner.cookie, tripId);
    return { owner, member, tripId, defaultBudgetId };
  }

  describe('expenses CRUD + validation', () => {
    it('lets a trip member create, update and soft-delete an expense; rejects non-members', async () => {
      const { owner, tripId, defaultBudgetId } = await setupTripWithTwoMembers('exp1');
      const outsider = await register('exp1outsider', 'exp1outsider@example.com');

      const create = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, title: 'Zug', amount: 42, budget_id: defaultBudgetId },
      });
      expect(create.statusCode).toBe(201);
      expect(create.json().budget_id).toBe(defaultBudgetId);
      const expenseId = create.json().id;

      const outsiderCreate = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: outsider.cookie },
        payload: { trip_id: tripId, title: 'Fremd', amount: 10, budget_id: defaultBudgetId },
      });
      expect(outsiderCreate.statusCode).toBe(403);

      const update = await app.inject({
        method: 'PUT',
        url: `/api/budget/${expenseId}`,
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          title: 'Zug 2. Klasse',
          amount: 45,
          budget_id: defaultBudgetId,
        },
      });
      expect(update.statusCode).toBe(200);
      expect(update.json().title).toBe('Zug 2. Klasse');

      const del = await app.inject({
        method: 'DELETE',
        url: `/api/budget/${expenseId}`,
        headers: { cookie: owner.cookie },
      });
      expect(del.statusCode).toBe(204);

      const list = await app.inject({
        method: 'GET',
        url: `/api/budget?trip_id=${tripId}`,
        headers: { cookie: owner.cookie },
      });
      expect(list.json().find((e: { id: number }) => e.id === expenseId)).toBeUndefined();
    });

    it('requires a valid budget_id belonging to the same trip', async () => {
      const { owner, tripId, defaultBudgetId } = await setupTripWithTwoMembers('exp_req');
      const otherTripId = await createTrip(owner.cookie, 'Anderer Trip');
      const otherBudgetId = await getDefaultBudgetId(owner.cookie, otherTripId);

      const missingBudget = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, title: 'Ohne Budget', amount: 15 },
      });
      expect(missingBudget.statusCode).toBe(400);

      const foreignBudget = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, title: 'Fremder Trip', amount: 15, budget_id: otherBudgetId },
      });
      expect(foreignBudget.statusCode).toBe(400);

      const valid = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, title: 'Korrekt', amount: 15, budget_id: defaultBudgetId },
      });
      expect(valid.statusCode).toBe(201);

      const updateMissing = await app.inject({
        method: 'PUT',
        url: `/api/budget/${valid.json().id}`,
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, title: 'Korrekt', amount: 20 },
      });
      expect(updateMissing.statusCode).toBe(400);
    });

    it('rejects an expense amount of 0', async () => {
      const { owner, tripId, defaultBudgetId } = await setupTripWithTwoMembers('exp2');
      const res = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, title: 'Ungueltig', amount: 0, budget_id: defaultBudgetId },
      });
      expect(res.statusCode).toBe(400);
    });

    it('allows negative amounts for refunds/credits and retrieves them correctly', async () => {
      const { owner, tripId, defaultBudgetId } = await setupTripWithTwoMembers('exp2income');
      const create = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          title: 'Kaution zurück',
          amount: -100,
          budget_id: defaultBudgetId,
        },
      });
      expect(create.statusCode).toBe(201);
      expect(create.json().amount).toBe(-100);

      const list = await app.inject({
        method: 'GET',
        url: `/api/budget?trip_id=${tripId}`,
        headers: { cookie: owner.cookie },
      });
      expect(list.statusCode).toBe(200);
      const found = list.json().find((e: { title: string }) => e.title === 'Kaution zurück');
      expect(found).toBeDefined();
      expect(found.amount).toBe(-100);
    });

    it('rejects a transfer between the same user, to a non-member, or with amount <= 0', async () => {
      const { owner, member, tripId } = await setupTripWithTwoMembers('exp3');
      const outsider = await register('exp3outsider', 'exp3outsider@example.com');

      const selfTransfer = await app.inject({
        method: 'POST',
        url: '/api/budget/transfers',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          from_user_id: owner.userId,
          to_user_id: owner.userId,
          amount: 10,
        },
      });
      expect(selfTransfer.statusCode).toBe(400);

      const nonMemberTransfer = await app.inject({
        method: 'POST',
        url: '/api/budget/transfers',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          from_user_id: owner.userId,
          to_user_id: outsider.userId,
          amount: 10,
        },
      });
      expect(nonMemberTransfer.statusCode).toBe(400);

      const zeroTransfer = await app.inject({
        method: 'POST',
        url: '/api/budget/transfers',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          from_user_id: owner.userId,
          to_user_id: member.userId,
          amount: 0,
        },
      });
      expect(zeroTransfer.statusCode).toBe(400);

      const valid = await app.inject({
        method: 'POST',
        url: '/api/budget/transfers',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          from_user_id: owner.userId,
          to_user_id: member.userId,
          amount: 10,
        },
      });
      expect(valid.statusCode).toBe(201);
    });
  });

  describe('target_amount', () => {
    it('persists a target_amount and round-trips it via GET', async () => {
      const { owner, tripId } = await setupTripWithTwoMembers('ta1');
      const create = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Einfaches Budget', target_amount: 500 },
      });
      expect(create.statusCode).toBe(201);
      expect(create.json().target_amount).toBe(500);

      const list = await app.inject({
        method: 'GET',
        url: `/api/budget/budgets?trip_id=${tripId}`,
        headers: { cookie: owner.cookie },
      });
      const found = list.json().find((b: { id: number }) => b.id === create.json().id);
      expect(found.target_amount).toBe(500);
    });

    it('rejects a target_amount of 0', async () => {
      const { owner, tripId } = await setupTripWithTwoMembers('ta2');
      const res = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Ungueltig', target_amount: 0 },
      });
      expect(res.statusCode).toBe(400);
    });

    it('defaults target_amount to null when not provided', async () => {
      const { owner, tripId } = await setupTripWithTwoMembers('ta3');
      const res = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Ohne Limit' },
      });
      expect(res.json().target_amount).toBeNull();
    });

    it('allows updating name, target_amount and switching from private to shared', async () => {
      const { owner, tripId } = await setupTripWithTwoMembers('ta4');
      const create = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Mein Topf', owner_id: owner.userId, target_amount: 100 },
      });
      const id = create.json().id;
      expect(create.json().owner_id).toBe(owner.userId);

      const update = await app.inject({
        method: 'PUT',
        url: `/api/budget/budgets/${id}`,
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Unser Topf', owner_id: null, target_amount: 250 },
      });
      expect(update.statusCode).toBe(200);
      expect(update.json().name).toBe('Unser Topf');
      expect(update.json().owner_id).toBeNull();
      expect(update.json().target_amount).toBe(250);
    });
  });

  describe('safe budget deletion without privacy leaks', () => {
    it('protects the last remaining budget and last shared budget needed by members', async () => {
      const { owner, member, tripId, defaultBudgetId } = await setupTripWithTwoMembers('delprot');

      // Nur 1 Budget im Urlaub -> Löschen blockiert
      const delOnly = await app.inject({
        method: 'DELETE',
        url: `/api/budget/budgets/${defaultBudgetId}`,
        headers: { cookie: owner.cookie },
      });
      expect(delOnly.statusCode).toBe(400);

      // Owner legt privates Budget an -> Member hat noch keins -> gemeinsames Budget weiter geschützt
      const ownerPriv = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Owner Privat', owner_id: owner.userId },
      });
      expect(ownerPriv.statusCode).toBe(201);

      const delSharedWhileMemberHasNone = await app.inject({
        method: 'DELETE',
        url: `/api/budget/budgets/${defaultBudgetId}`,
        headers: { cookie: owner.cookie },
      });
      expect(delSharedWhileMemberHasNone.statusCode).toBe(400);

      // Owner darf das gemeinsame Budget nicht auf ein anderes Mitglied privatisieren (403)
      const stealPrivateAttempt = await app.inject({
        method: 'PUT',
        url: `/api/budget/budgets/${defaultBudgetId}`,
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Fremd-Privat', owner_id: member.userId },
      });
      expect(stealPrivateAttempt.statusCode).toBe(403);

      // Sobald auch Member ein privates Budget hat, darf das gemeinsame gelöscht werden
      const memberPriv = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: member.cookie },
        payload: { trip_id: tripId, name: 'Member Privat', owner_id: member.userId },
      });
      expect(memberPriv.statusCode).toBe(201);

      const delSharedNowAllowed = await app.inject({
        method: 'DELETE',
        url: `/api/budget/budgets/${defaultBudgetId}`,
        headers: { cookie: owner.cookie },
      });
      expect(delSharedNowAllowed.statusCode).toBe(204);

      // Wird danach ein neues Mitglied eingeladen, entsteht wieder ein gemeinsames Standard-Budget
      const thirdMember = await register('delprot_third', 'delprot_third@example.com');
      await invite(owner.cookie, tripId, thirdMember.userId);
      const thirdBudgets = await app.inject({
        method: 'GET',
        url: `/api/budget/budgets?trip_id=${tripId}`,
        headers: { cookie: thirdMember.cookie },
      });
      expect(thirdBudgets.statusCode).toBe(200);
      expect(thirdBudgets.json()).toHaveLength(1);
      expect(thirdBudgets.json()[0]).toMatchObject({
        name: 'Gemeinsames Budget',
        owner_id: null,
      });
    });

    it('returns 409 on non-empty budget and supports moving expenses vs. deleting them without NULL leaks', async () => {
      const { owner, tripId, defaultBudgetId } = await setupTripWithTwoMembers('delmode');

      const secondBudget = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Privater Topf', owner_id: owner.userId },
      });
      const privateBudgetId = secondBudget.json().id as number;

      const thirdBudget = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Zweites Privatbudget', owner_id: owner.userId },
      });
      const thirdBudgetId = thirdBudget.json().id as number;

      // Aktive Ausgabe + Papierkorb-Ausgabe in privateBudgetId
      const expActive = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          title: 'Aktive Privatausgabe',
          amount: 33,
          budget_id: privateBudgetId,
        },
      });
      const expTrashed = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          title: 'Gelöschte Privatausgabe',
          amount: 12,
          budget_id: privateBudgetId,
        },
      });
      await app.inject({
        method: 'DELETE',
        url: `/api/budget/${expTrashed.json().id}`,
        headers: { cookie: owner.cookie },
      });

      // Ohne Option -> 409 Conflict mit expense_count: 1
      const conflictRes = await app.inject({
        method: 'DELETE',
        url: `/api/budget/budgets/${privateBudgetId}`,
        headers: { cookie: owner.cookie },
      });
      expect(conflictRes.statusCode).toBe(409);
      expect(conflictRes.json().expense_count).toBe(1);

      // Option A: Verschieben nach thirdBudgetId (aktiv + Papierkorb werden verschoben)
      const moveRes = await app.inject({
        method: 'DELETE',
        url: `/api/budget/budgets/${privateBudgetId}?target_budget_id=${thirdBudgetId}`,
        headers: { cookie: owner.cookie },
      });
      expect(moveRes.statusCode).toBe(204);

      const movedActive = db
        .prepare('SELECT budget_id FROM budget_items WHERE id = ?')
        .get(expActive.json().id) as { budget_id: number | null };
      const movedTrashed = db
        .prepare('SELECT budget_id FROM budget_items WHERE id = ?')
        .get(expTrashed.json().id) as { budget_id: number | null };
      expect(movedActive.budget_id).toBe(thirdBudgetId);
      expect(movedTrashed.budget_id).toBe(thirdBudgetId);

      // Option B: Mitlöschen (delete_expenses=true) inkl. Lösen eines verknüpften Spot-FKs
      const spotRes = await app.inject({
        method: 'POST',
        url: '/api/spots',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          title: 'Spot in Zweitbudget',
          category: 'Restaurant',
          amount: 25,
          paid_by_user_id: owner.userId,
        },
      });
      const spotExpenseId = spotRes.json().budget_expense_id as number;
      await app.inject({
        method: 'PUT',
        url: `/api/budget/${spotExpenseId}`,
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          title: 'Spot in Zweitbudget',
          amount: 25,
          budget_id: thirdBudgetId,
        },
      });

      const deleteAllRes = await app.inject({
        method: 'DELETE',
        url: `/api/budget/budgets/${thirdBudgetId}?delete_expenses=true`,
        headers: { cookie: owner.cookie },
      });
      expect(deleteAllRes.statusCode).toBe(204);

      expect(
        db.prepare('SELECT id FROM budget_items WHERE id = ?').get(expActive.json().id)
      ).toBeUndefined();
      expect(
        db.prepare('SELECT id FROM budget_items WHERE id = ?').get(spotExpenseId)
      ).toBeUndefined();
      const spotAfter = db
        .prepare('SELECT budget_expense_id FROM spots WHERE id = ?')
        .get(spotRes.json().id) as { budget_expense_id: number | null };
      expect(spotAfter.budget_expense_id).toBeNull();

      // Default-Budget bleibt intakt
      const remaining = db.prepare('SELECT id FROM budgets WHERE id = ?').get(defaultBudgetId);
      expect(remaining).toBeDefined();
    });

    it('purges private budget expenses when deleting a user so they never leak via SET NULL', async () => {
      const admin = await register('deluser_admin', 'deluser_admin@example.com');
      db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(admin.userId);
      const victim = await register('deluser_victim', 'deluser_victim@example.com');
      const tripId = await createTrip(admin.cookie, 'Account Delete Trip');
      await invite(admin.cookie, tripId, victim.userId);

      const privBudget = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: victim.cookie },
        payload: { trip_id: tripId, name: 'Geheimbudget', owner_id: victim.userId },
      });
      const privBudgetId = privBudget.json().id as number;

      const privExp = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: victim.cookie },
        payload: {
          trip_id: tripId,
          title: 'Sehr geheim',
          amount: 77,
          budget_id: privBudgetId,
        },
      });
      const privExpId = privExp.json().id as number;

      const delUserRes = await app.inject({
        method: 'DELETE',
        url: `/api/users/${victim.userId}`,
        headers: { cookie: admin.cookie },
      });
      expect(delUserRes.statusCode).toBe(204);

      // Darf nicht mit budget_id = NULL übrig bleiben und im geteilten Budget auftauchen
      expect(db.prepare('SELECT id FROM budget_items WHERE id = ?').get(privExpId)).toBeUndefined();
      const remainingExpenses = await app.inject({
        method: 'GET',
        url: `/api/budget?trip_id=${tripId}`,
        headers: { cookie: admin.cookie },
      });
      expect(remainingExpenses.json().some((e: { id: number }) => e.id === privExpId)).toBe(false);
    });
  });

  describe('private budget privacy', () => {
    it('hides a private budget and its expenses from every other member', async () => {
      const { owner, member, tripId } = await setupTripWithTwoMembers('priv1');

      const privateBudget = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Mein Taschengeld', owner_id: owner.userId },
      });
      const privateBudgetId = privateBudget.json().id;

      const expense = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          title: 'Geheimes Geschenk',
          amount: 20,
          budget_id: privateBudgetId,
        },
      });
      expect(expense.statusCode).toBe(201);
      const expenseId = expense.json().id;

      const ownerBudgets = await app.inject({
        method: 'GET',
        url: `/api/budget/budgets?trip_id=${tripId}`,
        headers: { cookie: owner.cookie },
      });
      expect(ownerBudgets.json().some((b: { id: number }) => b.id === privateBudgetId)).toBe(true);

      const ownerExpenses = await app.inject({
        method: 'GET',
        url: `/api/budget?trip_id=${tripId}`,
        headers: { cookie: owner.cookie },
      });
      expect(ownerExpenses.json().some((e: { id: number }) => e.id === expenseId)).toBe(true);

      const memberBudgets = await app.inject({
        method: 'GET',
        url: `/api/budget/budgets?trip_id=${tripId}`,
        headers: { cookie: member.cookie },
      });
      expect(memberBudgets.json().some((b: { id: number }) => b.id === privateBudgetId)).toBe(
        false
      );

      const memberExpenses = await app.inject({
        method: 'GET',
        url: `/api/budget?trip_id=${tripId}`,
        headers: { cookie: member.cookie },
      });
      expect(memberExpenses.json().some((e: { id: number }) => e.id === expenseId)).toBe(false);
    });

    it('rejects write access to a private budget/expense from a non-owner member', async () => {
      const { owner, member, tripId } = await setupTripWithTwoMembers('priv2');

      const privateBudget = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Privat', owner_id: owner.userId },
      });
      const privateBudgetId = privateBudget.json().id;

      const expense = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          title: 'Privatausgabe',
          amount: 15,
          budget_id: privateBudgetId,
        },
      });
      const expenseId = expense.json().id;

      const renameAttempt = await app.inject({
        method: 'PUT',
        url: `/api/budget/budgets/${privateBudgetId}`,
        headers: { cookie: member.cookie },
        payload: { trip_id: tripId, name: 'Umbenannt' },
      });
      expect(renameAttempt.statusCode).toBe(403);

      const deleteAttempt = await app.inject({
        method: 'DELETE',
        url: `/api/budget/budgets/${privateBudgetId}`,
        headers: { cookie: member.cookie },
      });
      expect(deleteAttempt.statusCode).toBe(403);

      const expenseEditAttempt = await app.inject({
        method: 'PUT',
        url: `/api/budget/${expenseId}`,
        headers: { cookie: member.cookie },
        payload: {
          trip_id: tripId,
          title: 'Umgeschrieben',
          amount: 15,
          budget_id: privateBudgetId,
        },
      });
      expect(expenseEditAttempt.statusCode).toBe(403);

      const expenseDeleteAttempt = await app.inject({
        method: 'DELETE',
        url: `/api/budget/${expenseId}`,
        headers: { cookie: member.cookie },
      });
      expect(expenseDeleteAttempt.statusCode).toBe(403);

      const newExpenseIntoPrivateBudget = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: member.cookie },
        payload: { trip_id: tripId, title: 'Einschleusen', amount: 5, budget_id: privateBudgetId },
      });
      expect(newExpenseIntoPrivateBudget.statusCode).toBe(403);
    });

    it('keeps a shared budget and its expenses visible to every member', async () => {
      const { owner, member, tripId } = await setupTripWithTwoMembers('priv3');

      const sharedBudget = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Gemeinsame Kasse' },
      });
      const sharedBudgetId = sharedBudget.json().id;

      const sharedExpense = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          title: 'Gemeinsame Ausgabe',
          amount: 12,
          budget_id: sharedBudgetId,
        },
      });
      const sharedExpenseId = sharedExpense.json().id;

      for (const cookie of [owner.cookie, member.cookie]) {
        const budgets = await app.inject({
          method: 'GET',
          url: `/api/budget/budgets?trip_id=${tripId}`,
          headers: { cookie },
        });
        expect(budgets.json().some((b: { id: number }) => b.id === sharedBudgetId)).toBe(true);

        const expenses = await app.inject({
          method: 'GET',
          url: `/api/budget?trip_id=${tripId}`,
          headers: { cookie },
        });
        expect(expenses.json().some((e: { id: number }) => e.id === sharedExpenseId)).toBe(true);
      }
    });

    it('hides a soft-deleted private expense from the trash view of other members, but not the owner', async () => {
      const { owner, member, tripId } = await setupTripWithTwoMembers('priv4');

      const privateBudget = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Privat Trash', owner_id: owner.userId },
      });
      const privateBudgetId = privateBudget.json().id;

      const expense = await app.inject({
        method: 'POST',
        url: '/api/budget',
        headers: { cookie: owner.cookie },
        payload: {
          trip_id: tripId,
          title: 'Zu löschende Privatausgabe',
          amount: 8,
          budget_id: privateBudgetId,
        },
      });
      const expenseId = expense.json().id;

      await app.inject({
        method: 'DELETE',
        url: `/api/budget/${expenseId}`,
        headers: { cookie: owner.cookie },
      });

      const memberTrash = await app.inject({
        method: 'GET',
        url: `/api/trash?trip_id=${tripId}`,
        headers: { cookie: member.cookie },
      });
      expect(
        memberTrash
          .json()
          .some((e: { type: string; id: number }) => e.type === 'budget_item' && e.id === expenseId)
      ).toBe(false);

      const ownerTrash = await app.inject({
        method: 'GET',
        url: `/api/trash?trip_id=${tripId}`,
        headers: { cookie: owner.cookie },
      });
      expect(
        ownerTrash
          .json()
          .some((e: { type: string; id: number }) => e.type === 'budget_item' && e.id === expenseId)
      ).toBe(true);
    });
  });

  describe('trip budget_mode for quickstart separate preset (#931)', () => {
    it('assigns a personal budget to later-invited members when budget_mode is separate and resets to shared when a shared budget is added', async () => {
      const { owner, member, tripId, defaultBudgetId } = await setupTripWithTwoMembers('sepmode');

      const invalidMode = await app.inject({
        method: 'PUT',
        url: `/api/trips/${tripId}/budget-mode`,
        headers: { cookie: owner.cookie },
        payload: { budget_mode: 'invalid' },
      });
      expect(invalidMode.statusCode).toBe(400);

      const outsider = await register('sepmode_outsider', 'sepmode_outsider@example.com');
      const forbiddenMode = await app.inject({
        method: 'PUT',
        url: `/api/trips/${tripId}/budget-mode`,
        headers: { cookie: outsider.cookie },
        payload: { budget_mode: 'separate' },
      });
      expect(forbiddenMode.statusCode).toBe(403);

      // Private Budgets für beide bestehenden Mitglieder anlegen und leeres Default-Budget entfernen
      await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Mein Budget', owner_id: owner.userId },
      });
      await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Mein Budget', owner_id: member.userId },
      });

      const delDefault = await app.inject({
        method: 'DELETE',
        url: `/api/budget/budgets/${defaultBudgetId}`,
        headers: { cookie: owner.cookie },
      });
      expect(delDefault.statusCode).toBe(204);

      const setSeparate = await app.inject({
        method: 'PUT',
        url: `/api/trips/${tripId}/budget-mode`,
        headers: { cookie: owner.cookie },
        payload: { budget_mode: 'separate' },
      });
      expect(setSeparate.statusCode).toBe(200);
      expect(setSeparate.json()).toEqual({ budget_mode: 'separate' });

      // Später eingeladenes Mitglied erhält automatisch ein privates Budget statt Gemeinsames Budget
      const lateMember = await register('sepmode_late', 'sepmode_late@example.com');
      await invite(owner.cookie, tripId, lateMember.userId);

      const lateBudgets = await app.inject({
        method: 'GET',
        url: `/api/budget/budgets?trip_id=${tripId}`,
        headers: { cookie: lateMember.cookie },
      });
      expect(lateBudgets.statusCode).toBe(200);
      expect(lateBudgets.json()).toHaveLength(1);
      expect(lateBudgets.json()[0]).toMatchObject({
        name: 'Mein Budget',
        owner_id: lateMember.userId,
      });

      // Wird später doch ein geteiltes Budget angelegt, springt budget_mode zurück auf shared
      const newShared = await app.inject({
        method: 'POST',
        url: '/api/budget/budgets',
        headers: { cookie: owner.cookie },
        payload: { trip_id: tripId, name: 'Gemeinsame Kasse' },
      });
      expect(newShared.statusCode).toBe(201);

      const tripRow = db.prepare('SELECT budget_mode FROM trips WHERE id = ?').get(tripId) as {
        budget_mode: string;
      };
      expect(tripRow.budget_mode).toBe('shared');
    });
  });
});
