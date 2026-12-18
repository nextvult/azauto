import { hasPermission, SEGMENTS } from '@azauto/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { getAiProvider } from '../../../lib/ai.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { registerReportSection } from '../../../lib/registries.js';
import { addDays, localDate } from '../../../lib/time.js';
import { actorOf, authenticate } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { registerRule } from '../../automation/index.js';
import { registerNotificationType } from '../../notifications/registry.js';
import { getSetting } from '../../settings/settings.service.js';
import { getWorkDay } from '../../staff/schedule.service.js';
import { listSegmentStaff } from '../../users/users.service.js';
import { enqueueIntegrationJob } from '../../../jobs/integrations.js';
import { registerIntegrationJob } from '../core/registry.js';
import { registerCoachBotProvider } from '../telegram/index.js';
import { coachBotProvider } from './bot.js';
import {
  evaluateCall,
  monthlyMistakes,
  monthlySummary,
  sendDailyReport,
  todayLocal,
} from './coach.service.js';

/** Suhbat murabbiyi (9.13): `coachRouter` → `/api/v1/coach`. */

export const COACH_EVALUATE_JOB = '9.coach.evaluate';
const h = (fn: RequestHandler): RequestHandler => fn;
const uuid = z.uuid();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const coachRouter = Router();
coachRouter.use(authenticate);

const dailyReq = {
  query: z.object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    userId: uuid.optional(),
  }),
};
coachRouter.get(
  '/daily',
  validate(dailyReq),
  h(async (req, res) => {
    const actor = actorOf(req);
    const { query } = validated(req, dailyReq);
    const all = hasPermission(actor.role, 'coach.readAll');
    if (query.userId && query.userId !== actor.userId && !all) throw new AppError('FORBIDDEN');
    const date = query.date ?? addDays(await todayLocal(), -1);
    const rows = await prisma.coachDailyReport.findMany({
      where: {
        date: new Date(`${date}T00:00:00Z`),
        ...(query.userId ? { userId: query.userId } : all ? {} : { userId: actor.userId }),
      },
    });
    res.json({
      date,
      items: rows.map((r) => ({
        userId: r.userId,
        grade: r.grade,
        metrics: r.metrics,
        plan: r.plan,
        advice: r.advice,
        sentAt: r.sentAt,
      })),
    });
  }),
);

const monthlyReq = { query: z.object({ month }) };
coachRouter.get(
  '/monthly',
  validate(monthlyReq),
  h(async (req, res) => {
    const actor = actorOf(req);
    const { query } = validated(req, monthlyReq);
    const all = hasPermission(actor.role, 'coach.readAll');
    res.json(await monthlySummary(query.month, all ? null : [actor.userId]));
  }),
);

const mistakesReq = { body: z.object({ month }).strict() };
coachRouter.post(
  '/monthly/mistakes',
  requirePermission('coach.readAll'),
  validate(mistakesReq),
  h(async (req, res) => {
    const { body } = validated(req, mistakesReq);
    res.json(await monthlyMistakes(body.month));
  }),
);

const callReq = { params: z.object({ callId: uuid }) };
async function ownCall(actor: ReturnType<typeof actorOf>, callId: string) {
  const call = await prisma.call.findUnique({ where: { id: callId }, select: { userId: true } });
  if (!call) throw new AppError('CALL_NOT_FOUND');
  if (call.userId !== actor.userId && !hasPermission(actor.role, 'coach.readAll'))
    throw new AppError('CALL_NOT_FOUND');
}
coachRouter.get(
  '/calls/:callId',
  validate(callReq),
  h(async (req, res) => {
    const actor = actorOf(req);
    const { params } = validated(req, callReq);
    await ownCall(actor, params.callId);
    const e = await prisma.callEvaluation.findUnique({ where: { callId: params.callId } });
    if (!e) throw new AppError('NOT_FOUND');
    res.json(e);
  }),
);
coachRouter.post(
  '/calls/:callId/evaluate',
  validate(callReq),
  h(async (req, res) => {
    const actor = actorOf(req);
    const { params } = validated(req, callReq);
    await ownCall(actor, params.callId);
    const r = await evaluateCall(params.callId, { manual: true, userId: actor.userId });
    res.status(r.status === 'TRANSCRIBING' ? 202 : 200).json(r);
  }),
);

let registered = false;
export function registerCoach(): void {
  if (registered) return;
  registered = true;
  registerCoachBotProvider(coachBotProvider);
  registerNotificationType({
    code: 'COACH_DAILY_REPORT',
    audience: 'TARGETED',
    push: true,
    retention: 'SHORT',
  });
  registerIntegrationJob({
    name: COACH_EVALUATE_JOB,
    attempts: 2,
    handler: async (data) => evaluateCall(String(data.callId)),
  });
  domainEvents.on(
    'transcript.completed',
    async (p) => {
      if (p.subjectType !== 'CALL') return;
      await enqueueIntegrationJob(
        COACH_EVALUATE_JOB,
        { callId: p.subjectId },
        {
          jobId: `coach-${p.subjectId}`,
        },
      );
    },
    { id: '9.coach.transcript_completed', mode: 'async' },
  );

  // Kunlik hisobot (9.13.3): 6-modul qoidalar mexanizmi orqali.
  registerRule({
    key: 'coach_daily',
    group: 'REPORTS',
    segments: [...SEGMENTS],
    mechanism: 'CRON',
    defaultEnabled: true,
    canDisable: true,
    requires: ['AI'],
    schedule: { cron: '*/5 * * * *' },
    async run(ctx) {
      if (!(await getSetting('coach.enabled'))) return;
      const at = await getSetting('coach.dailyReportAt');
      const local = ctx.now.toLocaleTimeString('en-GB', {
        timeZone: ctx.tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      if (local < at) return;
      const date = localDate(ctx.now, ctx.tz);
      for (const segment of SEGMENTS) {
        for (const u of await listSegmentStaff(segment)) {
          if ((await getWorkDay(u.id, date)).isDayOff) continue;
          ctx.count('scanned');
          await ctx.fire(
            { dedupeKey: `${date}.${u.id}`, action: 'REPORT', recipientIds: [u.id], detail: date },
            async () => {
              await sendDailyReport(u.id, segment, date);
              return { recipientIds: [u.id] };
            },
          );
        }
      }
    },
  });

  // Ertalabki reja: «🧭 Bugungi strategiya» bo'limi (9.13.4).
  registerReportSection('morning_plan', 'strategy', async ({ date, userId }) => {
    if (!userId) return null;
    const ai = getAiProvider();
    const fallback = async () => {
      const r = await getSetting('automation.reports');
      return { tips: r.fallbackTips, ai: false };
    };
    if (!ai || !(await ai.isEnabled('COACH_MORNING_STRATEGY').catch(() => false)))
      return fallback();
    const yesterday = await prisma.coachDailyReport.findUnique({
      where: { userId_date: { userId, date: new Date(`${addDays(date, -1)}T00:00:00Z`) } },
    });
    try {
      const out = await ai.run(
        'COACH_MORNING_STRATEGY',
        {
          date,
          yesterday: yesterday ? { grade: yesterday.grade, metrics: yesterday.metrics } : null,
        },
        { actor: SYSTEM_ACTOR, priority: 'BACKGROUND' },
      );
      return { strategy: out.data, ai: true };
    } catch (err) {
      logger.warn({ err, userId }, 'COACH_MORNING_STRATEGY bajarilmadi');
      return fallback();
    }
  });
}
