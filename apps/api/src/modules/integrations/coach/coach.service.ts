import type { Segment } from '@azauto/shared';
import { getAiProvider } from '../../../lib/ai.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { addDays, localDate, zonedTimeToUtc } from '../../../lib/time.js';
import {
  getStaffDailyMetrics,
  getStaffPlan,
  getTeamDailyAverages,
  type StaffDailyMetrics,
} from '../../analytics/staff.service.js';
import { notifyUserExternal } from '../../notifications/external.js';
import { notify } from '../../notifications/notifications.service.js';
import { getCompanyTimezone, getSetting } from '../../settings/settings.service.js';
import { requestTranscript } from '../stt/stt.service.js';

/** Suhbat murabbiyi (9.13): qo'ng'iroq bahosi, kunlik hisobot, oylik jamlanma. */

export const COACH_OUTCOMES = [
  'SOLD',
  'AGREED',
  'WILL_THINK',
  'REFUSED',
  'INFO_GIVEN',
  'UNKNOWN',
] as const;

const clamp = (n: unknown, lo = 0, hi = 100) =>
  Math.max(lo, Math.min(hi, Math.round(typeof n === 'number' && Number.isFinite(n) ? n : 0)));
const strArr = (v: unknown, max = 3): string[] =>
  Array.isArray(v)
    ? (v as unknown[]).filter((x): x is string => typeof x === 'string' && !!x).slice(0, max)
    : [];

export async function coachEnabled(): Promise<boolean> {
  const ai = getAiProvider();
  if (!ai || !(await getSetting('coach.enabled'))) return false;
  return ai.isEnabled('CALL_COACH').catch(() => false);
}

export type EvaluateResult =
  | { status: 'DONE'; score: number }
  | { status: 'SKIPPED'; reason: string }
  | { status: 'TRANSCRIBING' };

/**
 * Qo'ng'iroq bahosi (9.13.2). `manual` — qo'lda: muddat (oxirgi N kun) va minimal davomiylik
 * tekshirilmaydi; matn bo'lmasa avval transkripsiya so'raladi.
 */
export async function evaluateCall(
  callId: string,
  o: { manual?: boolean; userId?: string | null } = {},
): Promise<EvaluateResult> {
  const call = await prisma.call.findUnique({ where: { id: callId } });
  if (!call) throw new AppError('CALL_NOT_FOUND');
  if (!call.userId) return { status: 'SKIPPED', reason: 'NO_USER' };
  const ai = getAiProvider();
  if (!ai || !(await coachEnabled())) {
    if (o.manual) throw new AppError(ai ? 'COACH_DISABLED' : 'AI_NOT_CONNECTED');
    return { status: 'SKIPPED', reason: 'DISABLED' };
  }
  const t = await prisma.transcript.findUnique({
    where: { subjectType_subjectId: { subjectType: 'CALL', subjectId: call.id } },
  });
  if (!t?.text) {
    if (!o.manual) return { status: 'SKIPPED', reason: 'NO_TRANSCRIPT' };
    if (!call.messageId || !call.recordingFileId) throw new AppError('COACH_NO_TRANSCRIPT');
    await requestTranscript({ messageId: call.messageId, userId: o.userId ?? null, manual: true });
    return { status: 'TRANSCRIBING' };
  }
  if (!o.manual) {
    const [minTalk, minChars, days] = await Promise.all([
      getSetting('coach.minTalkSec'),
      getSetting('coach.minTextChars'),
      getSetting('coach.lookbackDays'),
    ]);
    if (call.talkSec < minTalk) return { status: 'SKIPPED', reason: 'SHORT_CALL' };
    if (t.text.length <= minChars) return { status: 'SKIPPED', reason: 'SHORT_TEXT' };
    if (call.startedAt.getTime() < Date.now() - days * 86_400_000)
      return { status: 'SKIPPED', reason: 'TOO_OLD' };
  }
  // Kontekst: qo'ng'iroqdan oldingi oxirgi 20 xabar, kartadagi mashina.
  const [history, client] = await Promise.all([
    call.clientId
      ? prisma.message.findMany({
          where: { clientId: call.clientId, occurredAt: { lt: call.startedAt }, type: 'TEXT' },
          orderBy: { occurredAt: 'desc' },
          take: 20,
          select: { direction: true, text: true },
        })
      : Promise.resolve([]),
    call.clientId
      ? prisma.client.findUnique({
          where: { id: call.clientId },
          select: {
            name: true,
            vehicles: { select: { model: true, year: true }, take: 5 },
          },
        })
      : Promise.resolve(null),
  ]);
  const out = await ai.run(
    'CALL_COACH',
    {
      transcript: t.text,
      segments: t.segments,
      direction: call.direction,
      talkSec: call.talkSec,
      history: history.reverse(),
      client: client ?? null,
    },
    {
      actor: SYSTEM_ACTOR,
      ...(call.clientId ? { clientId: call.clientId } : {}),
      priority: 'BACKGROUND',
    },
  );
  const d = (out.data ?? {}) as Record<string, unknown>;
  const outcome = (COACH_OUTCOMES as readonly string[]).includes(String(d.outcome))
    ? String(d.outcome)
    : 'UNKNOWN';
  const improvements = Array.isArray(d.improvements)
    ? (d.improvements as Array<Record<string, unknown>>)
        .filter((x) => x && typeof x.text === 'string')
        .slice(0, 3)
        .map((x) => ({
          text: String(x.text),
          example: typeof x.example === 'string' ? x.example : '',
        }))
    : [];
  const row = {
    userId: call.userId,
    clientId: call.clientId,
    score: clamp(d.score),
    tone: clamp(d.tone),
    clarity: clamp(d.clarity),
    talkShareStaff: clamp(d.talkShareStaff),
    talkShareClient: clamp(d.talkShareClient),
    outcome,
    strengths: strArr(d.strengths),
    improvements,
    summary: typeof d.summary === 'string' ? d.summary.slice(0, 2000) : '',
    usageId: /^[0-9a-f-]{36}$/i.test(out.usageId) ? out.usageId : null,
  };
  await prisma.callEvaluation.upsert({
    where: { callId: call.id },
    create: { callId: call.id, ...row },
    update: { ...row, createdAt: new Date() },
  });
  await domainEvents.emit('coach.call_evaluated', {
    callId: call.id,
    userId: call.userId,
    clientId: call.clientId,
    score: row.score,
  });
  await notifyUserExternal(
    call.userId,
    {
      code: 'COACH_CALL',
      params: {
        callId: call.id,
        clientName: client?.name ?? null,
        score: row.score,
        outcome,
        strengths: row.strengths,
        improvements,
        summary: row.summary,
      },
    },
    { dedupeKey: `coach.call.${call.id}` },
  ).catch((err: unknown) => logger.warn({ err, callId }, 'COACH_CALL yuborilmadi'));
  return { status: 'DONE', score: row.score };
}

// --- Kunlik hisobot (9.13.3) ---

export type Grade = 'GOOD' | 'AVERAGE' | 'LOW';

interface EvalStats {
  avgScore: number | null;
  avgTone: number | null;
  avgClarity: number | null;
  evaluated: number;
  notAnalyzed: number;
  best: { callId: string; score: number } | null;
}

async function evalStats(
  userId: string,
  from: Date,
  to: Date,
  callsTotal: number,
): Promise<EvalStats> {
  const rows = await prisma.callEvaluation.findMany({
    where: { userId, createdAt: { gte: from, lt: to } },
    select: { callId: true, score: true, tone: true, clarity: true },
  });
  const avg = (f: (r: (typeof rows)[number]) => number) =>
    rows.length ? Math.round(rows.reduce((a, r) => a + f(r), 0) / rows.length) : null;
  const best = rows.reduce<{ callId: string; score: number } | null>(
    (b, r) => (!b || r.score > b.score ? { callId: r.callId, score: r.score } : b),
    null,
  );
  return {
    avgScore: avg((r) => r.score),
    avgTone: avg((r) => r.tone),
    avgClarity: avg((r) => r.clarity),
    evaluated: rows.length,
    notAnalyzed: Math.max(0, callsTotal - rows.length),
    best,
  };
}

export function connectRate(m: StaffDailyMetrics): number | null {
  if (!m.callsOut) return null;
  return Math.round(((m.callsOut - m.callsNotReached) / m.callsOut) * 100);
}

/** Kun bahosi (05-7.3). */
export function gradeDay(
  m: StaffDailyMetrics,
  e: Pick<EvalStats, 'avgScore'>,
  team: { messages: number; calls: number },
  g: {
    goodScore: number;
    lowScore: number;
    goodSales: number;
    goodConnect: number;
    lowConnect: number;
    lowConnectMinOutgoing: number;
    lowOverdue: number;
    goodOverdueMax: number;
    goodCallsRatio: number;
    lowActivityRatio: number;
  },
): Grade {
  const connect = connectRate(m);
  const calls = m.callsOut + m.callsIn;

  const good =
    (e.avgScore !== null && e.avgScore >= g.goodScore) ||
    (m.salesCount >= g.goodSales && (connect === null || connect >= g.goodConnect)) ||
    (team.calls > 0 &&
      calls >= team.calls * g.goodCallsRatio &&
      m.overdueTasks <= g.goodOverdueMax);
  const teamActivity = team.messages + team.calls;
  const low =
    (e.avgScore !== null && e.avgScore < g.lowScore) ||
    (m.callsOut >= g.lowConnectMinOutgoing && connect !== null && connect < g.lowConnect) ||
    m.overdueTasks > g.lowOverdue ||
    (teamActivity > 0 && m.messages + calls < teamActivity * g.lowActivityRatio);
  if (good) return 'GOOD';
  return low ? 'LOW' : 'AVERAGE';
}

export async function buildDailyReport(userId: string, segment: Segment, date: string) {
  const tz = await getCompanyTimezone();
  const fromLocal = zonedTimeToUtc(date, '00:00', tz);
  const toLocal = zonedTimeToUtc(addDays(date, 1), '00:00', tz);
  const [metricsMap, team, planMap] = await Promise.all([
    getStaffDailyMetrics({ userIds: [userId], date }),
    getTeamDailyAverages({ segment, date }),
    getStaffPlan({ userIds: [userId], date: addDays(date, 1) }),
  ]);
  const m = metricsMap[userId];
  if (!m) return null;
  const e = await evalStats(userId, fromLocal, toLocal, m.callsOut + m.callsIn);
  const grade = gradeDay(m, e, team, await getSetting('coach.grade'));
  const plan = planMap[userId] ?? null;
  let advice: string | null = null;
  const ai = getAiProvider();
  if (ai && (await ai.isEnabled('COACH_DAILY_ADVICE').catch(() => false))) {
    try {
      const out = await ai.run(
        'COACH_DAILY_ADVICE',
        { metrics: m, evaluation: e, grade, plan, team },
        { actor: SYSTEM_ACTOR, segment, priority: 'BACKGROUND' },
      );
      const d = out.data as { advice?: unknown } | string;
      advice = typeof d === 'string' ? d : typeof d.advice === 'string' ? d.advice : null;
    } catch (err) {
      logger.warn({ err, userId }, 'COACH_DAILY_ADVICE bajarilmadi');
    }
  }
  return {
    metrics: { ...m, connectRate: connectRate(m), ...e } as Record<string, unknown>,
    grade,
    plan: (plan ?? {}) as Record<string, unknown>,
    advice,
  };
}

/** Hisobotni yozadi va yuboradi (bir marta: `sentAt`). */
export async function sendDailyReport(
  userId: string,
  segment: Segment,
  date: string,
): Promise<'SENT' | 'ALREADY' | 'EMPTY'> {
  const day = new Date(`${date}T00:00:00Z`);
  const existing = await prisma.coachDailyReport.findUnique({
    where: { userId_date: { userId, date: day } },
    select: { sentAt: true },
  });
  if (existing?.sentAt) return 'ALREADY';
  const r = await buildDailyReport(userId, segment, date);
  if (!r) return 'EMPTY';
  const data = {
    metrics: r.metrics as never,
    grade: r.grade,
    plan: r.plan as never,
    advice: r.advice,
  };
  await prisma.coachDailyReport.upsert({
    where: { userId_date: { userId, date: day } },
    create: { userId, date: day, ...data },
    update: data,
  });
  const params = { date, ...r };
  await notifyUserExternal(
    userId,
    { code: 'COACH_DAILY', params },
    { dedupeKey: `coach.daily.${date}.${userId}` },
  ).catch((err: unknown) => logger.warn({ err, userId }, 'COACH_DAILY yuborilmadi'));
  await notify({
    type: 'COACH_DAILY_REPORT',
    userIds: [userId],
    data: { date, grade: r.grade },
  });
  await prisma.coachDailyReport.update({
    where: { userId_date: { userId, date: day } },
    data: { sentAt: new Date() },
  });
  await domainEvents.emit('coach.daily_report_ready', { userId, date, grade: r.grade });
  return 'SENT';
}

// --- Oylik jamlanma (9.13.5) ---

export async function monthlySummary(month: string, userIds: string[] | null) {
  const from = new Date(`${month}-01T00:00:00Z`);
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 1);
  const callWhere = {
    startedAt: { gte: from, lt: to },
    ...(userIds ? { userId: { in: userIds } } : { userId: { not: null } }),
  };
  const [calls, evals, reports] = await Promise.all([
    prisma.call.groupBy({
      by: ['userId', 'direction'],
      where: callWhere,
      _count: true,
      _sum: { talkSec: true },
    }),
    prisma.callEvaluation.groupBy({
      by: ['userId'],
      where: { createdAt: { gte: from, lt: to }, ...(userIds ? { userId: { in: userIds } } : {}) },
      _avg: { score: true },
      _count: true,
    }),
    prisma.coachDailyReport.findMany({
      where: { date: { gte: from, lt: to }, ...(userIds ? { userId: { in: userIds } } : {}) },
      select: { userId: true, metrics: true },
    }),
  ]);
  const talked = await prisma.call.groupBy({
    by: ['userId'],
    where: { ...callWhere, talkSec: { gt: 0 } },
    _count: true,
  });
  const rows = new Map<string, Record<string, number | string | null>>();
  const row = (u: string) => {
    let r = rows.get(u);
    if (!r) {
      r = {
        userId: u,
        callsOut: 0,
        callsIn: 0,
        talkedPct: null,
        talkSec: 0,
        avgScore: null,
        evaluated: 0,
        messages: 0,
        salesCount: 0,
      };
      rows.set(u, r);
    }
    return r;
  };
  for (const c of calls) {
    if (!c.userId) continue;
    const r = row(c.userId);
    r[c.direction === 'OUT' ? 'callsOut' : 'callsIn'] = c._count;
    r.talkSec = Number(r.talkSec) + (c._sum.talkSec ?? 0);
  }
  for (const t of talked) {
    if (!t.userId) continue;
    const r = row(t.userId);
    const total = Number(r.callsOut) + Number(r.callsIn);
    r.talkedPct = total ? Math.round((t._count / total) * 100) : null;
  }
  for (const e of evals) {
    const r = row(e.userId);
    r.avgScore = e._avg.score === null ? null : Math.round(e._avg.score);
    r.evaluated = e._count;
  }
  for (const rep of reports) {
    const r = row(rep.userId);
    const m = rep.metrics as { messages?: number; salesCount?: number };
    r.messages = Number(r.messages) + (m.messages ?? 0);
    r.salesCount = Number(r.salesCount) + (m.salesCount ?? 0);
  }
  // Sahifada xodim nomi (manba 4.22 «xodim» ustuni): alohida `GET /users` so'rovisiz.
  const users = await prisma.user.findMany({
    where: { id: { in: [...rows.keys()] } },
    select: { id: true, name: true },
  });
  const names = new Map(users.map((u) => [u.id, u.name]));
  return {
    month,
    items: [...rows.values()].map((r) => ({ ...r, name: names.get(String(r.userId)) ?? null })),
  };
}

/** `COACH_MONTHLY_MISTAKES`, Redis'da 6 soat. */
export async function monthlyMistakes(month: string) {
  const key = `coach:mistakes:${month}`;
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit) as unknown;
  const ai = getAiProvider();
  if (!ai) throw new AppError('AI_NOT_CONNECTED');
  const from = new Date(`${month}-01T00:00:00Z`);
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 1);
  const evals = await prisma.callEvaluation.findMany({
    where: { createdAt: { gte: from, lt: to } },
    select: { userId: true, score: true, improvements: true },
    take: 500,
    orderBy: { createdAt: 'desc' },
  });
  const out = await ai.run(
    'COACH_MONTHLY_MISTAKES',
    { month, evaluations: evals },
    {
      actor: SYSTEM_ACTOR,
      priority: 'BACKGROUND',
    },
  );
  const result = { month, data: out.data, generatedAt: new Date().toISOString() };
  await redis.set(key, JSON.stringify(result), 'EX', 6 * 3600);
  return result;
}

export async function todayLocal(): Promise<string> {
  return localDate(new Date(), await getCompanyTimezone());
}
