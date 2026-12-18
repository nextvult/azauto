import { integrationsMode } from '../../../config/env.js';
import type { AiActor, AiProvider, AiTask } from '../../../lib/ai.js';
import { isUserActor } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { consumeHourlyLimit, type HourlyLimitResult } from '../../../lib/hourlyLimit.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { getSetting } from '../../settings/settings.service.js';
import { findActiveByKind, loadSecrets, setStatus } from '../core/integrations.service.js';
import {
  AiCallError,
  claudeBackend,
  ZERO_USAGE,
  type AiBackend,
  type AiUsageTokens,
  type BackendRequest,
  type ContentBlock,
} from './claude.js';
import { AI_TASK_OUTPUTS, jsonSchemaOf, TASK_INSTRUCTIONS } from './tasks.js';

/**
 * `AiProvider` amalga oshirishi (9.12): model va `effort` sozlamadan, soatlik limitlar,
 * oylik byudjet, chiqishni Zod bilan tekshirish, `AiUsage` (token, narx, holat).
 * `live` — Claude; `sandbox` — `FakeAiBackend` (tarmoqsiz); `off` — `getAiProvider()` `null`.
 * «Ulangan» — `AI_CLAUDE` ulanishi bor va o'chirilmagan (sandbox'da ham).
 */

export type AiRunCtx = Parameters<AiProvider['run']>[2];

/** Sandbox javoblari (sxemaga mos). Testlar `fakeAi.handler` bilan almashtiradi. */
export const fakeAi: {
  handler: ((task: AiTask, input: unknown, req: BackendRequest) => unknown) | null;
  calls: Array<{ task: AiTask; model: string }>;
} = { handler: null, calls: [] };

function fakeData(task: AiTask): unknown {
  switch (task) {
    case 'REPLY_SUGGEST':
      return { text: 'Assalomu alaykum! Hozir aniqlab beraman.' };
    case 'CHAT_SUMMARY':
      return { wish: '—', agreement: '—', nextStep: '—' };
    case 'EXTRACT_CLIENT_INFO':
      return { name: null, phone: null, phones: [], region: null, vehicle: null, partNeeded: null };
    case 'RECEIPT_READ':
      return {
        isReceipt: false,
        amount: null,
        currency: null,
        date: null,
        from: null,
        to: null,
        cardLast4: null,
        service: null,
        success: null,
      };
    case 'WHOLESALE_LIST_PARSE':
      return { lines: [] };
    case 'STAGE_SIGNALS':
      return { vehicleIdentified: false, priceGiven: false };
    case 'TASK_SUGGEST':
      return { needed: false, text: null, dueAt: null };
    case 'CALL_SUMMARY':
      return { summary: '—', vehicle: null, region: null };
    case 'CALL_COACH':
      return { score: 70, summary: '—', strengths: [], mistakes: [], advice: '—' };
    case 'COACH_MONTHLY_MISTAKES':
      return { items: [] };
    default:
      return { text: '—' };
  }
}

const seen = new Set<string>();
function fakeBackend(input: unknown, task: AiTask): AiBackend {
  return {
    call(req) {
      fakeAi.calls.push({ task, model: req.model });
      const key = `${req.model}:${req.system.join('|')}`;
      const hit = seen.has(key);
      seen.add(key);
      const data = fakeAi.handler ? fakeAi.handler(task, input, req) : fakeData(task);
      const usage: AiUsageTokens = {
        input: 50,
        output: 20,
        cacheRead: hit ? 500 : 0,
        cacheWrite: hit ? 0 : 500,
      };
      if (data instanceof AiCallError) return Promise.reject(data);
      return Promise.resolve({ data, model: req.model, usage });
    },
  };
}

// --- Yordamchilar ---

export async function aiIntegration() {
  return findActiveByKind('AI_CLAUDE');
}

const userIdOf = (actor: AiActor): string | null =>
  'type' in actor
    ? actor.type === 'USER'
      ? actor.userId
      : (actor.userId ?? null)
    : isUserActor(actor)
      ? actor.userId
      : null;
const isPerson = (actor: AiActor) => !('type' in actor) || actor.type === 'USER';

export function costOf(
  pricing: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }>,
  model: string,
  u: AiUsageTokens,
): number {
  const p = pricing[model];
  if (!p) return 0;
  return (
    (u.input * p.input +
      u.output * p.output +
      u.cacheRead * p.cacheRead +
      u.cacheWrite * p.cacheWrite) /
    1_000_000
  );
}

const monthStart = (now = new Date()) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

export async function monthSpendUsd(now = new Date()): Promise<number> {
  const r = await prisma.aiUsage.aggregate({
    _sum: { costUsd: true },
    where: { createdAt: { gte: monthStart(now) } },
  });
  return Number(r._sum.costUsd ?? 0);
}

async function recordUsage(input: {
  task: AiTask;
  model: string;
  actor: AiActor;
  clientId?: string | undefined;
  usage: AiUsageTokens;
  started: number;
  status: 'OK' | 'ERROR' | 'REFUSED';
  errorCode?: string;
}): Promise<string> {
  const pricing = await getSetting('ai.pricing');
  const row = await prisma.aiUsage.create({
    data: {
      task: input.task,
      model: input.model,
      userId: userIdOf(input.actor),
      clientId: input.clientId ?? null,
      inputTokens: input.usage.input,
      outputTokens: input.usage.output,
      cacheReadTokens: input.usage.cacheRead,
      cacheWriteTokens: input.usage.cacheWrite,
      costUsd: costOf(pricing, input.model, input.usage).toFixed(6),
      durationMs: Date.now() - input.started,
      status: input.status,
      errorCode: input.errorCode ?? null,
    },
    select: { id: true },
  });
  return row.id;
}

/** Kirishni Claude kontent bloklariga: `_attachments` → rasm/PDF, qolgani JSON matn. */
export function contentOf(input: unknown): ContentBlock[] {
  const obj = (
    input && typeof input === 'object'
      ? { ...(input as Record<string, unknown>) }
      : { value: input }
  ) as Record<string, unknown>;
  const atts = Array.isArray(obj._attachments)
    ? (obj._attachments as Array<{ mime: string; data: string }>)
    : [];
  delete obj._attachments;
  const blocks: ContentBlock[] = atts.map((a) =>
    a.mime === 'application/pdf'
      ? {
          type: 'document',
          source: { type: 'base64', media_type: 'application/pdf', data: a.data },
        }
      : { type: 'image', source: { type: 'base64', media_type: a.mime, data: a.data } },
  );
  blocks.push({ type: 'text', text: JSON.stringify(obj) });
  return blocks;
}

async function backendFor(input: unknown, task: AiTask): Promise<AiBackend> {
  if (integrationsMode() !== 'live') return fakeBackend(input, task);
  const row = await aiIntegration();
  const key = row ? (await loadSecrets(row.id)).apiKey : undefined;
  if (!key) throw new AppError('AI_NOT_CONNECTED');
  return claudeBackend(key);
}

async function onKeyError(code: string) {
  if (code !== 'AI_KEY_INVALID' && code !== 'AI_NO_CREDIT') return;
  const row = await aiIntegration();
  if (row) await setStatus(row.id, 'ERROR', { code }).catch(() => undefined);
}

// --- Provayder ---

export const aiProvider: AiProvider = {
  async isEnabled(task) {
    if (integrationsMode() === 'off') return false;
    const row = await aiIntegration();
    if (!row) return false;
    if (task === 'RECEIPT_READ') return (await getSetting('ai.receipts')).enabled;
    return true;
  },

  async run(task, input, ctx) {
    const row = await aiIntegration();
    if (!row || integrationsMode() === 'off') throw new AppError('AI_NOT_CONNECTED');
    const [tasks, models, limits, budget, prompts, companyInfo] = await Promise.all([
      getSetting('ai.tasks'),
      getSetting('ai.models'),
      getSetting('ai.limits'),
      getSetting('ai.monthlyBudgetUsd'),
      getSetting('ai.prompts'),
      getSetting('ai.companyInfo'),
    ]);
    const cfg = tasks[task] ?? { model: 'fast' as const, effort: 'low' as const };
    const model = models[cfg.model];
    const person = isPerson(ctx.actor);
    const userId = userIdOf(ctx.actor);

    // Limitlar (9.12.4): xodim — soatlik; fon — tizim limiti va oylik byudjet.
    let slot: HourlyLimitResult | null = null;
    if (person && userId) {
      const max = limits.perUserHourly[task] ?? 0;
      if (max > 0) {
        slot = await consumeHourlyLimit(`ai-${task}`, userId, max);
        if (!slot.ok) {
          throw new AppError('AI_RATE_LIMITED', {
            headers: { 'Retry-After': String(slot.retryAfterSec) },
            details: { retryAfterSec: slot.retryAfterSec, limit: slot.limit },
          });
        }
      }
    } else {
      if (budget !== null && (await monthSpendUsd()) >= budget)
        throw new AppError('AI_BUDGET_EXCEEDED');
      const max = limits.systemHourly[task] ?? 0;
      if (max > 0) {
        slot = await consumeHourlyLimit(`ai-sys-${task}`, 'system', max);
        if (!slot.ok) {
          throw new AppError('AI_RATE_LIMITED', {
            details: { retryAfterSec: slot.retryAfterSec, system: true },
          });
        }
      }
    }

    const rules = [TASK_INSTRUCTIONS[task], prompts.rules ?? ''];
    if (ctx.segment === 'WHOLESALE' && prompts.wholesaleTone) rules.push(prompts.wholesaleTone);
    if (task === 'CALL_COACH' && prompts.coachCriteria) rules.push(prompts.coachCriteria);
    const req: BackendRequest = {
      model,
      role: cfg.model,
      effort: cfg.effort,
      system: [rules.filter(Boolean).join('\n\n'), companyInfo],
      content: contentOf(input),
      schema: jsonSchemaOf(task),
      timeoutMs: ctx.priority === 'BACKGROUND' ? 120_000 : 30_000,
    };
    const started = Date.now();
    const base = { task, actor: ctx.actor, clientId: ctx.clientId, started };
    let result;
    try {
      result = await (await backendFor(input, task)).call(req);
    } catch (err) {
      await slot?.release();
      const code = err instanceof AppError ? err.code : 'AI_UNAVAILABLE';
      const usage = err instanceof AiCallError ? (err.usage ?? ZERO_USAGE) : ZERO_USAGE;
      await recordUsage({
        ...base,
        model,
        usage,
        status: code === 'AI_REFUSED' ? 'REFUSED' : 'ERROR',
        errorCode: code,
      });
      await onKeyError(code);
      if (!(err instanceof AppError)) logger.warn({ err, task }, 'AI chaqiruvi xato');
      throw err instanceof AppError ? err : new AppError('AI_UNAVAILABLE');
    }
    const parsed = AI_TASK_OUTPUTS[task].safeParse(result.data);
    if (!parsed.success) {
      await recordUsage({
        ...base,
        model: result.model,
        usage: result.usage,
        status: 'ERROR',
        errorCode: 'AI_BAD_RESPONSE',
      });
      throw new AppError('AI_BAD_RESPONSE');
    }
    const usageId = await recordUsage({
      ...base,
      model: result.model,
      usage: result.usage,
      status: 'OK',
    });
    return { data: parsed.data as never, usageId, model: result.model };
  },
};
