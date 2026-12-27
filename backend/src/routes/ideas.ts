import type { FastifyPluginAsync } from 'fastify';
import { db, purgeAttachmentsForEntities, resolveExpenseBudgetId } from '../db/index.js';
import {
  isTripGuest,
  requireTripMember,
  requireTripParticipant,
  resolveBooleanFlag,
  resolveGuestVisibleFlag,
} from '../tripAccess.js';
import { recordActivity } from '../activity.js';
import { diffIdeaChangedFields } from '../activityFields.js';
import { sanitizeHtml } from '../utils/sanitizeHtml.js';
import { localizeImageUrl } from '../utils/remoteImage.js';
import { associateUploadWithTrip } from '../uploadRegistry.js';
import { isUserRestricted } from '../registrationConfig.js';
import { syncPublishedDiaryLinksForIdea } from '../utils/diaryLinks.js';

// role/transport_type/... (#176): eine Tour mit gesetzter role ist die ehemalige Reise-Etappe
// (Anreise/Abreise/Weiterreise) - dieselbe ideas-Zeile trägt jetzt sowohl die normale Tour- als auch
// die Transportmittel-Zusatzfelder, siehe Konzept-Kommentar in Issue #68.
type IdeaRole = 'arrival' | 'departure' | 'onward';

interface ExcursionLegInput {
  id?: number;
  position?: number;
  from_spot_id: number;
  to_spot_id: number;
  transport_type?: string | null;
  departure_time?: string | null;
  arrival_time?: string | null;
  checkin_info?: string | null;
  seat?: string | null;
  luggage?: string | null;
  ticket_link?: string | null;
  note?: string | null;
  amount?: number | null;
  paid_by_user_id?: number | null;
  budget_expense_id?: number | null;
  route_geometry?: string | null;
  distance_meters?: number | null;
  duration_seconds?: number | null;
  routing_profile?: string | null;
}

interface ExcursionLegRow {
  id: number;
  idea_id: number;
  position: number;
  from_spot_id: number;
  to_spot_id: number;
  transport_type: string | null;
  departure_time: string | null;
  arrival_time: string | null;
  checkin_info: string | null;
  seat: string | null;
  luggage: string | null;
  ticket_link: string | null;
  note: string | null;
  amount: number | null;
  paid_by_user_id: number | null;
  budget_expense_id: number | null;
  route_geometry: string | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  routing_profile: string | null;
}

interface IdeaBody {
  trip_id: number;
  title: string;
  image_url?: string;
  note?: string;
  note_format?: 'html' | 'legacy';
  date?: string;
  spot_ids?: number[];
  diary_ids?: number[];
  legs?: ExcursionLegInput[];
  role?: IdeaRole | null;
  transport_type?: string | null;
  departure_time?: string | null;
  arrival_time?: string | null;
  checkin_info?: string | null;
  amount?: number | null;
  paid_by_user_id?: number | null;
  luggage?: string | null;
  seat?: string | null;
  ticket_link?: string | null;
  done?: boolean | number;
  guest_visible?: boolean | number;
}

interface IdeaRow {
  id: number;
  budget_expense_id: number | null;
  [key: string]: unknown;
}

interface CommentBody {
  content: string;
}

interface PlanSpotBody {
  trip_id: number;
  spot_id: number;
  date: string;
}

// Welche Spots zu welcher Tour gehören, in welcher Reihenfolge (Batch 13, Reihenfolge/Mehrfach-
// besuche nachgerüstet; Batch 14: generischer station_key statt spot_id, für Unterkunft-/Reise-
// Etappen-Enden ohne eigenen Spot). station_key wich zwischenzeitlich einer echten spot_id-Fremd-
// schlüsselspalte (siehe Migrationskommentar in db/index.ts) – Reihenfolge (position) und
// Mehrfachbesuch (derselbe Spot z. B. als Start UND Ende eines Rundgangs) bleiben aber bewusst
// erhalten, da zwei UI-Modi (einfaches Tagging vs. "Erweiterte Touren-Bearbeitung", siehe
// ProfileView.vue) sich dasselbe Datenmodell teilen. spot_ids ist daher weiterhin ein geordnetes
// Array (Duplikate erlaubt), nicht nur eine Menge. Wird bei jedem Anlegen/Bearbeiten komplett neu
// geschrieben (einfacher als Diffing) – kleine Anzahl Zeilen pro Tour.
const deleteExcursionSpotsStmt = db.prepare('DELETE FROM excursion_spots WHERE idea_id = ?');
const insertExcursionSpotStmt = db.prepare(
  'INSERT INTO excursion_spots (idea_id, spot_id, position) VALUES (?, ?, ?)'
);
const deleteExcursionLegByIdStmt = db.prepare('DELETE FROM excursion_legs WHERE id = ?');
const selectLegsByIdeaStmt = db.prepare(
  'SELECT * FROM excursion_legs WHERE idea_id = ? ORDER BY position ASC'
);
const selectLegBudgetExpensesByIdeaStmt = db.prepare(
  'SELECT budget_expense_id FROM excursion_legs WHERE idea_id = ? AND budget_expense_id IS NOT NULL'
);
const insertExcursionLegStmt = db.prepare(
  `INSERT INTO excursion_legs (
    idea_id, position, from_spot_id, to_spot_id, transport_type,
    departure_time, arrival_time, checkin_info, seat, luggage,
    ticket_link, note, amount, paid_by_user_id, budget_expense_id,
    route_geometry, distance_meters, duration_seconds, routing_profile
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const updateExcursionLegStmt = db.prepare(
  `UPDATE excursion_legs SET
    position = ?, from_spot_id = ?, to_spot_id = ?, transport_type = ?,
    departure_time = ?, arrival_time = ?, checkin_info = ?, seat = ?, luggage = ?,
    ticket_link = ?, note = ?, amount = ?, paid_by_user_id = ?, budget_expense_id = ?,
    route_geometry = ?, distance_meters = ?, duration_seconds = ?, routing_profile = ?
   WHERE id = ?`
);
const updateBudgetItemForIdeaStmt = db.prepare(
  'UPDATE budget_items SET title = ?, category = ?, amount = ?, paid_by_user_id = ?, date = ?, budget_id = ? WHERE id = ?'
);
const insertBudgetItemForIdeaStmt = db.prepare(
  `INSERT INTO budget_items (trip_id, title, category, amount, paid_by_user_id, date, note, budget_id)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
);

const selectIdeasByTripStmt = db.prepare(
  'SELECT * FROM ideas WHERE trip_id = ? AND deleted_at IS NULL ORDER BY id DESC'
);
const selectGuestIdeasByTripStmt = db.prepare(
  'SELECT * FROM ideas WHERE trip_id = ? AND deleted_at IS NULL AND guest_visible = 1 ORDER BY id DESC'
);
const insertIdeaStmt = db.prepare(
  `INSERT INTO ideas (
    trip_id, title, image_url, note, note_format, date, created_by,
    role, transport_type, departure_time, arrival_time, checkin_info,
    amount, paid_by_user_id, luggage, seat, ticket_link, budget_expense_id, guest_visible
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const selectIdeaByIdStmt = db.prepare('SELECT * FROM ideas WHERE id = ?');
const selectIdeaAuthStmt = db.prepare(
  'SELECT trip_id, budget_expense_id, guest_visible FROM ideas WHERE id = ?'
);
const updateIdeaStmt = db.prepare(
  `UPDATE ideas SET title = ?, image_url = ?, note = ?, note_format = ?, date = ?,
    role = ?, transport_type = ?, departure_time = ?, arrival_time = ?, checkin_info = ?,
    amount = ?, paid_by_user_id = ?, luggage = ?, seat = ?, ticket_link = ?, budget_expense_id = ?,
    guest_visible = ?
   WHERE id = ?`
);
const deleteBudgetItemStmt = db.prepare('DELETE FROM budget_items WHERE id = ?');
const checkBudgetInLegsStmt = db.prepare(
  'SELECT 1 FROM excursion_legs WHERE budget_expense_id = ? LIMIT 1'
);
const softDeleteBudgetItemStmt = db.prepare(
  'UPDATE budget_items SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL'
);
const softDeleteIdeaStmt = db.prepare(
  'UPDATE ideas SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL'
);
const selectIdeaTripIdStmt = db.prepare(
  'SELECT id, trip_id, deleted_at, guest_visible FROM ideas WHERE id = ?'
);
const updateIdeaDoneStmt = db.prepare('UPDATE ideas SET done = ? WHERE id = ?');
const updateIdeaGuestVisibilityStmt = db.prepare('UPDATE ideas SET guest_visible = ? WHERE id = ?');
const selectSpotTitleByIdStmt = db.prepare(
  'SELECT title FROM spots WHERE id = ? AND deleted_at IS NULL'
);
const insertIdeaForSpotStmt = db.prepare(
  'INSERT INTO ideas (trip_id, title, date, created_by, guest_visible) VALUES (?, ?, ?, ?, ?)'
);
const selectIdeaLikesByTripStmt = db.prepare(
  `SELECT idea_likes.* FROM idea_likes
   JOIN ideas ON ideas.id = idea_likes.idea_id
   WHERE ideas.trip_id = ?`
);
const selectIdeaLikesByTripGuestStmt = db.prepare(
  `SELECT idea_likes.* FROM idea_likes
   JOIN ideas ON ideas.id = idea_likes.idea_id
   WHERE ideas.trip_id = ? AND ideas.deleted_at IS NULL AND ideas.guest_visible = 1`
);
const selectIdeaCommentsByTripStmt = db.prepare(
  `SELECT idea_comments.*, u.username AS author_username, u.avatar AS author_avatar,
     (SELECT COUNT(*) FROM idea_comment_likes WHERE comment_id = idea_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM idea_comment_likes WHERE comment_id = idea_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM idea_comments
   JOIN ideas ON ideas.id = idea_comments.idea_id
   LEFT JOIN users u ON idea_comments.author_id = u.id
   WHERE ideas.trip_id = ?
   ORDER BY idea_comments.created_at ASC, idea_comments.id ASC`
);
const selectIdeaCommentsByTripGuestStmt = db.prepare(
  `SELECT idea_comments.*, u.username AS author_username, u.avatar AS author_avatar,
     (SELECT COUNT(*) FROM idea_comment_likes WHERE comment_id = idea_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM idea_comment_likes WHERE comment_id = idea_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM idea_comments
   JOIN ideas ON ideas.id = idea_comments.idea_id
   LEFT JOIN users u ON idea_comments.author_id = u.id
   WHERE ideas.trip_id = ? AND ideas.deleted_at IS NULL AND ideas.guest_visible = 1
   ORDER BY idea_comments.created_at ASC, idea_comments.id ASC`
);
const selectIdeaLikeStmt = db.prepare(
  'SELECT id FROM idea_likes WHERE idea_id = ? AND user_id = ?'
);
const deleteIdeaLikeStmt = db.prepare('DELETE FROM idea_likes WHERE id = ?');
const insertIdeaLikeStmt = db.prepare(
  'INSERT INTO idea_likes (idea_id, user_id, created_at) VALUES (?, ?, ?)'
);
const insertIdeaCommentStmt = db.prepare(
  'INSERT INTO idea_comments (idea_id, author_id, content, created_at) VALUES (?, ?, ?, ?)'
);
const selectIdeaCommentByIdStmt = db.prepare(
  `SELECT idea_comments.*, u.username AS author_username, u.avatar AS author_avatar,
     (SELECT COUNT(*) FROM idea_comment_likes WHERE comment_id = idea_comments.id) AS like_count,
     CASE WHEN EXISTS (
       SELECT 1 FROM idea_comment_likes WHERE comment_id = idea_comments.id AND user_id = ?
     ) THEN 1 ELSE 0 END AS liked
   FROM idea_comments
   LEFT JOIN users u ON idea_comments.author_id = u.id
   WHERE idea_comments.id = ?`
);
const selectIdeaCommentAuthStmt = db.prepare(
  `SELECT idea_comments.id, idea_comments.author_id, ideas.trip_id,
          ideas.deleted_at, ideas.guest_visible
   FROM idea_comments
   JOIN ideas ON ideas.id = idea_comments.idea_id
   WHERE idea_comments.id = ?`
);
const deleteIdeaCommentStmt = db.prepare('DELETE FROM idea_comments WHERE id = ?');
const updateIdeaCommentStmt = db.prepare(
  'UPDATE idea_comments SET content = ?, updated_at = ? WHERE id = ?'
);
const selectIdeaCommentLikeStmt = db.prepare(
  'SELECT id FROM idea_comment_likes WHERE comment_id = ? AND user_id = ?'
);
const insertIdeaCommentLikeStmt = db.prepare(
  'INSERT INTO idea_comment_likes (comment_id, user_id, created_at) VALUES (?, ?, ?)'
);
const deleteIdeaCommentLikeStmt = db.prepare('DELETE FROM idea_comment_likes WHERE id = ?');
const countIdeaCommentLikesStmt = db.prepare(
  'SELECT COUNT(*) as count FROM idea_comment_likes WHERE comment_id = ?'
);
const selectSpotTitleByIdForLegsStmt = db.prepare('SELECT title FROM spots WHERE id = ?');

function syncExcursionSpots(ideaId: number, spotIds: number[]) {
  deleteExcursionSpotsStmt.run(ideaId);
  spotIds.forEach((spotId, index) => insertExcursionSpotStmt.run(ideaId, spotId, index));
}

function spotIdsFor(ideaIds: number[], guestOnly = false): Map<number, number[]> {
  const map = new Map<number, number[]>();

  if (!ideaIds.length) {
    return map;
  }

  const placeholders = ideaIds.map(() => '?').join(',');
  const query = guestOnly
    ? `SELECT es.idea_id, es.spot_id
       FROM excursion_spots es
       JOIN spots s ON s.id = es.spot_id
       WHERE es.idea_id IN (${placeholders}) AND s.deleted_at IS NULL AND s.guest_visible = 1
       ORDER BY es.idea_id, es.position`
    : `SELECT idea_id, spot_id FROM excursion_spots WHERE idea_id IN (${placeholders}) ORDER BY idea_id, position`;
  const rows = db.prepare(query).all(...ideaIds) as { idea_id: number; spot_id: number }[];

  for (const row of rows) {
    const list = map.get(row.idea_id) ?? [];
    list.push(row.spot_id);
    map.set(row.idea_id, list);
  }

  return map;
}

function legsFor(ideaIds: number[]): Map<number, ExcursionLegRow[]> {
  const map = new Map<number, ExcursionLegRow[]>();

  if (!ideaIds.length) {
    return map;
  }

  const placeholders = ideaIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT * FROM excursion_legs WHERE idea_id IN (${placeholders}) ORDER BY idea_id, position ASC`
    )
    .all(...ideaIds) as ExcursionLegRow[];

  for (const row of rows) {
    const list = map.get(row.idea_id) ?? [];
    list.push(row);
    map.set(row.idea_id, list);
  }

  return map;
}

function stripSensitiveLegFields(leg: ExcursionLegRow) {
  const {
    amount: _amount,
    paid_by_user_id: _paidByUserId,
    budget_expense_id: _budgetExpenseId,
    ...safeLeg
  } = leg;
  return safeLeg;
}

function serializeIdea(
  row: IdeaRow,
  spotIds: number[],
  legs: ExcursionLegRow[],
  guestOnly = false
) {
  if (guestOnly) {
    // Serverseitiges Stripping sensibler Felder (Kosten & Budget-Verknüpfung) für Gast-Sessions (#1027).
    const {
      amount: _amount,
      paid_by_user_id: _paidByUserId,
      budget_expense_id: _budgetExpenseId,
      ...safeRow
    } = row;
    return {
      ...safeRow,
      spot_ids: spotIds,
      legs: legs.map(stripSensitiveLegFields),
      date: (row.date as string | null | undefined) ?? null,
    };
  }

  return {
    ...row,
    spot_ids: spotIds,
    legs,
    date: (row.date as string | null | undefined) ?? null,
  };
}

interface SyncExcursionLegsOptions {
  ideaId: number;
  tripId: number;
  legs: ExcursionLegInput[] | undefined;
  tourTitle: string;
  tourDate?: string | null;
  isTravelRole: boolean;
}

function resolveExistingLegBudgetId(
  leg: ExcursionLegInput,
  existingLegs: ExcursionLegRow[],
  existingBudgetIds: Set<number>
): number | null {
  if (leg.budget_expense_id && existingBudgetIds.has(leg.budget_expense_id)) {
    return leg.budget_expense_id;
  }

  if (!leg.id) {
    return null;
  }

  const found = existingLegs.find((existingLeg) => existingLeg.id === leg.id);

  if (found?.budget_expense_id && existingBudgetIds.has(found.budget_expense_id)) {
    return found.budget_expense_id;
  }

  return null;
}

function buildLegBudgetTitle(leg: ExcursionLegInput, tourTitle: string): string {
  const fromTitle =
    (selectSpotTitleByIdForLegsStmt.get(leg.from_spot_id) as { title: string } | undefined)
      ?.title ?? '';
  const toTitle =
    (selectSpotTitleByIdForLegsStmt.get(leg.to_spot_id) as { title: string } | undefined)?.title ??
    '';

  if (fromTitle && toTitle) {
    return `${leg.transport_type || 'Transport'}: ${fromTitle} → ${toTitle}`;
  }

  return tourTitle;
}

function resolveLegBudgetExpenseId(options: {
  leg: ExcursionLegInput;
  existingLegs: ExcursionLegRow[];
  existingBudgetIds: Set<number>;
  tripId: number;
  tourTitle: string;
  tourDate?: string | null;
  isTravelRole: boolean;
}): number | null {
  const { leg, existingLegs, existingBudgetIds, tripId, tourTitle, tourDate, isTravelRole } =
    options;
  const hasAmount = leg.amount != null && leg.amount > 0 && leg.paid_by_user_id != null;

  if (!hasAmount) {
    return null;
  }

  const matchingExistingBudgetId = resolveExistingLegBudgetId(leg, existingLegs, existingBudgetIds);
  const { budgetExpenseId } = planIdeaBudgetExpense({
    tripId,
    existingBudgetExpenseId: matchingExistingBudgetId,
    title: buildLegBudgetTitle(leg, tourTitle),
    date: tourDate,
    amount: leg.amount,
    paidByUserId: leg.paid_by_user_id,
    isTravelRole,
  });

  return budgetExpenseId;
}

function findMatchingExistingLeg(
  leg: ExcursionLegInput,
  existingLegs: ExcursionLegRow[],
  preservedLegIds: Set<number>
): ExcursionLegRow | undefined {
  if (leg.id) {
    const byId = existingLegs.find((existingLeg) => existingLeg.id === leg.id);

    if (byId) {
      return byId;
    }
  }

  return existingLegs.find(
    (existingLeg) =>
      existingLeg.from_spot_id === leg.from_spot_id &&
      existingLeg.to_spot_id === leg.to_spot_id &&
      !preservedLegIds.has(existingLeg.id)
  );
}

function upsertExcursionLeg(options: {
  ideaId: number;
  index: number;
  leg: ExcursionLegInput;
  budgetExpenseId: number | null;
  matchingLeg?: ExcursionLegRow;
}): number {
  const { ideaId, index, leg, budgetExpenseId, matchingLeg } = options;
  const values = [
    index,
    leg.from_spot_id,
    leg.to_spot_id,
    leg.transport_type ?? null,
    leg.departure_time ?? null,
    leg.arrival_time ?? null,
    leg.checkin_info ?? null,
    leg.seat ?? null,
    leg.luggage ?? null,
    leg.ticket_link ?? null,
    leg.note ?? null,
    leg.amount ?? null,
    leg.paid_by_user_id ?? null,
    budgetExpenseId,
    leg.route_geometry ?? null,
    leg.distance_meters ?? null,
    leg.duration_seconds ?? null,
    leg.routing_profile ?? null,
  ];

  if (matchingLeg) {
    updateExcursionLegStmt.run(...values, matchingLeg.id);
    return matchingLeg.id;
  }

  const insertRes = insertExcursionLegStmt.run(ideaId, ...values);
  return insertRes.lastInsertRowid as number;
}

function cleanupRemovedLegsAndBudgets(
  existingLegs: ExcursionLegRow[],
  existingBudgetIds: Set<number>,
  preservedLegIds: Set<number>,
  preservedBudgetIds: Set<number>
): void {
  const removedLegs = existingLegs.filter((existingLeg) => !preservedLegIds.has(existingLeg.id));

  if (removedLegs.length > 0) {
    for (const removedLeg of removedLegs) {
      deleteExcursionLegByIdStmt.run(removedLeg.id);
    }

    purgeAttachmentsForEntities(
      'excursion_legs',
      removedLegs.map((removedLeg) => removedLeg.id)
    );
  }

  for (const oldBudgetId of existingBudgetIds) {
    if (!preservedBudgetIds.has(oldBudgetId)) {
      deleteBudgetItemStmt.run(oldBudgetId);
    }
  }
}

function syncExcursionLegs({
  ideaId,
  tripId,
  legs,
  tourTitle,
  tourDate,
  isTravelRole,
}: SyncExcursionLegsOptions) {
  const existingLegs = selectLegsByIdeaStmt.all(ideaId) as ExcursionLegRow[];
  const existingBudgetIds = new Set(
    existingLegs.map((leg) => leg.budget_expense_id).filter((id): id is number => id != null)
  );
  const preservedBudgetIds = new Set<number>();
  const preservedLegIds = new Set<number>();

  if (legs && legs.length > 0) {
    for (let index = 0; index < legs.length; index++) {
      const leg = legs[index];
      const budgetExpenseId = resolveLegBudgetExpenseId({
        leg,
        existingLegs,
        existingBudgetIds,
        tripId,
        tourTitle,
        tourDate,
        isTravelRole,
      });

      if (budgetExpenseId) {
        preservedBudgetIds.add(budgetExpenseId);
      }

      // Hinweis: Wenn ein altes Budget nicht erhalten wird, erfolgt das Löschen erst in
      // cleanupRemovedLegsAndBudgets, nachdem das Leg aktualisiert wurde (Foreign-Key-Schutz).
      const matchingLeg = findMatchingExistingLeg(leg, existingLegs, preservedLegIds);
      const savedLegId = upsertExcursionLeg({
        ideaId,
        index,
        leg,
        budgetExpenseId,
        matchingLeg,
      });
      preservedLegIds.add(savedLegId);
    }
  }

  cleanupRemovedLegsAndBudgets(
    existingLegs,
    existingBudgetIds,
    preservedLegIds,
    preservedBudgetIds
  );
}

/** Budget-Sync für Touren mit gesetztem role (ehemalige Reise-Etappen) - Gegenstück zu
 *  routes/travel.ts's planBudgetExpense() vor #176, gleiches Muster wie dort: legt die verknüpfte
 *  Ausgabe an/aktualisiert sie, löscht aber noch NICHT die alte Ausgabe (staleIdToDelete), damit der
 *  Aufrufer sie erst löscht, NACHDEM die ideas-Zeile nicht mehr per Foreign Key darauf verweist
 *  (sonst SQLITE_CONSTRAINT_FOREIGNKEY). Nur Touren mit amount+paid_by_user_id bekommen überhaupt
 *  eine Ausgabe - eine normale Tour ohne diese Felder bleibt unangetastet (budgetExpenseId bleibt
 *  null, kein Aufruf nötig, Aufrufer prüft das selbst). */
interface PlanIdeaBudgetExpenseOptions {
  tripId: number;
  existingBudgetExpenseId: number | null;
  title: string;
  date: string | null | undefined;
  amount: number | null | undefined;
  paidByUserId: number | null | undefined;
  isTravelRole: boolean;
}

function planIdeaBudgetExpense({
  tripId,
  existingBudgetExpenseId,
  title,
  date,
  amount,
  paidByUserId,
  isTravelRole,
}: PlanIdeaBudgetExpenseOptions) {
  const hasAmount = amount != null && amount > 0 && paidByUserId != null;

  if (!hasAmount) {
    return { budgetExpenseId: null as number | null, staleIdToDelete: existingBudgetExpenseId };
  }

  const category = isTravelRole ? 'An- & Abreise' : 'Mobilität vor Ort';
  const targetBudgetId = resolveExpenseBudgetId(tripId, existingBudgetExpenseId, paidByUserId);

  if (existingBudgetExpenseId) {
    updateBudgetItemForIdeaStmt.run(
      title,
      category,
      amount,
      paidByUserId,
      date ?? null,
      targetBudgetId,
      existingBudgetExpenseId
    );
    return { budgetExpenseId: existingBudgetExpenseId, staleIdToDelete: null };
  }

  const result = insertBudgetItemForIdeaStmt.run(
    tripId,
    title,
    category,
    amount,
    paidByUserId,
    date ?? null,
    'Automatisch aus Tour',
    targetBudgetId
  );
  return { budgetExpenseId: result.lastInsertRowid as number, staleIdToDelete: null };
}

export const ideasRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: { trip_id?: string } }>('/ideas', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    const guestOnly = isTripGuest(Number(req.query.trip_id), req.session.userId!);
    const rows = (
      guestOnly
        ? selectGuestIdeasByTripStmt.all(req.query.trip_id)
        : selectIdeasByTripStmt.all(req.query.trip_id)
    ) as IdeaRow[];
    const spotIds = spotIdsFor(
      rows.map((row) => row.id),
      guestOnly
    );
    const legs = legsFor(rows.map((row) => row.id));
    return rows.map((row) =>
      serializeIdea(row, spotIds.get(row.id) ?? [], legs.get(row.id) ?? [], guestOnly)
    );
  });

  function resolveIdeaDerivedFields(body: IdeaBody) {
    const hasLegs = Array.isArray(body.legs) && body.legs.length > 0;
    const effectiveDepTime = hasLegs
      ? body.legs!.find((leg) => !!leg.departure_time)?.departure_time || null
      : body.departure_time || null;
    const effectiveArrTime = hasLegs
      ? [...body.legs!].reverse().find((leg) => !!leg.arrival_time)?.arrival_time || null
      : body.arrival_time || null;
    const effectiveTransportType = hasLegs
      ? body.legs!.find((leg) => !!leg.transport_type)?.transport_type || null
      : body.transport_type || null;

    return { effectiveDepTime, effectiveArrTime, effectiveTransportType };
  }

  async function localizeAndAssociateIdeaImage(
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

  function sanitizeIdeaNote(
    note: string | undefined,
    noteFormat: IdeaBody['note_format']
  ): string | null {
    if (!note) {
      return null;
    }

    return noteFormat === 'html' ? sanitizeHtml(note) : note;
  }

  async function buildIdeaPersistenceFields(options: {
    body: IdeaBody;
    tripId: number;
    userId: number | undefined;
    normalizedDate: string | null;
    budgetExpenseId: number | null;
  }) {
    const { body, tripId, userId, normalizedDate, budgetExpenseId } = options;
    const isHtml = body.note_format === 'html';
    const { effectiveDepTime, effectiveArrTime, effectiveTransportType } =
      resolveIdeaDerivedFields(body);
    const localImageUrl = await localizeAndAssociateIdeaImage(body.image_url, tripId, userId);
    const processedNote = sanitizeIdeaNote(body.note, body.note_format);

    return {
      localImageUrl,
      processedNote,
      noteFormat: isHtml ? 'html' : 'legacy',
      normalizedDate,
      effectiveTransportType,
      effectiveDepTime,
      effectiveArrTime,
      budgetExpenseId,
    };
  }

  function syncIdeaRelations(options: {
    ideaId: number;
    tripId: number;
    body: IdeaBody;
    normalizedDate: string | null;
    userId: number;
  }): boolean {
    const { ideaId, tripId, body, normalizedDate, userId } = options;

    if (body.done !== undefined) {
      updateIdeaDoneStmt.run(body.done ? 1 : 0, ideaId);
    }

    syncExcursionSpots(ideaId, body.spot_ids ?? []);
    syncExcursionLegs({
      ideaId,
      tripId,
      legs: body.legs,
      tourTitle: body.title,
      tourDate: normalizedDate,
      isTravelRole: Boolean(body.role),
    });

    if (!Array.isArray(body.diary_ids)) {
      return false;
    }

    const changedDiaryIds = syncPublishedDiaryLinksForIdea(ideaId, tripId, body.diary_ids);

    for (const diaryEntryId of changedDiaryIds) {
      recordActivity(tripId, 'diary', diaryEntryId, 'updated', userId);
    }

    return changedDiaryIds.length > 0;
  }

  app.post<{ Body: IdeaBody }>('/ideas', async (req, reply) => {
    const body = req.body;
    const { trip_id, title, date, spot_ids, role, amount, paid_by_user_id } = body;

    if (!requireTripParticipant(reply, trip_id, req.session.userId)) {
      return;
    }

    const normalizedDate = date?.trim() || null;
    const { budgetExpenseId } = planIdeaBudgetExpense({
      tripId: trip_id,
      existingBudgetExpenseId: null,
      title,
      date: normalizedDate,
      amount,
      paidByUserId: paid_by_user_id,
      isTravelRole: Boolean(role),
    });
    const fields = await buildIdeaPersistenceFields({
      body,
      tripId: trip_id,
      userId: req.session.userId,
      normalizedDate,
      budgetExpenseId,
    });
    const guestVisible = resolveGuestVisibleFlag(trip_id, body.guest_visible);

    const result = insertIdeaStmt.run(
      trip_id,
      title,
      fields.localImageUrl ?? null,
      fields.processedNote,
      fields.noteFormat,
      fields.normalizedDate,
      req.session.userId,
      role ?? null,
      fields.effectiveTransportType,
      fields.effectiveDepTime,
      fields.effectiveArrTime,
      body.checkin_info ?? null,
      amount ?? null,
      paid_by_user_id ?? null,
      body.luggage ?? null,
      body.seat ?? null,
      body.ticket_link ?? null,
      fields.budgetExpenseId,
      guestVisible
    );
    const ideaId = result.lastInsertRowid as number;

    syncIdeaRelations({
      ideaId,
      tripId: trip_id,
      body,
      normalizedDate,
      userId: req.session.userId!,
    });
    recordActivity(trip_id, 'ideas', ideaId, 'created', req.session.userId!);
    reply.code(201);
    const row = selectIdeaByIdStmt.get(ideaId) as IdeaRow;
    const savedLegs = legsFor([ideaId]).get(ideaId) ?? [];
    return serializeIdea(row, spot_ids ?? [], savedLegs);
  });

  app.put<{ Params: { id: string }; Body: IdeaBody }>('/ideas/:id', async (req, reply) => {
    const existingIdea = selectIdeaAuthStmt.get(req.params.id) as
      { trip_id: number; budget_expense_id: number | null; guest_visible: number } | undefined;

    if (!existingIdea) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existingIdea.trip_id, req.session.userId)) {
      return;
    }

    const body = req.body;
    const { title, date, role, amount, paid_by_user_id } = body;
    const normalizedDate = date?.trim() || null;
    const { budgetExpenseId, staleIdToDelete } = planIdeaBudgetExpense({
      tripId: existingIdea.trip_id,
      existingBudgetExpenseId: existingIdea.budget_expense_id,
      title,
      date: normalizedDate,
      amount,
      paidByUserId: paid_by_user_id,
      isTravelRole: Boolean(role),
    });
    const fields = await buildIdeaPersistenceFields({
      body,
      tripId: existingIdea.trip_id,
      userId: req.session.userId,
      normalizedDate,
      budgetExpenseId,
    });
    const guestVisible = resolveBooleanFlag(body.guest_visible, existingIdea.guest_visible);

    const ideaId = Number(req.params.id);
    const existingFullRow = selectIdeaByIdStmt.get(ideaId) as IdeaRow;
    const existingSpotIds = spotIdsFor([ideaId]).get(ideaId) ?? [];
    const existingLegs = legsFor([ideaId]).get(ideaId) ?? [];

    const result = updateIdeaStmt.run(
      title,
      fields.localImageUrl ?? null,
      fields.processedNote,
      fields.noteFormat,
      fields.normalizedDate,
      role ?? null,
      fields.effectiveTransportType,
      fields.effectiveDepTime,
      fields.effectiveArrTime,
      body.checkin_info ?? null,
      amount ?? null,
      paid_by_user_id ?? null,
      body.luggage ?? null,
      body.seat ?? null,
      body.ticket_link ?? null,
      fields.budgetExpenseId,
      guestVisible,
      req.params.id
    );

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    // Erst jetzt löschen: die ideas-Zeile verweist nicht mehr auf die alte Ausgabe (gleiches Muster
    // wie zuvor in routes/travel.ts).
    // Falls die Ausgabe jedoch einer Teilstrecke (excursion_legs) gehört, darf sie hier nicht
    // gelöscht werden (Foreign-Key-Konflikt; die Teilstrecken-Bereinigung übernimmt syncExcursionLegs).
    if (staleIdToDelete && !checkBudgetInLegsStmt.get(staleIdToDelete)) {
      deleteBudgetItemStmt.run(staleIdToDelete);
    }

    const diaryChanged = syncIdeaRelations({
      ideaId,
      tripId: existingIdea.trip_id,
      body,
      normalizedDate,
      userId: req.session.userId!,
    });
    const row = selectIdeaByIdStmt.get(ideaId) as IdeaRow;
    const savedLegs = legsFor([ideaId]).get(ideaId) ?? [];
    const savedSpotIds = spotIdsFor([ideaId]).get(ideaId) ?? [];
    const changedFields = diffIdeaChangedFields(
      {
        row: existingFullRow,
        spotIds: existingSpotIds,
        legs: existingLegs as unknown as Record<string, unknown>[],
      },
      {
        row,
        spotIds: savedSpotIds,
        legs: savedLegs as unknown as Record<string, unknown>[],
        diaryChanged,
      }
    );
    recordActivity({
      tripId: existingIdea.trip_id,
      domain: 'ideas',
      entityId: ideaId,
      action: 'updated',
      actorUserId: req.session.userId!,
      changedFields,
    });
    return serializeIdea(row, savedSpotIds, savedLegs);
  });

  app.patch<{ Params: { id: string }; Body: { guest_visible: boolean | number } }>(
    '/ideas/:id/guest-visibility',
    async (req, reply) => {
      const idea = selectIdeaTripIdStmt.get(req.params.id) as
        { id: number; trip_id: number; deleted_at: string | null } | undefined;

      if (!idea || idea.deleted_at) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, idea.trip_id, req.session.userId)) {
        return;
      }

      const nextGuestVisible = req.body?.guest_visible ? 1 : 0;
      updateIdeaGuestVisibilityStmt.run(nextGuestVisible, idea.id);
      recordActivity({
        tripId: idea.trip_id,
        domain: 'ideas',
        entityId: idea.id,
        action: 'updated',
        actorUserId: req.session.userId!,
        changedFields: ['guest_visible'],
      });
      return { id: idea.id, guest_visible: nextGuestVisible === 1 };
    }
  );

  // Weicher Löschvorgang (Papierkorb, routes/trash.ts): setzt nur deleted_at statt die Zeilen
  // wirklich zu entfernen. Verknüpfte Budget-Ausgaben (ehemalige Reise-Etappe / Teilstrecken)
  // werden dabei mit "weggelöscht" – routes/trash.ts's restore() stellt sie wieder her.
  app.delete<{ Params: { id: string } }>('/ideas/:id', async (req, reply) => {
    const existingIdea = selectIdeaAuthStmt.get(req.params.id) as
      { trip_id: number; budget_expense_id: number | null } | undefined;

    if (!existingIdea) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripParticipant(reply, existingIdea.trip_id, req.session.userId)) {
      return;
    }

    const deleteWithBudgets = db.transaction((id: string) => {
      const now = new Date().toISOString();

      if (existingIdea.budget_expense_id) {
        softDeleteBudgetItemStmt.run(now, existingIdea.budget_expense_id);
      }

      const legBudgets = selectLegBudgetExpensesByIdeaStmt.all(id) as {
        budget_expense_id: number;
      }[];

      for (const legBudget of legBudgets) {
        softDeleteBudgetItemStmt.run(now, legBudget.budget_expense_id);
      }

      return softDeleteIdeaStmt.run(now, id);
    });
    const result = deleteWithBudgets(req.params.id);

    if (result.changes === 0) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    recordActivity(
      existingIdea.trip_id,
      'ideas',
      Number(req.params.id),
      'deleted',
      req.session.userId!
    );
    return reply.code(204).send();
  });

  // "Gemacht"-Status (#800): unabhängig vom gesetzten Datum jederzeit umschaltbar.
  app.post<{ Params: { id: string }; Body: { done: boolean } }>(
    '/ideas/:id/done',
    async (req, reply) => {
      const idea = selectIdeaTripIdStmt.get(req.params.id) as
        { id: number; trip_id: number } | undefined;

      if (!idea) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripParticipant(reply, idea.trip_id, req.session.userId)) {
        return;
      }

      const done = req.body.done ? 1 : 0;
      updateIdeaDoneStmt.run(done, req.params.id);
      recordActivity({
        tripId: idea.trip_id,
        domain: 'ideas',
        entityId: idea.id,
        action: 'updated',
        actorUserId: req.session.userId!,
        changedFields: ['done'],
      });
      return { done: done === 1 };
    }
  );

  app.post<{ Body: PlanSpotBody }>('/ideas/plan-spot', async (req, reply) => {
    const { trip_id, spot_id, date } = req.body;

    if (!requireTripParticipant(reply, trip_id, req.session.userId)) {
      return;
    }

    const candidates = db
      .prepare(
        `SELECT id FROM ideas
         WHERE trip_id = ? AND deleted_at IS NULL AND date = ?`
      )
      .all(trip_id, date) as { id: number }[];

    let existing: { id: number } | undefined;

    if (candidates.length) {
      const placeholders = candidates.map(() => '?').join(',');
      existing = db
        .prepare(
          `SELECT idea_id AS id FROM excursion_spots
           WHERE idea_id IN (${placeholders})
           GROUP BY idea_id
           HAVING COUNT(*) = 1 AND MAX(spot_id) = ?`
        )
        .get(...candidates.map((candidate) => candidate.id), spot_id) as { id: number } | undefined;
    }

    if (existing) {
      const row = selectIdeaByIdStmt.get(existing.id) as IdeaRow;
      return serializeIdea(row, [spot_id], []);
    }

    const spot = selectSpotTitleByIdStmt.get(spot_id) as { title: string } | undefined;

    if (!spot) {
      return reply.code(404).send({ error: 'Spot nicht gefunden' });
    }

    const guestVisible = resolveGuestVisibleFlag(trip_id, undefined);
    const result = insertIdeaForSpotStmt.run(
      trip_id,
      spot.title,
      date,
      req.session.userId,
      guestVisible
    );
    const ideaId = result.lastInsertRowid as number;
    syncExcursionSpots(ideaId, [spot_id]);
    recordActivity(trip_id, 'ideas', ideaId, 'created', req.session.userId!);
    reply.code(201);
    const row = selectIdeaByIdStmt.get(ideaId) as IdeaRow;
    return serializeIdea(row, [spot_id], []);
  });

  app.get<{ Querystring: { trip_id?: string } }>('/ideas/likes', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    if (isTripGuest(Number(req.query.trip_id), req.session.userId!)) {
      return selectIdeaLikesByTripGuestStmt.all(req.query.trip_id);
    }

    return selectIdeaLikesByTripStmt.all(req.query.trip_id);
  });

  app.get<{ Querystring: { trip_id?: string } }>('/ideas/comments', async (req, reply) => {
    if (!req.query.trip_id) {
      return reply.code(400).send({ error: 'trip_id erforderlich' });
    }

    if (!requireTripMember(reply, req.query.trip_id, req.session.userId)) {
      return;
    }

    if (isTripGuest(Number(req.query.trip_id), req.session.userId!)) {
      return selectIdeaCommentsByTripGuestStmt.all(req.session.userId ?? null, req.query.trip_id);
    }

    return selectIdeaCommentsByTripStmt.all(req.session.userId ?? null, req.query.trip_id);
  });

  app.post<{ Params: { id: string } }>('/ideas/:id/like', async (req, reply) => {
    const idea = selectIdeaTripIdStmt.get(req.params.id) as
      { id: number; trip_id: number; deleted_at: string | null; guest_visible: number } | undefined;

    if (!idea) {
      return reply.code(404).send({ error: 'Nicht gefunden' });
    }

    if (!requireTripMember(reply, idea.trip_id, req.session.userId)) {
      return;
    }

    if (
      isTripGuest(idea.trip_id, req.session.userId!) &&
      (!idea.guest_visible || idea.deleted_at)
    ) {
      return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
    }

    const existing = selectIdeaLikeStmt.get(req.params.id, req.session.userId) as
      { id: number } | undefined;

    if (existing) {
      deleteIdeaLikeStmt.run(existing.id);
      return { liked: false };
    }

    insertIdeaLikeStmt.run(req.params.id, req.session.userId, new Date().toISOString());
    // Nur beim Liken selbst, nicht beim Zurücknehmen (#97, Notification-Inbox) - ein Un-Like ist kein
    // neues, benachrichtigungswürdiges Ereignis.
    recordActivity(idea.trip_id, 'ideas', idea.id, 'liked', req.session.userId!);
    return { liked: true };
  });

  app.post<{ Params: { id: string }; Body: CommentBody }>(
    '/ideas/:id/comments',
    async (req, reply) => {
      const idea = selectIdeaTripIdStmt.get(req.params.id) as
        | { id: number; trip_id: number; deleted_at: string | null; guest_visible: number }
        | undefined;

      if (!idea) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }

      if (!requireTripMember(reply, idea.trip_id, req.session.userId)) {
        return;
      }

      if (
        isTripGuest(idea.trip_id, req.session.userId!) &&
        (!idea.guest_visible || idea.deleted_at)
      ) {
        return reply.code(403).send({ error: 'Kein Zugriff auf diesen Inhalt' });
      }

      const result = insertIdeaCommentStmt.run(
        req.params.id,
        req.session.userId,
        req.body.content,
        new Date().toISOString()
      );
      recordActivity(idea.trip_id, 'ideas', idea.id, 'commented', req.session.userId!);
      reply.code(201);
      return selectIdeaCommentByIdStmt.get(req.session.userId ?? null, result.lastInsertRowid);
    }
  );

  app.delete<{ Params: { id: string } }>('/ideas/comments/:id', async (req, reply) => {
    const comment = selectIdeaCommentAuthStmt.get(req.params.id) as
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

    deleteIdeaCommentStmt.run(req.params.id);
    return reply.code(204).send();
  });

  app.put<{ Params: { id: string }; Body: CommentBody }>(
    '/ideas/comments/:id',
    async (req, reply) => {
      const content = req.body?.content?.trim();

      if (!content) {
        return reply.code(400).send({ error: 'Inhalt darf nicht leer sein' });
      }

      const comment = selectIdeaCommentAuthStmt.get(req.params.id) as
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

      updateIdeaCommentStmt.run(content, new Date().toISOString(), req.params.id);
      return selectIdeaCommentByIdStmt.get(req.session.userId ?? null, req.params.id);
    }
  );

  app.post<{ Params: { id: string } }>('/ideas/comments/:id/like', async (req, reply) => {
    const comment = selectIdeaCommentAuthStmt.get(req.params.id) as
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

    const existing = selectIdeaCommentLikeStmt.get(req.params.id, req.session.userId) as
      { id: number } | undefined;

    let liked: boolean;

    if (existing) {
      deleteIdeaCommentLikeStmt.run(existing.id);
      liked = false;
    } else {
      insertIdeaCommentLikeStmt.run(req.params.id, req.session.userId, new Date().toISOString());
      recordActivity(comment.trip_id, 'ideas', comment.id, 'liked', req.session.userId!);
      liked = true;
    }

    const countRow = countIdeaCommentLikesStmt.get(req.params.id) as { count: number };
    return { liked, like_count: countRow.count };
  });
};
