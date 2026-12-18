import type {
  Segment,
  TaskBoardQuery,
  TaskColumn,
  TaskColumnQuery,
  TaskCountsQuery,
  TaskDoneQuery,
} from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { validationError } from '../../lib/errors.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { addDays, localDate, zonedTimeToUtc } from '../../lib/time.js';
import { searchTerm } from '../clients/clientData.js';
import { searchSql } from '../deals/board.service.js';
import { getCompanyTimezone } from '../settings/settings.service.js';
import type { TaskRow } from './core.js';
import { viewTasks } from './tasks.service.js';

/** Vazifalar doskasi (3.6), sanoqlar (3.6.6, 3.19.3). */

const PAGE = 20;

/** «Ertangi kun boshi» kompaniya vaqt zonasida (3.6.2). */
export async function dayBounds(now = new Date()): Promise<{ now: Date; tomorrowStart: Date }> {
  const tz = await getCompanyTimezone();
  return { now, tomorrowStart: zonedTimeToUtc(addDays(localDate(now, tz), 1), '00:00', tz) };
}

const readsAll = (a: Actor) => a.permissions.has('tasks.readAll');

interface Filters {
  ownerId?: string | undefined;
  q?: string | undefined;
  only?: 'AUTO' | 'RECONTACT' | undefined;
}

/** Umumiy shartlar: segment, o'chirilmagan mijoz, egasi (3.5), `q` va `only` (3.6.3). */
/**
 * «Qayta aloqa» (3.6.4): `isRecontact` yoki murojaati `FOLLOW_UP` rolli bosqichda. Korrelyatsiyasiz
 * `IN (…)` — Postgres bir marta hash quradi (qator boshiga `EXISTS` 50 000 ochiq vazifada sekin).
 */
function recontactSql(segment: Segment): Prisma.Sql {
  return Prisma.sql`(t."isRecontact" OR t."dealId" IN (SELECT d.id FROM "Deal" d
    JOIN "PipelineStage" ps ON ps.id = d."stageId"
    WHERE d.segment = ${segment}::"Segment" AND ps.role = 'FOLLOW_UP'))`;
}

function scope(actor: Actor, f: Filters): Prisma.Sql[] {
  const where: Prisma.Sql[] = [
    Prisma.sql`t.segment = ${actor.segment}::"Segment"`,
    Prisma.sql`cl."deletedAt" IS NULL`,
  ];
  if (!readsAll(actor)) where.push(Prisma.sql`t."ownerId" = ${actor.userId}::uuid`);
  else if (f.ownerId) where.push(Prisma.sql`t."ownerId" = ${f.ownerId}::uuid`);
  if (f.q && f.q.trim().length >= 2) {
    const raw = f.q.trim();
    const parts: Prisma.Sql[] = [];
    const s = searchTerm(raw);
    if (s) parts.push(searchSql(s, 'cl'));
    if (/^\d{1,9}$/.test(raw)) parts.push(Prisma.sql`cl.number = ${Number(raw)}`);
    const like = `%${raw.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    parts.push(Prisma.sql`t.text ILIKE ${like}`);
    where.push(Prisma.sql`(${Prisma.join(parts, ' OR ')})`);
  }
  if (f.only === 'AUTO') where.push(Prisma.sql`t.origin = 'AUTO'`);
  if (f.only === 'RECONTACT') {
    where.push(recontactSql(actor.segment));
  }
  return where;
}

function columnCond(col: TaskColumn, now: Date, tomorrow: Date): Prisma.Sql {
  if (col === 'overdue') return Prisma.sql`t."dueAt" < ${now}`;
  if (col === 'today') return Prisma.sql`t."dueAt" >= ${now} AND t."dueAt" < ${tomorrow}`;
  return Prisma.sql`t."dueAt" >= ${tomorrow}`;
}

function encodeCursor(at: Date, id: string): string {
  return Buffer.from(JSON.stringify([at.toISOString(), id])).toString('base64url');
}

function decodeCursor(s: string): { at: Date; id: string } {
  try {
    const [at, id] = JSON.parse(Buffer.from(s, 'base64url').toString()) as [string, string];
    const d = new Date(at);
    if (Number.isNaN(d.getTime()) || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('bad');
    return { at: d, id };
  } catch {
    throw validationError({ cursor: ['INVALID'] });
  }
}

/** ID'lar tartibida qatorlarni o'qish. */
async function loadOrdered(ids: string[]): Promise<TaskRow[]> {
  if (!ids.length) return [];
  const rows = await prisma.task.findMany({ where: { id: { in: ids } } });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is TaskRow => !!r);
}

async function columnPage(
  actor: Actor,
  base: Prisma.Sql[],
  col: TaskColumn,
  now: Date,
  tomorrow: Date,
  cursor?: string,
) {
  const where = [...base, Prisma.sql`t.status = 'OPEN'`, columnCond(col, now, tomorrow)];
  if (cursor) {
    const c = decodeCursor(cursor);
    where.push(Prisma.sql`(t."dueAt", t.id) > (${c.at}, ${c.id}::uuid)`);
  }
  const keys = await prisma.$queryRaw<Array<{ id: string; dueAt: Date }>>`
    SELECT t.id, t."dueAt" FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
    WHERE ${Prisma.join(where, ' AND ')} ORDER BY t."dueAt", t.id LIMIT ${PAGE + 1}`;
  const page = keys.slice(0, PAGE);
  const last = page.at(-1);
  return {
    items: await viewTasks(actor, await loadOrdered(page.map((k) => k.id))),
    nextCursor: keys.length > PAGE && last ? encodeCursor(last.dueAt, last.id) : null,
  };
}

/** `GET /api/v1/tasks/board` (3.6.1). */
export async function getBoard(actor: Actor, q: TaskBoardQuery, at = new Date()) {
  const { now, tomorrowStart } = await dayBounds(at);
  const base = scope(actor, q);
  const [[counts], overdue, today, upcoming] = await Promise.all([
    prisma.$queryRaw<Array<{ overdue: number; today: number; upcoming: number }>>`
      SELECT (count(*) FILTER (WHERE t."dueAt" < ${now}))::int AS overdue,
        (count(*) FILTER (WHERE t."dueAt" >= ${now} AND t."dueAt" < ${tomorrowStart}))::int AS today,
        (count(*) FILTER (WHERE t."dueAt" >= ${tomorrowStart}))::int AS upcoming
      FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
      WHERE ${Prisma.join(base, ' AND ')} AND t.status = 'OPEN'`,
    columnPage(actor, base, 'overdue', now, tomorrowStart),
    columnPage(actor, base, 'today', now, tomorrowStart),
    columnPage(actor, base, 'upcoming', now, tomorrowStart),
  ]);
  return {
    columns: {
      overdue: { count: counts!.overdue, ...overdue },
      today: { count: counts!.today, ...today },
      upcoming: { count: counts!.upcoming, ...upcoming },
    },
    now: now.toISOString(),
    tomorrowStartsAt: tomorrowStart.toISOString(),
  };
}

/** `GET /api/v1/tasks/board/:column` (3.6.4). */
export async function getBoardColumn(
  actor: Actor,
  column: TaskColumn,
  q: TaskColumnQuery,
  at = new Date(),
) {
  const { now, tomorrowStart } = await dayBounds(at);
  return columnPage(actor, scope(actor, q), column, now, tomorrowStart, q.cursor);
}

/** `GET /api/v1/tasks/done` (3.6.5): faqat `DONE`, yangisi tepada. */
export async function getDone(actor: Actor, q: TaskDoneQuery) {
  const where = [
    ...scope(actor, q),
    Prisma.sql`t.status = 'DONE'`,
    Prisma.sql`t."completedAt" IS NOT NULL`,
  ];
  if (q.cursor) {
    const c = decodeCursor(q.cursor);
    where.push(Prisma.sql`(t."completedAt", t.id) < (${c.at}, ${c.id}::uuid)`);
  }
  const keys = await prisma.$queryRaw<Array<{ id: string; completedAt: Date }>>`
    SELECT t.id, t."completedAt" FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
    WHERE ${Prisma.join(where, ' AND ')}
    ORDER BY t."completedAt" DESC, t.id DESC LIMIT ${q.limit + 1}`;
  const page = keys.slice(0, q.limit);
  const last = page.at(-1);
  return {
    items: await viewTasks(actor, await loadOrdered(page.map((k) => k.id))),
    nextCursor: keys.length > q.limit && last ? encodeCursor(last.completedAt, last.id) : null,
  };
}

/** `GET /api/v1/tasks/counts` (3.6.6): bitta so'rov. */
export async function getCounts(actor: Actor, q: TaskCountsQuery, at = new Date()) {
  const { now, tomorrowStart } = await dayBounds(at);
  const base = scope(actor, q);
  const recontact = recontactSql(actor.segment);
  const [r] = await prisma.$queryRaw<
    Array<{
      overdue: number;
      today: number;
      upcoming: number;
      auto: number;
      recontact: number;
      done: number;
    }>
  >`
    SELECT
      (count(*) FILTER (WHERE t.status = 'OPEN' AND t."dueAt" < ${now}))::int AS overdue,
      (count(*) FILTER (WHERE t.status = 'OPEN' AND t."dueAt" >= ${now}
        AND t."dueAt" < ${tomorrowStart}))::int AS today,
      (count(*) FILTER (WHERE t.status = 'OPEN' AND t."dueAt" >= ${tomorrowStart}))::int AS upcoming,
      (count(*) FILTER (WHERE t.status = 'OPEN' AND t.origin = 'AUTO'))::int AS auto,
      (count(*) FILTER (WHERE t.status = 'OPEN' AND ${recontact}))::int AS recontact,
      (count(*) FILTER (WHERE t.status = 'DONE' AND t."completedAt" IS NOT NULL))::int AS done
    FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
    WHERE ${Prisma.join(base, ' AND ')} AND t.status IN ('OPEN', 'DONE')`;
  return r!;
}

/** `getTaskCounts(actor, segment)` (3.19.3, 7-modul ish stoli). */
export async function getTaskCounts(actor: Actor, segment: Segment, at = new Date()) {
  const { now, tomorrowStart } = await dayBounds(at);
  const base = scope({ ...actor, segment }, {});
  const [r] = await prisma.$queryRaw<Array<{ overdue: number; today: number; upcoming: number }>>`
    SELECT (count(*) FILTER (WHERE t."dueAt" < ${now}))::int AS overdue,
      (count(*) FILTER (WHERE t."dueAt" >= ${now} AND t."dueAt" < ${tomorrowStart}))::int AS today,
      (count(*) FILTER (WHERE t."dueAt" >= ${tomorrowStart}))::int AS upcoming
    FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
    WHERE ${Prisma.join(base, ' AND ')} AND t.status = 'OPEN'`;
  return r!;
}

/** Badge `tasksOverdue` (3.19.1): `OPEN`, `dueAt < now`, joriy segment. */
export async function getOverdueCount(actor: Actor): Promise<number> {
  const base = scope(actor, {});
  const [r] = await prisma.$queryRaw<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
    WHERE ${Prisma.join(base, ' AND ')} AND t.status = 'OPEN' AND t."dueAt" < now()`;
  return r!.n;
}

/** `getOverdueCountsByOwner(segment, userIds?)` (3.19.3): bitta `GROUP BY`. */
export async function getOverdueCountsByOwner(
  segment: Segment,
  userIds?: string[],
): Promise<Record<string, number>> {
  const owners = userIds ? Prisma.sql`AND t."ownerId" = ANY(${userIds}::uuid[])` : Prisma.empty;
  const rows = await prisma.$queryRaw<Array<{ ownerId: string; n: number }>>`
    SELECT t."ownerId", count(*)::int AS n FROM "Task" t JOIN "Client" cl ON cl.id = t."clientId"
    WHERE t.segment = ${segment}::"Segment" AND t.status = 'OPEN' AND t."dueAt" < now()
      AND cl."deletedAt" IS NULL ${owners}
    GROUP BY t."ownerId"`;
  const out: Record<string, number> = {};
  for (const id of userIds ?? []) out[id] = 0;
  for (const r of rows) out[r.ownerId] = r.n;
  return out;
}
