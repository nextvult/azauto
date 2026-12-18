import type { FiringReason, SettingValue } from '@azauto/shared';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { sms } from '../../../lib/sms.js';
import { isWithin, nextOpenAt } from '../../../lib/time.js';
import { getSetting } from '../../settings/settings.service.js';
import { listDueAutoTasks } from '../../tasks/auto.service.js';
import {
  listen,
  type FireOutcome,
  type RuleContext,
  type RuleDefinition,
} from '../engine/registry.js';
import { exclusionOf, loadSubject, pauseUntil } from '../engine/subject.js';
import { base } from './_base.js';
import { fillVars, pickMobile, smsResult } from './_sms.js';

/**
 * 6.6.16 `reminder_sms`: eslatma SMS (kolodka almashtirish). EVENT `task.due` → job
 * `reminder_sms.task.{taskId}` (navbat tezligi `automation.reminderSms.batch`); oyna tashqarisi
 * yoki pauza — job keyingi ochilishga suriladi. Zaxira: har 10 daqiqada `listDueAutoTasks`.
 * Qo'lda yuborish (`reminder.service.ts`) bilan dedupe umumiy: `task.{taskId}`.
 */

type P = SettingValue<'automation.reminderSms'>;
export const REMINDER_KEY = 'reminder_sms';
const KIND = 'PURCHASE_REMINDER';
const DAY = 86_400_000;
const RECONCILED_AT = 'auto:reminder_sms:reconciledAt';

export const reminderDedupeKey = (taskId: string) => `task.${taskId}`;

/** 9-modul `PER_TICK_LIMIT`: vaqtinchalik — tranzaksiya bekor, job keyinroq qayta. */
class PerTickLimit extends Error {
  constructor() {
    super('PER_TICK_LIMIT');
  }
}

async function vehicleName(meta: Record<string, unknown>, clientId: string): Promise<string> {
  const vmId = typeof meta.vehicleModelId === 'string' ? meta.vehicleModelId : null;
  if (vmId) {
    const vm = await prisma.vehicleModel.findUnique({
      where: { id: vmId },
      select: { name: true },
    });
    if (vm) return vm.name;
  }
  const v = await prisma.clientVehicle.findFirst({
    where: { clientId, ...(vmId ? { vehicleModelId: vmId } : {}) },
    select: { model: true },
  });
  return v?.model ?? '';
}

export type ReminderCheck =
  | { ok: true; phone: string; text: string; clientId: string }
  | { ok: false; reason: FiringReason; clientId: string | null; rescheduleAt?: Date };

/**
 * Yuborish shartlari. `manual` — qo'lda: tovar turi, `enabledAt`, oyna va pauza tekshirilmaydi
 * (6.6.16 «Qo'lda»).
 */
export async function checkReminder(
  taskId: string,
  ctx: { now: Date; tz: string; enabledAt: Date | null },
  o: { manual: boolean },
): Promise<ReminderCheck> {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { id: true, clientId: true, autoKind: true, status: true, meta: true, createdAt: true },
  });
  if (!task || task.autoKind !== KIND) {
    return { ok: false, reason: 'NOT_APPLICABLE', clientId: task?.clientId ?? null };
  }
  const meta = (task.meta ?? {}) as Record<string, unknown>;
  const clientId = task.clientId;
  if (!o.manual) {
    const p = await getSetting('automation.reminderSms');
    const cats = Array.isArray(meta.categoryIds) ? (meta.categoryIds as string[]) : [];
    if (!cats.some((c) => p.categoryIds.includes(c))) {
      return { ok: false, reason: 'NOT_APPLICABLE', clientId };
    }
    if (!ctx.enabledAt || task.createdAt < ctx.enabledAt) {
      return { ok: false, reason: 'BEFORE_ENABLED', clientId };
    }
  }
  if (!o.manual && task.status !== 'OPEN') return { ok: false, reason: 'TASK_CLOSED', clientId };
  const s = await loadSubject(clientId);
  const ex = exclusionOf(s);
  if (ex) return { ok: false, reason: ex, clientId };
  if (!o.manual) {
    const p = await getSetting('automation.reminderSms');
    const pause = await pauseUntil(s!, ctx.now);
    if (pause) {
      return {
        ok: false,
        reason: 'PAUSED',
        clientId,
        rescheduleAt: nextOpenAt(p.window, pause, ctx.tz),
      };
    }
    if (!isWithin(p.window, ctx.now, ctx.tz)) {
      return {
        ok: false,
        reason: 'EXPIRED',
        clientId,
        rescheduleAt: nextOpenAt(p.window, ctx.now, ctx.tz),
      };
    }
  }
  if (!(await sms.isConnected())) return { ok: false, reason: 'SMS_NOT_CONNECTED', clientId };
  const m = pickMobile(s!.phones);
  if ('skip' in m) return { ok: false, reason: m.skip, clientId };
  const template = (await getSetting('sms.templates')).padReminder.trim();
  if (!template) return { ok: false, reason: 'NO_TEMPLATE', clientId };
  const text = fillVars(template, {
    vehicle: await vehicleName(meta, clientId),
    client: s!.client.name,
  });
  return { ok: true, phone: m.phone, text, clientId };
}

/**
 * SMS harakati (avtomatik va qo'lda umumiy). `PER_TICK_LIMIT` → `{ status: 'DEFERRED' }`
 * (harakat yozilmaydi).
 */
export async function fireReminder(
  ctx: RuleContext<unknown>,
  taskId: string,
  c: { phone: string; text: string; clientId: string },
  o: { manual: boolean },
): Promise<FireOutcome | { status: 'PER_TICK' }> {
  try {
    return await ctx.fire(
      {
        dedupeKey: reminderDedupeKey(taskId),
        action: 'SMS',
        clientId: c.clientId,
        taskId,
        data: { manual: o.manual },
      },
      async (tx) => {
        const r = await sms.sendAutomated(
          'PAD_REMINDER',
          {
            refId: taskId,
            clientId: c.clientId,
            phone: c.phone,
            text: c.text,
            purpose: 'REMINDER_SMS',
            authorType: 'AUTO',
          },
          { tx },
        );
        if (r.status === 'SKIPPED' && r.reason === 'PER_TICK_LIMIT') throw new PerTickLimit();
        return smsResult(r);
      },
      o.manual
        ? undefined
        : async (tx) => {
            const t = await tx.task.findUnique({ where: { id: taskId }, select: { status: true } });
            return t?.status === 'OPEN' ? null : { skip: 'TASK_CLOSED' };
          },
    );
  } catch (err) {
    if (err instanceof PerTickLimit) return { status: 'PER_TICK' };
    throw err;
  }
}

export const rule: RuleDefinition<P> = {
  ...base(REMINDER_KEY),
  loadParams: () => getSetting('automation.reminderSms'),
  limiter: async () => {
    const b = (await getSetting('automation.reminderSms')).batch;
    return { max: b.max, durationMs: b.perMinutes * 60_000 };
  },
  listens: [
    listen<'task.due', P>('task.due', async (e, ctx) => {
      if (e.autoKind !== KIND) return;
      await ctx.schedule(reminderDedupeKey(e.taskId), ctx.now, { taskId: e.taskId });
    }),
  ],
  async onJob(job, ctx) {
    const taskId = String(job.data.taskId);
    const c = await checkReminder(
      taskId,
      { ...ctx, enabledAt: ctx.rule.enabledAt },
      { manual: false },
    );
    if (!c.ok) {
      if (c.rescheduleAt) return { rescheduleAt: c.rescheduleAt };
      await ctx.skip(
        { dedupeKey: reminderDedupeKey(taskId), action: 'SMS', clientId: c.clientId, taskId },
        c.reason,
      );
      return;
    }
    const out = await fireReminder(ctx, taskId, c, { manual: false });
    if (out.status === 'PER_TICK') {
      return { rescheduleAt: new Date(ctx.now.getTime() + ctx.params.batch.perMinutes * 60_000) };
    }
  },
  schedule: { every: 10 * 60_000, trigger: 'RECONCILE' },
  /** RECONCILE (S.10, 21-qaror): `task.due` yo'qolgan bo'lsa muddati kelgan vazifalarga job. */
  async run(ctx) {
    // `dueFrom = max(oxirgi muvaffaqiyatli o'tish, now − 24 soat)`. `AutomationRule.lastSuccessAt`
    // hodisa harakatlarida ham yangilanadi (oradagi vazifalar o'tkazib yuborilardi), shuning uchun
    // o'tishning o'z belgisi Redis'da; 1 daqiqa ustma-ust (soat farqi uchun).
    const floor = ctx.now.getTime() - DAY;
    const last = Number(await redis.get(RECONCILED_AT)) || 0;
    const from = new Date(Math.max(last - 60_000, floor));
    const tasks = await listDueAutoTasks({ kind: KIND, dueFrom: from, dueTo: ctx.now, limit: 500 });
    ctx.count('scanned', tasks.length);
    if (tasks.length < 500 && !ctx.preview) {
      await redis.set(RECONCILED_AT, String(ctx.now.getTime()), 'EX', 2 * 86_400);
    }
    if (!tasks.length) return;
    const done = new Set(
      (
        await prisma.ruleFiring.findMany({
          where: {
            ruleKey: REMINDER_KEY,
            dedupeKey: { in: tasks.map((t) => reminderDedupeKey(t.id)) },
          },
          select: { dedupeKey: true },
        })
      ).map((f) => f.dedupeKey),
    );
    for (const t of tasks) {
      if (done.has(reminderDedupeKey(t.id))) continue;
      await ctx.schedule(reminderDedupeKey(t.id), ctx.now, { taskId: t.id });
    }
  },
};
