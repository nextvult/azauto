import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { integrationsMode, isTest } from '../../../config/env.js';
import { registerAiProvider } from '../../../lib/ai.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma, transaction } from '../../../lib/prisma.js';
import { getQueue, QUEUES } from '../../../lib/queue.js';
import { registerHealthCheck } from '../../../lib/registries.js';
import { actorOf } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { registerMessageAssistant } from '../../conversations/hooks.js';
import { registerOrderListParser, type OrderListParser } from '../../sales/wholesale.service.js';
import { getSetting } from '../../settings/settings.service.js';
import { externalAllowed } from '../core/http.js';
import {
  createIntegration,
  getIntegration,
  invalidateIntegration,
  loadSecrets,
  setStatus,
  toView,
  writeSecrets,
} from '../core/integrations.service.js';
import {
  registerDisconnector,
  registerIntegrationJob,
  registerVerifier,
} from '../core/registry.js';
import { backfillReceipts, messageAssistant, orderListParser, readReceipt } from './assistant.js';
import { AiCallError, testClaudeKey } from './claude.js';
import { aiIntegration, aiProvider, monthSpendUsd } from './provider.js';

/**
 * AI provayder (Claude, 9.12) va `registerMessageAssistant`, `registerOrderListParser`,
 * chek o'qish (9.12.7).
 * - `aiAdminRouter` → `/api/v1/integrations` (`/ai`, `/ai/status`, `/ai/test`).
 */
export const aiAdminRouter = Router();
const h = (fn: RequestHandler): RequestHandler => fn;
const manage = requirePermission('integrations.manage');

const connectReq = { body: z.object({ apiKey: z.string().trim().min(1).max(500) }).strict() };

export async function enqueueReceipt(messageId: string, delay = 2_000) {
  await getQueue(QUEUES.integrations).add(
    'ai.receipts',
    { messageId },
    {
      jobId: `ai-receipt-${messageId}`,
      delay,
      attempts: 6,
      backoff: { type: 'exponential', delay: 5_000 },
    },
  );
}

aiAdminRouter.post(
  '/ai',
  manage,
  validate(connectReq),
  h(async (req, res) => {
    const { body } = validated(req, connectReq);
    if (!body.apiKey.startsWith('sk-ant-')) throw new AppError('AI_KEY_FORMAT');
    const actor = actorOf(req);
    const existing = await aiIntegration();
    let id: string;
    if (existing) {
      id = existing.id;
      await transaction(async (tx) => {
        const row = await getIntegration(id, tx);
        await writeSecrets(tx, row, { apiKey: body.apiKey }, actor);
      });
      await invalidateIntegration(id);
      await setStatus(id, 'CONNECTED');
    } else {
      id = (
        await createIntegration(
          {
            kind: 'AI_CLAUDE',
            name: 'Claude',
            status: 'CONNECTED',
            secrets: { apiKey: body.apiKey },
          },
          actor,
        )
      ).id;
    }
    await syncAiRegistration();
    await backfillReceipts((mid) => enqueueReceipt(mid, 0));
    res.status(201).json({ integration: toView(await getIntegration(id)) });
  }),
);

aiAdminRouter.get(
  '/ai/status',
  manage,
  h(async (_req, res) => {
    const row = await aiIntegration();
    const since = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const byTask = await prisma.aiUsage.groupBy({
      by: ['task'],
      where: { createdAt: { gte: since } },
      _count: { _all: true },
      _sum: { costUsd: true },
    });
    const lastError = await prisma.aiUsage.findFirst({
      where: { status: { not: 'OK' } },
      orderBy: { createdAt: 'desc' },
      select: { errorCode: true, createdAt: true, task: true },
    });
    res.json({
      connected: !!row,
      status: row?.status ?? null,
      models: await getSetting('ai.models'),
      budgetUsd: await getSetting('ai.monthlyBudgetUsd'),
      month: {
        requests: byTask.reduce((n, t) => n + t._count._all, 0),
        costUsd: Number((await monthSpendUsd()).toFixed(6)),
        byTask: byTask.map((t) => ({
          task: t.task,
          requests: t._count._all,
          costUsd: Number(t._sum.costUsd ?? 0),
        })),
      },
      lastError: row?.lastErrorCode
        ? { code: row.lastErrorCode, at: row.lastErrorAt }
        : lastError
          ? { code: lastError.errorCode, at: lastError.createdAt, task: lastError.task }
          : null,
    });
  }),
);

async function testKey(): Promise<{ ok: true; sandbox?: true } | { ok: false; code: string }> {
  const row = await aiIntegration();
  if (!row) throw new AppError('AI_NOT_CONNECTED');
  const key = (await loadSecrets(row.id)).apiKey;
  if (!key) throw new AppError('AI_NOT_CONNECTED');
  if (!externalAllowed()) return { ok: true, sandbox: true };
  try {
    await testClaudeKey(key, (await getSetting('ai.models')).main);
    if (row.status !== 'CONNECTED') await setStatus(row.id, 'CONNECTED');
    return { ok: true };
  } catch (err) {
    const code = err instanceof AiCallError ? err.code : 'AI_UNAVAILABLE';
    if (code === 'AI_KEY_INVALID' || code === 'AI_NO_CREDIT')
      await setStatus(row.id, 'ERROR', { code });
    return { ok: false, code };
  }
}

aiAdminRouter.post(
  '/ai/test',
  manage,
  h(async (_req, res) => {
    res.json(await testKey());
  }),
);

/**
 * Registrlar faqat AI ulangan bo'lsa to'ldiriladi: iste'molchilar (2, 4, 6-modul)
 * `getAiProvider() !== null` ni «ulangan» deb biladi. Ishga tushganda, ulash/uzishda va
 * (test bo'lmagan muhitda) har daqiqada sinxronlanadi — api va worker alohida jarayon.
 * `onlyEnable` — ishga tushishda boshqa ro'yxatga olishni (testdagi soxta provayder) o'chirmaslik.
 */
export async function syncAiRegistration(o: { onlyEnable?: boolean } = {}): Promise<boolean> {
  const on = integrationsMode() !== 'off' && !!(await aiIntegration());
  if (!on && o.onlyEnable) return false;
  registerAiProvider(on ? aiProvider : null);
  registerMessageAssistant(on ? messageAssistant : null);
  registerOrderListParser((on ? orderListParser : null) as OrderListParser);
  return on;
}

let registered = false;

export function registerAi(): void {
  if (registered) return;
  registered = true;
  registerVerifier('AI_CLAUDE', async () => {
    const r = await testKey();
    return r.ok
      ? { ok: true, ...(r.sandbox ? { details: { sandbox: true } } : {}) }
      : { ok: false, code: r.code };
  });
  registerIntegrationJob({
    name: 'ai.receipts',
    attempts: 6,
    handler: async (data) => ({ result: await readReceipt(String(data.messageId)) }),
  });
  domainEvents.on(
    'message.received',
    async (e) => {
      if (e.kind !== 'MESSAGE' || (e.type !== 'IMAGE' && e.type !== 'FILE')) return;
      if (!(await aiProvider.isEnabled('RECEIPT_READ'))) return;
      await enqueueReceipt(e.messageId);
    },
    { id: 'ai.receipts.enqueue', mode: 'async' },
  );
  registerHealthCheck({
    key: 'ai.credit',
    group: 'billing',
    external: true,
    ignorable: false,
    async run() {
      const row = await aiIntegration();
      if (!row) return { status: 'OFF', code: 'NOT_CONNECTED' };
      if (
        row.status === 'ERROR' &&
        (row.lastErrorCode === 'AI_NO_CREDIT' || row.lastErrorCode === 'AI_KEY_INVALID')
      )
        return { status: 'CRIT', code: row.lastErrorCode };
      const budget = await getSetting('ai.monthlyBudgetUsd');
      if (budget !== null && budget > 0) {
        const spent = await monthSpendUsd();
        if (spent >= budget * 0.8)
          return {
            status: 'WARN',
            code: 'AI_BUDGET_80',
            params: { spentUsd: Number(spent.toFixed(2)), budgetUsd: budget },
          };
      }
      return { status: 'OK', code: 'OK' };
    },
  });
  registerDisconnector('AI_CLAUDE', () => {
    registerAiProvider(null);
    registerMessageAssistant(null);
    registerOrderListParser(null as unknown as OrderListParser);
    return Promise.resolve();
  });
  const sync = (onlyEnable: boolean) =>
    syncAiRegistration({ onlyEnable }).catch((err: unknown) =>
      logger.warn({ err }, 'AI registri sinxronlanmadi'),
    );
  void sync(true);
  if (!isTest) setInterval(() => void sync(false), 60_000).unref();
}
