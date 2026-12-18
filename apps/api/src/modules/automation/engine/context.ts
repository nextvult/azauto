import { integrationsMode } from '../../../config/env.js';
import type { FiringReason } from '@azauto/shared';
import { domainEvents } from '../../../lib/domainEvents.js';
import { logger } from '../../../lib/logger.js';
import { afterCommit, Prisma, prisma, transaction, type Tx } from '../../../lib/prisma.js';
import { emitTo, rooms } from '../../../lib/socket.js';
import { uuidv7 } from '../../../lib/uuid.js';
import { getCompanyTimezone } from '../../settings/settings.service.js';
import { scheduleRuleJob } from './queues.js';
import type {
  ActionResult,
  FireOutcome,
  FireSpec,
  GuardResult,
  PreviewItem,
  RuleContext,
  RuleDefinition,
  RuleState,
} from './registry.js';
import { clock, touchRule } from './state.js';

export function errorCodeOf(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string')
    return err.code;
  return err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200);
}

/** Qulf ichidagi vaqtinchalik rad: tranzaksiya bekor qilinadi, firing yozilmaydi. */
class Deferred extends Error {
  constructor(readonly retryAt: Date) {
    super('DEFERRED');
  }
}

export interface RunCounters {
  scanned: number;
  affected: number;
  skipped: number;
  failed: number;
  skipReasons: Record<string, number>;
}

export interface ContextOptions {
  runId?: string | null;
  preview?: PreviewItem[] | null;
  counters?: RunCounters;
  /** Hodisa/DELAYED harakatidan keyin `AutomationRule.last*` yangilansinmi. */
  touch?: boolean;
}

export function newCounters(): RunCounters {
  return { scanned: 0, affected: 0, skipped: 0, failed: 0, skipReasons: {} };
}

/**
 * Mijoz qulfi (6.4.4): har harakat tranzaksiyasi boshida. Shu tufayli ikki qoida yoki ikki worker
 * bitta mijozga bir vaqtda tegmaydi; keyingi qulflar (Client → Deal → Task) 1–3-modul servislari ichida.
 */
export async function lockAutomationClient(tx: Tx, clientId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'auto:' + clientId}, 0))`;
}

/**
 * Murojaatni yopishdan (`loseDeal`) oldin guard'da: mijoz va murojaat qatorlari qulfi (1-modul
 * tartibi: Client → Deal). Shundan keyin o'qilgan bosqich/holat commit'gacha o'zgarmaydi — xodim
 * shu orada murojaatni boshqa bosqichga o'tkazsa, avtomatika uni bosib ketmaydi (guard ko'radi).
 */
export async function lockClientDeal(tx: Tx, clientId: string, dealId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId}::uuid FOR NO KEY UPDATE`;
  await tx.$queryRaw`SELECT id FROM "Deal" WHERE id = ${dealId}::uuid FOR UPDATE`;
}

/** Muvaffaqiyatsiz harakat qayta urinilishi mumkin bo'lgan chegara (6.4.10: 5 urinish). */
export const MAX_FIRING_ATTEMPTS = 5;

/**
 * Firing yozish (6.4.6-2): `(ruleKey, dedupeKey)` band bo'lsa `null` — allaqachon qilingan.
 * Istisno: avvalgi urinish `FAILED` bo'lib, urinishlar `MAX_FIRING_ATTEMPTS` dan kam bo'lsa,
 * qator qayta olinadi (o'sha `id` bilan). `failure` — muvaffaqiyatsizlikni yozish (urinish +1).
 */

/** 6.4.9: sinov nusxasida (`INTEGRATIONS_MODE=sandbox`) har harakatga `externalMode` belgisi. */
function withMode(data: Record<string, unknown> | undefined): Record<string, unknown> {
  const d = data ?? {};
  return integrationsMode() === 'sandbox' ? { ...d, externalMode: 'SANDBOX' } : d;
}

async function insertFiring(
  db: Tx | typeof prisma,
  key: string,
  dedupeKey: string,
  spec: FireSpec,
  status: string,
  o: {
    runId: string | null;
    reason?: string | null;
    now: Date;
    attempts?: number;
    failure?: boolean;
  },
): Promise<string | null> {
  const id = uuidv7(o.now.getTime());
  const attempts = o.attempts ?? 1;
  const retryWhere = o.failure
    ? Prisma.sql`"RuleFiring".status = 'FAILED'`
    : Prisma.sql`"RuleFiring".status = 'FAILED' AND "RuleFiring".attempts < ${MAX_FIRING_ATTEMPTS}`;
  const nextAttempts = o.failure
    ? Prisma.sql`GREATEST("RuleFiring".attempts + 1, ${attempts})`
    : Prisma.sql`"RuleFiring".attempts`;
  const rows = await db.$queryRaw<Array<{ id: string }>>`
    INSERT INTO "RuleFiring" (id, "ruleKey", "dedupeKey", status, action, reason, "clientId",
      "dealId", "taskId", "recipientIds", step, data, attempts, "runId", "firedAt", "updatedAt")
    VALUES (${id}::uuid, ${key}, ${dedupeKey}, ${status}::"FiringStatus",
      ${spec.action}::"FiringAction", ${o.reason ?? null}, ${spec.clientId ?? null}::uuid,
      ${spec.dealId ?? null}::uuid, ${spec.taskId ?? null}::uuid,
      ${spec.recipientIds ?? []}::uuid[], ${spec.step ?? null}::int,
      ${JSON.stringify(withMode(spec.data))}::jsonb, ${attempts}, ${o.runId}::uuid, ${o.now}, ${o.now})
    ON CONFLICT ("ruleKey", "dedupeKey") DO UPDATE SET status = EXCLUDED.status,
      reason = EXCLUDED.reason, data = EXCLUDED.data, attempts = ${nextAttempts},
      "runId" = EXCLUDED."runId", "firedAt" = EXCLUDED."firedAt", "updatedAt" = EXCLUDED."updatedAt"
    WHERE ${retryWhere}
    RETURNING id`;
  return rows[0]?.id ?? null;
}

export async function createContext<P>(
  def: RuleDefinition<P>,
  rule: RuleState,
  o: ContextOptions = {},
): Promise<RuleContext<P>> {
  const now = clock.now();
  const tz = await getCompanyTimezone();
  const params = def.loadParams ? await def.loadParams() : (undefined as P);
  const counters = o.counters ?? newCounters();
  const preview = o.preview ?? null;
  const runId = o.runId ?? null;
  const key = def.key;
  const realKey = (k: string) => (rule.dryRun ? `dry.${k}` : k);

  const countSkip = (reason: string, n = 1) => {
    counters.skipped += n;
    counters.skipReasons[reason] = (counters.skipReasons[reason] ?? 0) + n;
  };

  const after = (tx: Tx, spec: FireSpec, firingId: string, status: string, r: ActionResult) => {
    if (status !== 'DONE' && status !== 'BUFFERED') return;
    const payload = {
      ruleKey: key,
      firingId,
      action: spec.action,
      clientId: spec.clientId ?? null,
      dealId: r.dealId ?? spec.dealId ?? null,
      taskId: r.taskId ?? spec.taskId ?? null,
    };
    afterCommit(tx, () => emitTo(rooms.admins, 'automation.fired', payload));
    return domainEvents.emit('automation.fired', payload, { tx });
  };

  const fire: RuleContext<P>['fire'] = async (spec, action, guard) => {
    if (preview) {
      if (guard) {
        const g = await transaction((tx) => guard(tx));
        if (g && 'skip' in g) return { status: 'PREVIEW', firingId: null };
      }
      preview.push({
        clientId: spec.clientId ?? null,
        dealId: spec.dealId ?? null,
        action: spec.action,
        step: spec.step ?? null,
        ...(spec.detail ? { detail: spec.detail } : {}),
      });
      return { status: 'PREVIEW', firingId: null };
    }
    const dedupeKey = realKey(spec.dedupeKey);
    try {
      const out = await transaction(
        async (tx): Promise<FireOutcome> => {
          if (spec.clientId) await lockAutomationClient(tx, spec.clientId);
          const at = clock.now();
          const firingId = await insertFiring(tx, key, dedupeKey, spec, 'DONE', {
            runId,
            now: at,
          });
          if (!firingId) return { status: 'ALREADY_DONE', firingId: null };
          const g: GuardResult = guard ? await guard(tx) : null;
          if (g && 'retryAt' in g) throw new Deferred(g.retryAt);
          if (g && 'skip' in g) {
            await tx.ruleFiring.update({
              where: { id: firingId },
              data: { status: 'SKIPPED', reason: g.skip },
            });
            return { status: 'SKIPPED', firingId, reason: g.skip };
          }
          if (rule.dryRun) {
            await tx.ruleFiring.update({ where: { id: firingId }, data: { status: 'DRY_RUN' } });
            return { status: 'DRY_RUN', firingId };
          }
          const r: ActionResult = (await action(tx, firingId)) ?? {};
          const status = r.status ?? 'DONE';
          await tx.ruleFiring.update({
            where: { id: firingId },
            data: {
              status,
              reason: r.reason ?? null,
              ...(r.taskId !== undefined ? { taskId: r.taskId } : {}),
              ...(r.messageId !== undefined ? { messageId: r.messageId } : {}),
              ...(r.dealId !== undefined ? { dealId: r.dealId } : {}),
              ...(r.recipientIds ? { recipientIds: r.recipientIds } : {}),
              ...(r.data
                ? { data: { ...(spec.data ?? {}), ...r.data } as Prisma.InputJsonValue }
                : {}),
            },
          });
          await after(tx, spec, firingId, status, r);
          return { status, firingId, reason: r.reason ?? null };
        },
        { timeout: 30_000, maxWait: 10_000 },
      );
      if (out.status === 'ALREADY_DONE') countSkip('ALREADY_DONE');
      else if (out.status === 'SKIPPED') countSkip(out.reason ?? 'SKIPPED');
      else if (out.status === 'FAILED') counters.failed += 1;
      else counters.affected += 1;
      if (o.touch && out.status !== 'ALREADY_DONE') {
        await touchRule(key, { ok: true, affected: 1 }).catch(() => undefined);
      }
      return out;
    } catch (err) {
      if (err instanceof Deferred)
        return { status: 'DEFERRED', firingId: null, retryAt: err.retryAt };
      if (!runId) throw err; // EVENT/DELAYED: BullMQ qayta uradi, oxirida GAVE_UP (6.4.10)
      // Rejali o'tish: bitta mijozdagi xato o'tishni to'xtatmaydi — firing FAILED, o'tish PARTIAL.
      counters.failed += 1;
      const code = errorCodeOf(err);
      logger.warn({ err, key, dedupeKey }, 'automation: harakat xato berdi');
      const id = await insertFiring(
        prisma,
        key,
        dedupeKey,
        { ...spec, data: { ...(spec.data ?? {}), error: code } },
        'FAILED',
        { runId, reason: code.slice(0, 100), now: clock.now(), failure: true },
      ).catch(() => null);
      return { status: 'FAILED', firingId: id ?? '', reason: code };
    }
  };

  const skip: RuleContext<P>['skip'] = async (spec, reason: FiringReason) => {
    if (preview) return { status: 'PREVIEW', firingId: null };
    countSkip(reason);
    const id = await insertFiring(prisma, key, realKey(spec.dedupeKey), spec, 'SKIPPED', {
      runId,
      reason,
      now: clock.now(),
    });
    return id
      ? { status: 'SKIPPED', firingId: id, reason }
      : { status: 'ALREADY_DONE', firingId: null };
  };

  const schedule: RuleContext<P>['schedule'] = async (dedupeKey, at, data = {}) => {
    if (preview) {
      preview.push({
        clientId: (data.clientId as string | undefined) ?? null,
        dealId: (data.dealId as string | undefined) ?? null,
        action: 'SCHEDULE',
        detail: `${dedupeKey} @ ${at.toISOString()}`,
      });
      return;
    }
    await scheduleRuleJob(key, dedupeKey, at, data);
  };

  return {
    key,
    now,
    tz,
    params,
    rule,
    runId,
    preview: !!preview,
    fire,
    skip,
    schedule,
    count: (kind, n = 1) => {
      counters[kind] += n;
    },
    countSkip,
  };
}

/** 6.4.10: oxirgi urinishdan keyin firing `FAILED GAVE_UP` (bitta `dedupeKey` cheksiz takrorlanmaydi). */
export async function recordGaveUp(
  key: string,
  dedupeKey: string,
  spec: Partial<FireSpec>,
  error: string,
): Promise<void> {
  try {
    await insertFiring(
      prisma,
      key,
      dedupeKey,
      {
        dedupeKey,
        action: spec.action ?? 'NOTIFY',
        ...spec,
        data: { ...(spec.data ?? {}), error },
      },
      'FAILED',
      {
        runId: null,
        reason: 'GAVE_UP',
        now: clock.now(),
        attempts: MAX_FIRING_ATTEMPTS,
        failure: true,
      },
    );
    await touchRule(key, { ok: false, affected: 0, error });
  } catch (err) {
    logger.error({ err, key, dedupeKey }, 'automation: GAVE_UP yozilmadi');
  }
}
