import type { FiringReason, Segment, SettingValue } from '@azauto/shared';
import { prisma, type Tx } from '../../../lib/prisma.js';
import { shift } from '../../../lib/shift.js';
import { localDate, zonedTimeToUtc } from '../../../lib/time.js';
import { getSetting } from '../../settings/settings.service.js';
import { upsertAutoTask } from '../../tasks/auto.service.js';
import { flushBuffered } from '../engine/buffer.js';
import { isWorkTime, nextWorkOpen, tg, workHours } from '../engine/common.js';
import { getState } from '../engine/projection.js';
import { scheduleFlush } from '../engine/queues.js';
import { listen, type RuleContext, type RuleDefinition } from '../engine/registry.js';
import { admins, exclusionOf, loadSubject, segmentStaff } from '../engine/subject.js';
import { taskSkipReason } from './_awaiting.js';
import { base } from './_base.js';

/**
 * 6.6.9 `form_signal`: forma arizasi signali. EVENT `form.submitted` → vazifa (`FORM_SIGNAL`) va
 * ish vaqtida Telegram; +5 daqiqa (urinish yo'q → bitta eslatma), +15 daqiqa (bufer orqali
 * adminlarga). Kechki arizalar: ish boshlanishida jamlanma, `nightAdminAlertTime` da adminga.
 * CRM ichidagi bildirishnoma 3-moduldan (`FORM_SUBMITTED`), bu qoidadan emas.
 * Dedupe: `{submissionId}`, `{submissionId}.5m`, `{submissionId}.15m`, `night.{sana}`,
 * `nightAdmin.{sana}`.
 */

type P = SettingValue<'automation.formSignal'>;
const KEY = 'form_signal';
const MIN = 60_000;
const DAY = 86_400_000;

/** `OWNER`; mas'ulsiz → `SEGMENT_STAFF` ichidan smenadagilar, hech kim bo'lmasa hammasi. */
async function recipientsOf(
  segment: Segment,
  ownerId: string | null,
  now: Date,
): Promise<string[]> {
  if (ownerId) return [ownerId];
  const staff = await segmentStaff(segment);
  const on = await shift.filterOnShift(staff, now);
  return on.length ? on : staff;
}

/** `submittedAt`dan keyin qo'ng'iroq urinishi bo'lganmi (`lastCallAttemptAt`, `lastCallTalkAt`). */
async function calledSince(clientId: string, since: Date): Promise<boolean> {
  const st = await getState(clientId);
  return [st?.lastCallAttemptAt, st?.lastCallTalkAt].some((d) => !!d && d >= since);
}

/** Oxirgi `cooldownHours` da shu mijozga signal ketganmi. */
async function inCooldown(
  clientId: string,
  now: Date,
  hours: number,
  o: { exceptKey?: string; db?: Tx } = {},
): Promise<boolean> {
  const f = await (o.db ?? prisma).ruleFiring.findFirst({
    where: {
      ruleKey: KEY,
      clientId,
      ...(o.exceptKey ? { dedupeKey: { notIn: [o.exceptKey, `dry.${o.exceptKey}`] } } : {}),
      action: 'TASK',
      status: 'DONE',
      firedAt: { gt: new Date(now.getTime() - hours * 3_600_000) },
    },
    select: { id: true },
  });
  return !!f;
}

async function vehicleOf(clientId: string): Promise<string | null> {
  const v = await prisma.clientVehicle.findFirst({
    where: { clientId },
    orderBy: { createdAt: 'desc' },
    select: { model: true },
  });
  return v?.model ?? null;
}

/** Bugungi kechki arizalar: `data.night = true`, bugungi ish boshlanishidan oldingi 24 soatda. */
async function nightSubmissions(openAt: Date) {
  return prisma.$queryRaw<
    Array<{ clientId: string; dealId: string | null; submittedAt: string; segment: Segment }>
  >`
    SELECT f."clientId", f."dealId", f.data->>'submittedAt' AS "submittedAt", c.segment
    FROM "RuleFiring" f JOIN "Client" c ON c.id = f."clientId"
    WHERE f."ruleKey" = ${KEY} AND f.action = 'TASK' AND f.status = 'DONE'
      AND (f.data->>'night')::boolean IS TRUE
      AND f."firedAt" >= ${new Date(openAt.getTime() - DAY)} AND f."firedAt" < ${openAt}
      AND c."deletedAt" IS NULL AND NOT c."isBlocked"
    ORDER BY f."firedAt"`;
}

/** Kunlik firing allaqachon bormi (har 5 daqiqalik o'tishda qayta hisoblamaslik uchun). */
async function firedToday(ctx: RuleContext<P>, dedupeKey: string): Promise<boolean> {
  const key = ctx.rule.dryRun ? `dry.${dedupeKey}` : dedupeKey;
  const f = await prisma.ruleFiring.findUnique({
    where: { ruleKey_dedupeKey: { ruleKey: KEY, dedupeKey: key } },
    select: { id: true },
  });
  return !!f;
}

async function nightDigest(ctx: RuleContext<P>, date: string, openAt: Date): Promise<void> {
  if (await firedToday(ctx, `night.${date}`)) return;
  const subs = await nightSubmissions(openAt);
  ctx.count('scanned', subs.length);
  if (!subs.length) return;
  const perUser = new Map<string, number>();
  for (const sub of subs) {
    const owner = (await loadSubject(sub.clientId))?.client.ownerId ?? null;
    for (const u of await recipientsOf(sub.segment, owner, ctx.now)) {
      perUser.set(u, (perUser.get(u) ?? 0) + 1);
    }
  }
  const recipientIds = [...perUser.keys()];
  if (!recipientIds.length) {
    await ctx.skip({ dedupeKey: `night.${date}`, action: 'NOTIFY' }, 'NO_RECIPIENTS');
    return;
  }
  await ctx.fire(
    { dedupeKey: `night.${date}`, action: 'NOTIFY', recipientIds, data: { count: subs.length } },
    async (tx, firingId) => {
      for (const [u, count] of perUser) {
        await tg(
          [u],
          { code: 'automation.form_night_digest', params: { count } },
          { tx, dedupeKey: `${KEY}.${firingId}.${u}` },
        );
      }
      return { recipientIds };
    },
  );
}

async function nightAdmin(ctx: RuleContext<P>, date: string, openAt: Date): Promise<void> {
  if (await firedToday(ctx, `nightAdmin.${date}`)) return;
  const subs = await nightSubmissions(openAt);
  const missed: typeof subs = [];
  for (const s of subs) {
    if (!(await calledSince(s.clientId, new Date(s.submittedAt)))) missed.push(s);
  }
  ctx.count('scanned', subs.length);
  if (!missed.length) return; // hammaga urinilgan — xabar kerak emas (keyingi o'tishda ham shunday)
  const to = await admins();
  if (!to.length) {
    await ctx.skip({ dedupeKey: `nightAdmin.${date}`, action: 'NOTIFY' }, 'NO_RECIPIENTS');
    return;
  }
  const names = new Map(
    (
      await prisma.client.findMany({
        where: { id: { in: missed.map((m) => m.clientId) } },
        select: { id: true, name: true },
      })
    ).map((c) => [c.id, c.name]),
  );
  await ctx.fire(
    {
      dedupeKey: `nightAdmin.${date}`,
      action: 'NOTIFY',
      recipientIds: to,
      data: { count: missed.length },
    },
    async (tx, firingId) => {
      await tg(
        to,
        {
          code: 'automation.form_night_admin',
          params: {
            count: missed.length,
            items: missed.map((m) => ({ clientId: m.clientId, clientName: names.get(m.clientId) })),
          },
        },
        { tx, dedupeKey: `${KEY}.${firingId}` },
      );
      return { recipientIds: to };
    },
  );
}

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.formSignal'),
  listens: [
    listen<'form.submitted', P>('form.submitted', async (e, ctx) => {
      const p = ctx.params;
      const now = ctx.now;
      const submittedAt = new Date(e.submittedAt);
      const spec = {
        dedupeKey: e.submissionId,
        action: 'TASK' as const,
        clientId: e.clientId,
        dealId: e.dealId,
      };
      const s = await loadSubject(e.clientId);
      const ex = exclusionOf(s);
      let reason: FiringReason | null = null;
      if (!ctx.rule.enabledAt || submittedAt < ctx.rule.enabledAt) reason = 'BEFORE_ENABLED';
      else if (e.leadSourceType === 'MOBILE_APP') reason = 'MOBILE_APP';
      else if (ex) reason = ex;
      else if (s!.client.segment === 'WHOLESALE') reason = 'WHOLESALE';
      else if (!s!.phones.length) reason = 'NO_PHONE';
      else if (now.getTime() - submittedAt.getTime() > p.staleMinutes * MIN) {
        reason = 'STALE_SUBMISSION';
      } else if (await inCooldown(e.clientId, now, p.cooldownHours)) reason = 'COOLDOWN';
      if (reason) {
        await ctx.skip(spec, reason);
        return;
      }
      const subject = s!;
      const day = await isWorkTime(now, ctx.tz);
      const dueAt = day
        ? new Date(now.getTime() + p.callWithinMinutes * MIN)
        : await nextWorkOpen(now, ctx.tz);
      const recipients = day
        ? await recipientsOf(subject.client.segment, subject.client.ownerId, now)
        : [];
      const vehicle = subject.vehicles[0]?.model ?? (await vehicleOf(e.clientId));
      const data = {
        submissionId: e.submissionId,
        submittedAt: e.submittedAt,
        night: !day,
        leadSourceName: e.leadSourceName,
      };
      const out = await ctx.fire(
        { ...spec, recipientIds: recipients, data },
        async (tx, firingId) => {
          const r = await upsertAutoTask(
            {
              clientId: e.clientId,
              ...(e.dealId ? { dealId: e.dealId } : {}),
              kind: 'FORM_SIGNAL',
              dueAt,
              line: { code: 'task.auto.form_call' },
              actorType: 'SYSTEM',
              source: { ruleKey: KEY, firingId },
            },
            { tx },
          );
          if (!r.task || r.action === 'SKIPPED') {
            return { status: 'SKIPPED', reason: taskSkipReason(r.skipReason) };
          }
          if (recipients.length) {
            await tg(
              recipients,
              {
                code: 'automation.form_signal',
                params: {
                  clientId: e.clientId,
                  clientName: subject.client.name,
                  vehicle,
                  leadSourceName: e.leadSourceName,
                  minutes: p.callWithinMinutes,
                },
              },
              { tx, dedupeKey: `${KEY}.${firingId}` },
            );
          }
          return { taskId: r.task.id, recipientIds: recipients };
        },
        // Qulf ichida: bir vaqtda kelgan ikki ariza — ikkinchisi `COOLDOWN`.
        async (tx) =>
          (await inCooldown(e.clientId, now, p.cooldownHours, {
            exceptKey: e.submissionId,
            db: tx,
          }))
            ? { skip: 'COOLDOWN' }
            : null,
      );
      if (!day || (out.status !== 'DONE' && out.status !== 'DRY_RUN')) return;
      const job = {
        clientId: e.clientId,
        submissionId: e.submissionId,
        submittedAt: e.submittedAt,
      };
      await ctx.schedule(
        `${e.submissionId}.5m`,
        new Date(submittedAt.getTime() + p.callWithinMinutes * MIN),
        { ...job, step: '5m', recipients },
      );
      await ctx.schedule(
        `${e.submissionId}.15m`,
        new Date(submittedAt.getTime() + p.adminAfterMinutes * MIN),
        { ...job, step: '15m' },
      );
    }),
  ],
  async onJob(job, ctx) {
    const clientId = String(job.data.clientId);
    const submissionId = String(job.data.submissionId);
    const submittedAt = new Date(String(job.data.submittedAt));
    const step = String(job.data.step);
    const s = await loadSubject(clientId);
    const called = await calledSince(clientId, submittedAt);
    const dealId = s?.deal?.id ?? null;
    if (step === '5m') {
      const recipients = (job.data.recipients as string[] | undefined) ?? [];
      const spec = {
        dedupeKey: `${submissionId}.5m`,
        action: 'NOTIFY' as const,
        clientId,
        dealId,
        recipientIds: recipients,
        data: { calledWithin5m: called, submissionId },
      };
      const ex = exclusionOf(s);
      if (ex) return void (await ctx.skip(spec, ex));
      if (called) return void (await ctx.skip(spec, 'CALLED_BACK'));
      if (!recipients.length) return void (await ctx.skip(spec, 'NO_RECIPIENTS'));
      await ctx.fire(spec, async (tx, firingId) => {
        await tg(
          recipients,
          {
            code: 'automation.form_signal_5min',
            params: { clientId, clientName: s!.client.name },
          },
          { tx, dedupeKey: `${KEY}.${firingId}` },
        );
        return { recipientIds: recipients };
      });
      return;
    }
    // +15 daqiqa: bufer orqali adminlarga jamlangan xabar.
    const to = await admins();
    const spec = {
      dedupeKey: `${submissionId}.15m`,
      action: 'NOTIFY' as const,
      clientId,
      dealId,
      recipientIds: to,
      data: { submissionId, clientName: s?.client.name ?? null },
    };
    const ex = exclusionOf(s);
    if (ex) return void (await ctx.skip(spec, ex));
    if (called) return void (await ctx.skip(spec, 'CALLED_BACK'));
    if (!to.length) return void (await ctx.skip(spec, 'NO_RECIPIENTS'));
    const out = await ctx.fire(spec, () =>
      Promise.resolve({ status: 'BUFFERED', recipientIds: to }),
    );
    if (out.status === 'BUFFERED') await scheduleFlush(KEY);
  },
  async flush() {
    await flushBuffered(KEY, (_userId, items) => ({
      code: 'automation.form_signal_admin_15',
      params: {
        count: items.length,
        items: items.map((i) => ({ clientId: i.clientId, clientName: i.data.clientName ?? null })),
      },
    }));
  },
  /** CRON (har 5 daq): ish boshlanishida kechki jamlanma, `nightAdminAlertTime` da adminga. */
  schedule: { every: 5 * MIN, trigger: 'SCHEDULE' },
  async run(ctx) {
    const now = ctx.now;
    const date = localDate(now, ctx.tz);
    const openAt = zonedTimeToUtc(date, (await workHours()).start, ctx.tz);
    if (now < openAt || !(await isWorkTime(now, ctx.tz))) return;
    await nightDigest(ctx, date, openAt);
    const adminAt = zonedTimeToUtc(date, ctx.params.nightAdminAlertTime, ctx.tz);
    if (now >= adminAt) await nightAdmin(ctx, date, openAt);
  },
};
