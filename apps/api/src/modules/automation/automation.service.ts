import {
  AUTOMATION_RULES,
  type AutomationFiringsQuery,
  type AutomationRulePatchBody,
  type AutomationRunsQuery,
  type RuleHealth,
  type SettingKey,
} from '@azauto/shared';
import { metaOf, type Actor } from '../../lib/actor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { integrationsMode } from '../../config/env.js';
import { AppError, validationError } from '../../lib/errors.js';
import { getAiProvider } from '../../lib/ai.js';
import { afterCommit, type Prisma, prisma, transaction } from '../../lib/prisma.js';
import { emitTo, rooms } from '../../lib/socket.js';
import { redis } from '../../lib/redis.js';
import { sms } from '../../lib/sms.js';
import { addDays, zonedTimeToUtc, localDate } from '../../lib/time.js';
import { uuidv7 } from '../../lib/uuid.js';
import { writeAudit } from '../audit/audit.service.js';
import { isChannelConnected } from '../conversations/send.service.js';
import { isExternalNotifierRegistered } from '../notifications/external.js';
import { getStageByRole } from '../pipeline/pipeline.service.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { nextRunAt, queueCounts, ruleQueueName } from './engine/queues.js';
import { getNamedQueue } from '../../lib/queue.js';
import { getRule, listRules, type RuleDefinition } from './engine/registry.js';
import { isRunLocked, previewRule } from './engine/runner.js';
import { clock, ensureRuleRows } from './engine/state.js';

/** Admin paneli (6.7) va 6.8 API servislari. */

const PANEL_CACHE_KEY = 'auto:rules:panel';
const PANEL_TTL_SEC = 30;
const MESSAGING = ['TELEGRAM', 'TELEGRAM_BUSINESS', 'INSTAGRAM', 'MESSENGER', 'WHATSAPP'] as const;

type RuleRow = Awaited<ReturnType<typeof prisma.automationRule.findMany>>[number];

interface Last24h {
  done: number;
  skipped: number;
  failed: number;
  dryRun: number;
  skipReasons: Record<string, number>;
}

function requireRule(key: string): RuleDefinition<unknown> {
  const def = getRule(key);
  if (!def) throw new AppError('AUTOMATION_RULE_NOT_FOUND');
  return def;
}

async function last24h(keys: string[]): Promise<Map<string, Last24h>> {
  const since = new Date(clock.now().getTime() - 86_400_000);
  const rows = await prisma.$queryRaw<
    Array<{ ruleKey: string; status: string; reason: string | null; n: number }>
  >`
    SELECT "ruleKey", status::text AS status, reason, count(*)::int AS n FROM "RuleFiring"
    WHERE "ruleKey" = ANY(${keys}::text[]) AND "firedAt" >= ${since}
    GROUP BY "ruleKey", status, reason`;
  const out = new Map<string, Last24h>();
  for (const k of keys) out.set(k, { done: 0, skipped: 0, failed: 0, dryRun: 0, skipReasons: {} });
  for (const r of rows) {
    const x = out.get(r.ruleKey)!;
    if (r.status === 'DONE' || r.status === 'BUFFERED') x.done += r.n;
    else if (r.status === 'FAILED') x.failed += r.n;
    else if (r.status === 'DRY_RUN') x.dryRun += r.n;
    else if (r.status === 'SKIPPED') {
      x.skipped += r.n;
      const reason = r.reason ?? 'SKIPPED';
      x.skipReasons[reason] = (x.skipReasons[reason] ?? 0) + r.n;
    }
  }
  return out;
}

interface Env {
  ai: boolean;
  sms: boolean;
  messaging: boolean;
  telegram: boolean;
}

async function environment(): Promise<Env> {
  const ai = getAiProvider() !== null;
  const smsOk = await sms.isConnected().catch(() => false);
  let messaging = false;
  for (const ch of MESSAGING) {
    if (await isChannelConnected(ch).catch(() => false)) {
      messaging = true;
      break;
    }
  }
  return { ai, sms: smsOk, messaging, telegram: isExternalNotifierRegistered() };
}

async function oldestWaitingAgeMs(key: string): Promise<number> {
  const jobs = await getNamedQueue(ruleQueueName(key)).getWaiting(0, 0);
  const j = jobs[0];
  return j ? clock.now().getTime() - j.timestamp : 0;
}

async function buildRow(
  def: RuleDefinition<unknown>,
  row: RuleRow | undefined,
  env: Env,
  l24: Last24h,
) {
  const now = clock.now();
  const enabled = def.canDisable === false || !!row?.enabled;
  const blockedBy: string[] = [];
  for (const r of def.requires ?? []) {
    if (r === 'AI' && !env.ai) blockedBy.push('AI_NOT_CONNECTED');
    if (r === 'SMS' && !env.sms) blockedBy.push('SMS_NOT_CONNECTED');
    if (r === 'MESSAGING_CHANNEL' && !env.messaging) blockedBy.push('NO_MESSAGING_CHANNEL');
    if (r === 'TELEGRAM_BOT' && !env.telegram) blockedBy.push('TELEGRAM_NOT_CONNECTED');
  }
  const suspended = !!row?.suspendedUntil && row.suspendedUntil > now;
  if (suspended) blockedBy.push('SUSPENDED');
  const warnings: Array<Record<string, unknown>> = [];
  for (const sr of def.stageRoles ?? []) {
    if (!(await getStageByRole(sr.segment, sr.role))) {
      warnings.push({ code: 'STAGE_ROLE_MISSING', segment: sr.segment, role: sr.role });
    }
  }
  const queue = await queueCounts(def.key);
  if (queue.waiting > 100 && (await oldestWaitingAgeMs(def.key)) > 10 * 60_000) {
    warnings.push({ code: 'QUEUE_BACKLOG', waiting: queue.waiting });
  }
  const every = def.schedule?.every;
  if (enabled && every && row?.lastRunAt && row.lastRunAt.getTime() < now.getTime() - 3 * every) {
    warnings.push({ code: 'SCHEDULE_STALE' });
  }
  let health: RuleHealth = 'OK';
  const requiresUnmet = blockedBy.some((b) => b !== 'SUSPENDED');
  if (!enabled || requiresUnmet) health = 'INACTIVE';
  else if ((row?.consecutiveFailures ?? 0) >= 3 || suspended) health = 'ERROR';
  else if (warnings.length) health = 'WARN';
  return {
    key: def.key,
    group: def.group,
    segments: def.segments,
    mechanism: def.mechanism,
    enabled,
    enabledAt: row?.enabledAt ?? null,
    dryRun: row?.dryRun ?? false,
    canDisable: def.canDisable !== false,
    version: row?.version ?? 0,
    health,
    blockedBy,
    warnings,
    lastRunAt: row?.lastRunAt ?? null,
    lastRunStatus: row?.lastRunStatus ?? null,
    lastSuccessAt: row?.lastSuccessAt ?? null,
    lastAffected: row?.lastAffected ?? 0,
    lastError: row?.lastError ?? null,
    lastErrorAt: row?.lastErrorAt ?? null,
    consecutiveFailures: row?.consecutiveFailures ?? 0,
    suspendedUntil: row?.suspendedUntil ?? null,
    suspendReason: row?.suspendReason ?? null,
    last24h: l24,
    queue,
    nextRunAt: def.schedule && enabled ? await nextRunAt(def.key) : null,
  };
}

/** `GET /automation/rules` (6.7): 30 soniya Redis keshi. */
export async function listRulesPanel() {
  const cached = await redis.get(PANEL_CACHE_KEY);
  if (cached) return JSON.parse(cached) as unknown;
  const defs = listRules();
  await ensureRuleRows(defs);
  const rows = new Map((await prisma.automationRule.findMany()).map((r) => [r.key, r] as const));
  const [env, l24] = await Promise.all([environment(), last24h(defs.map((d) => d.key))]);
  const items = [];
  for (const def of defs)
    items.push(await buildRow(def, rows.get(def.key), env, l24.get(def.key)!));
  const out = { items, integrationsMode: integrationsMode() };
  await redis.set(PANEL_CACHE_KEY, JSON.stringify(out), 'EX', PANEL_TTL_SEC);
  return out;
}

export async function invalidatePanel(): Promise<void> {
  await redis.del(PANEL_CACHE_KEY);
}

async function paramsOf(def: RuleDefinition<unknown>): Promise<Record<string, unknown>> {
  const key = (AUTOMATION_RULES as Record<string, { params: string | null }>)[def.key]?.params;
  if (!key) return {};
  return { [key]: await getSetting(key as SettingKey) };
}

/** `GET /automation/rules/:key`: qator + parametrlar + oxirgi o'tishlar va harakatlar. */
export async function getRuleDetail(key: string) {
  const def = requireRule(key);
  await ensureRuleRows([def]);
  const row = (await prisma.automationRule.findUnique({ where: { key } })) ?? undefined;
  const [env, l24] = await Promise.all([environment(), last24h([key])]);
  const base = await buildRow(def, row, env, l24.get(key)!);
  const [runs, firings] = await Promise.all([
    prisma.ruleRun.findMany({ where: { ruleKey: key }, orderBy: { id: 'desc' }, take: 50 }),
    prisma.ruleFiring.findMany({ where: { ruleKey: key }, orderBy: { id: 'desc' }, take: 50 }),
  ]);
  return { ...base, params: await paramsOf(def), runs, firings };
}

/**
 * 6.12 (`automation.formSms`): forma SMS yoqilganda `sms.templates.formDay` va `formNight` bo'sh
 * bo'lmasligi shart (SMS xizmatida tasdiqlangan shablon; har kompaniya o'zi kiritadi).
 */
async function assertCanEnable(key: string): Promise<void> {
  if (key !== 'form_sms') return;
  const t = await getSetting('sms.templates');
  const fields: Record<string, string[]> = {};
  if (!t.formDay.trim()) fields['sms.templates.formDay'] = ['REQUIRED'];
  if (!t.formNight.trim()) fields['sms.templates.formNight'] = ['REQUIRED'];
  if (Object.keys(fields).length) throw validationError(fields);
}

/** `PATCH /automation/rules/:key` (6.8): optimistik `version`, `enabledAt` atomik. */
export async function patchRule(actor: Actor, key: string, body: AutomationRulePatchBody) {
  const def = requireRule(key);
  await ensureRuleRows([def]);
  if (def.canDisable === false && body.enabled === false) {
    throw new AppError('AUTOMATION_RULE_LOCKED');
  }
  const now = clock.now();
  const updated = await transaction(async (tx) => {
    const before = await tx.automationRule.findUnique({ where: { key } });
    if (!before) throw new AppError('AUTOMATION_RULE_NOT_FOUND');
    const turnOn = body.enabled === true && !before.enabled;
    if (turnOn) await assertCanEnable(key);
    const res = await tx.automationRule.updateMany({
      where: { key, version: body.version },
      data: {
        ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
        ...(turnOn ? { enabledAt: now } : {}),
        ...(body.dryRun !== undefined ? { dryRun: body.dryRun } : {}),
        ...(body.enabled === true ? { consecutiveFailures: 0, suspendedUntil: null } : {}),
        updatedById: actor.userId,
        version: { increment: 1 },
      },
    });
    if (!res.count) throw new AppError('CONFLICT');
    const after = await tx.automationRule.findUniqueOrThrow({ where: { key } });
    await writeAudit(tx, metaOf(actor), {
      action: 'automation.rule_update',
      entityType: 'AutomationRule',
      entityId: null,
      before: { key, enabled: before.enabled, dryRun: before.dryRun },
      after: { key, enabled: after.enabled, dryRun: after.dryRun },
    });
    const payload = { key, enabled: after.enabled, dryRun: after.dryRun, actorId: actor.userId };
    // 6.9.1: rejalovchi (domen hodisasi) va `admins` xonasi (panel boshqa admin oynasida yangilansin).
    afterCommit(tx, () => emitTo(rooms.admins, 'automation.rule_changed', payload));
    await domainEvents.emit('automation.rule_changed', payload, { tx });
    return after;
  });
  await invalidatePanel();
  return getRuleDetail(updated.key);
}

/** Qo'lda ishga tushirib bo'ladimi (6.8): SWEEP/DUE_SCAN/CRON va `manualRun` bor qoidalar. */
function runnable(def: RuleDefinition<unknown>): boolean {
  return (
    !!def.run && (def.mechanism !== 'EVENT' && def.mechanism !== 'DELAYED' ? true : !!def.manualRun)
  );
}

/** `POST /automation/rules/:key/run`: `202 { runId }`; ish worker'da (`manual` job). */
export async function runRuleManually(actor: Actor, key: string): Promise<{ runId: string }> {
  const def = requireRule(key);
  if (!runnable(def)) throw new AppError('AUTOMATION_RULE_NOT_RUNNABLE');
  if (await isRunLocked(key)) throw new AppError('AUTOMATION_RUN_IN_PROGRESS');
  const q = getNamedQueue(ruleQueueName(key));
  const jobId = `${key}.manual`;
  const existing = await q.getJob(jobId);
  if (existing && !(await existing.isCompleted()) && !(await existing.isFailed())) {
    throw new AppError('AUTOMATION_RUN_IN_PROGRESS');
  }
  if (existing) await existing.remove().catch(() => undefined);
  const runId = uuidv7();
  await q.add(
    'manual',
    { runId, actorId: actor.userId },
    { jobId, attempts: 1, removeOnComplete: true, removeOnFail: { age: 86_400 } },
  );
  return { runId };
}

/** `POST /automation/rules/:key/preview` (6.4.9-3): hech narsa yozmaydi. */
export async function previewRulePanel(key: string) {
  const def = requireRule(key);
  if (!def.run) return { items: [], total: 0 };
  return previewRule(def);
}

async function dayRange(date: string | undefined): Promise<{ from: Date; to: Date }> {
  const tz = await getCompanyTimezone();
  const day = date ?? localDate(clock.now(), tz);
  return {
    from: zonedTimeToUtc(day, '00:00', tz),
    to: zonedTimeToUtc(addDays(day, 1), '00:00', tz),
  };
}

/** `GET /automation/rules/:key/stats?date=` (forma SMS kunlik hisobi). */
export async function ruleStats(key: string, date?: string) {
  requireRule(key);
  const { from, to } = await dayRange(date);
  const rows = await prisma.$queryRaw<Array<{ status: string; reason: string | null; n: number }>>`
    SELECT status::text AS status, reason, count(*)::int AS n FROM "RuleFiring"
    WHERE "ruleKey" = ${key} AND "firedAt" >= ${from} AND "firedAt" < ${to}
      AND "dedupeKey" NOT LIKE 'dry.%'
    GROUP BY status, reason`;
  const out = { done: 0, skipped: 0, failed: 0, byReason: {} as Record<string, number> };
  for (const r of rows) {
    if (r.status === 'DONE' || r.status === 'BUFFERED') out.done += r.n;
    else if (r.status === 'SKIPPED') out.skipped += r.n;
    else if (r.status === 'FAILED') out.failed += r.n;
    if (r.reason) out.byReason[r.reason] = (out.byReason[r.reason] ?? 0) + r.n;
  }
  return out;
}

/** Kursorli ro'yxat (`id` — uuid7, kamayish tartibida). */
export async function listRuns(q: AutomationRunsQuery) {
  const where: Prisma.RuleRunWhereInput = {
    ...(q.ruleKey ? { ruleKey: q.ruleKey } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.from || q.to
      ? { startedAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lt: q.to } : {}) } }
      : {}),
    ...(q.cursor ? { id: { lt: q.cursor } } : {}),
  };
  const items = await prisma.ruleRun.findMany({
    where,
    orderBy: { id: 'desc' },
    take: q.limit + 1,
  });
  const more = items.length > q.limit;
  const page = more ? items.slice(0, q.limit) : items;
  return { items: page, nextCursor: more ? page[page.length - 1]!.id : null };
}

export async function listFirings(q: AutomationFiringsQuery) {
  const where: Prisma.RuleFiringWhereInput = {
    ...(q.ruleKey ? { ruleKey: q.ruleKey } : {}),
    ...(q.clientId ? { clientId: q.clientId } : {}),
    ...(q.dealId ? { dealId: q.dealId } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.from || q.to
      ? { firedAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lt: q.to } : {}) } }
      : {}),
    ...(q.cursor ? { id: { lt: q.cursor } } : {}),
  };
  const items = await prisma.ruleFiring.findMany({
    where,
    orderBy: { id: 'desc' },
    take: q.limit + 1,
  });
  const more = items.length > q.limit;
  const page = more ? items.slice(0, q.limit) : items;
  return { items: page, nextCursor: more ? page[page.length - 1]!.id : null };
}

/** `GET /clients/:id/automation`: mijoz bo'yicha harakatlar (oxirgi 50) va faol zanjir. */
export async function clientAutomation(actor: Actor, clientId: string) {
  const c = await prisma.client.findFirst({
    where: { id: clientId, segment: actor.segment },
    select: { id: true },
  });
  if (!c) throw new AppError('CLIENT_NOT_FOUND');
  const [firings, chain] = await Promise.all([
    prisma.ruleFiring.findMany({ where: { clientId }, orderBy: { id: 'desc' }, take: 50 }),
    prisma.followUpChain.findFirst({
      where: { clientId, status: { in: ['ACTIVE', 'WAITING'] } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  return { firings, chain };
}

/**
 * `GET /automation/follow-up-chains?dealIds=` (F.8.2): doska kartochkasidagi zanjir qadami.
 * Faqat ko'ra oladigan murojaatlar (1.5: joriy segment), faol zanjirlar.
 */
export async function followUpChains(actor: Actor, dealIds: string[]) {
  const visible = await prisma.deal.findMany({
    where: { id: { in: dealIds }, segment: actor.segment, client: { deletedAt: null } },
    select: { id: true },
  });
  if (!visible.length) return { items: [] };
  const chains = await prisma.followUpChain.findMany({
    where: { dealId: { in: visible.map((d) => d.id) }, status: { in: ['ACTIVE', 'WAITING'] } },
    select: { dealId: true, status: true, step: true, nextStepAt: true },
  });
  return { items: chains };
}
