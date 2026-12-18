import type { ServiceActor } from '../../../lib/actor.js';
import { logger } from '../../../lib/logger.js';
import { prisma, transaction } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import type { CheckResult } from '../../../lib/registries.js';
import { externalAllowed, HttpError } from '../core/http.js';
import {
  config,
  getIntegration,
  invalidateIntegration,
  listByKind,
  loadSecrets,
  writeSecrets,
} from '../core/integrations.service.js';
import { getMetaApp, graphCtxOf, type MetaChannelConfig } from './app.service.js';
import { graph, GraphError, type GraphCtx } from './graph.js';

/**
 * Meta ruxsatlari tekshiruvi (9.20.1, App Review dalili) va reklama akkauntlari holati (9.20.2).
 *
 * Foydalanuvchi darajasidagi so'rovlar (`/me/accounts`, `/me/businesses`, `/me/adaccounts`) uchun
 * token: `META_APP` ulanishining maxfiy `userToken` qiymati (Facebook bilan ulashda saqlanadi
 * yoki admin `PUT /integrations/:id/secrets { userToken }` bilan kiritadi), bo'lmasa WhatsApp
 * tizim foydalanuvchisi tokeni. Sahifa, Instagram, forma va WhatsApp raqami so'rovlari o'z
 * ulanishining tokeni bilan. `sandbox`/`off` da tarmoqqa chiqilmaydi (9.2.7).
 */

const SYSTEM: ServiceActor = { type: 'SYSTEM', ruleKey: 'meta.permissions' };

/** Facebook bilan ulashda olingan uzoq muddatli foydalanuvchi tokeni (`META_APP.secrets.userToken`). */
export async function rememberMetaUserToken(token: string): Promise<void> {
  const app = await getMetaApp();
  if (!app || !token) return;
  try {
    await transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Integration" WHERE id = ${app.id}::uuid FOR UPDATE`;
      await writeSecrets(tx, await getIntegration(app.id, tx), { userToken: token }, SYSTEM);
    });
    await invalidateIntegration(app.id);
  } catch (err) {
    // Ulash oqimi to'xtamasin: token keyin `PUT …/secrets` bilan ham kiritiladi.
    logger.warn({ err }, 'Meta foydalanuvchi tokeni saqlanmadi');
  }
}

/** Foydalanuvchi darajasidagi Graph konteksti yoki `null`. */
export async function metaUserCtx(): Promise<GraphCtx | null> {
  const app = await getMetaApp();
  if (app) {
    const s = await loadSecrets(app.id);
    if (s.userToken) return { token: s.userToken, appSecret: s.appSecret ?? null };
  }
  for (const wa of await listByKind('WHATSAPP')) {
    const s = await loadSecrets(wa.id);
    if (s.systemUserToken) {
      const appSecret = wa.parentId ? ((await loadSecrets(wa.parentId)).appSecret ?? null) : null;
      return { token: s.systemUserToken, appSecret };
    }
  }
  return null;
}

interface CheckTask {
  permission: string;
  objectId: string | null;
  run: () => Promise<unknown>;
}

async function channelCtx(integrationId: string): Promise<GraphCtx | null> {
  try {
    return (await graphCtxOf(integrationId)).ctx;
  } catch {
    return null;
  }
}

/** 9.20.1 jadvali: har ruxsat uchun bitta haqiqiy sinov so'rovi (ob'ekt bo'lsa). */
async function buildTasks(): Promise<CheckTask[]> {
  const tasks: CheckTask[] = [];
  const user = await metaUserCtx();
  if (user) {
    tasks.push(
      {
        permission: 'pages_show_list',
        objectId: null,
        run: () => graph('GET', 'me/accounts', user, { query: { limit: 1 } }),
      },
      {
        permission: 'business_management',
        objectId: null,
        run: () => graph('GET', 'me/businesses', user, { query: { limit: 1 } }),
      },
      {
        permission: 'ads_read',
        objectId: null,
        run: () =>
          graph('GET', 'me/adaccounts', user, { query: { fields: 'account_status', limit: 1 } }),
      },
    );
  }

  // Sahifalar: `FACEBOOK_PAGE` va sahifa tokenli Instagram akkauntlarining sahifasi.
  const pages = new Map<string, string>();
  for (const p of await listByKind('FACEBOOK_PAGE')) {
    if (p.externalId && p.status !== 'DISABLED') pages.set(p.externalId, p.id);
  }
  const igs = (await listByKind('INSTAGRAM_ACCOUNT')).filter((r) => r.status !== 'DISABLED');
  for (const ig of igs) {
    const cfg = config<MetaChannelConfig>(ig);
    if (cfg.tokenType === 'PAGE' && cfg.pageId && !pages.has(cfg.pageId))
      pages.set(cfg.pageId, ig.id);
  }
  for (const [pageId, integrationId] of pages) {
    const ctx = await channelCtx(integrationId);
    if (!ctx) continue;
    tasks.push(
      {
        permission: 'pages_read_engagement',
        objectId: pageId,
        run: () => graph('GET', pageId, ctx, { query: { fields: 'name,fan_count' } }),
      },
      {
        permission: 'pages_manage_metadata',
        objectId: pageId,
        run: () => graph('GET', `${pageId}/subscribed_apps`, ctx),
      },
      {
        permission: 'pages_messaging',
        objectId: pageId,
        run: () => graph('GET', `${pageId}/conversations`, ctx, { query: { limit: 1 } }),
      },
    );
    // Lead Ads: shu sahifaning birinchi formasi (forma bo'lsa).
    const form = await prisma.metaLeadForm.findFirst({
      where: { integrationId },
      orderBy: { updatedAt: 'desc' },
      select: { formId: true },
    });
    if (form) {
      tasks.push({
        permission: 'leads_retrieval',
        objectId: form.formId,
        run: () => graph('GET', `${form.formId}/leads`, ctx, { query: { limit: 1 } }),
      });
    }
  }

  for (const ig of igs) {
    const igId = ig.externalId;
    const ctx = igId ? await channelCtx(ig.id) : null;
    if (!igId || !ctx) continue;
    tasks.push(
      {
        permission: 'instagram_basic',
        objectId: igId,
        run: () => graph('GET', igId, ctx, { query: { fields: 'username' } }),
      },
      {
        permission: 'instagram_manage_messages',
        objectId: igId,
        run: () =>
          graph('GET', `${igId}/conversations`, ctx, {
            query: { platform: 'instagram', limit: 1 },
          }),
      },
      {
        permission: 'instagram_manage_comments',
        objectId: igId,
        run: () =>
          graph('GET', `${igId}/media`, ctx, { query: { limit: 1, fields: 'comments_count' } }),
      },
    );
  }

  for (const wa of await listByKind('WHATSAPP')) {
    if (wa.status === 'DISABLED') continue;
    const phoneId = config<MetaChannelConfig>(wa).phoneNumberId ?? wa.externalId;
    const ctx = phoneId ? await channelCtx(wa.id) : null;
    if (!phoneId || !ctx) continue;
    tasks.push({
      permission: 'whatsapp_business_messaging',
      objectId: phoneId,
      run: () => graph('GET', phoneId, ctx, { query: { fields: 'status' } }),
    });
  }
  return tasks;
}

export interface PermissionCheckItem {
  permission: string;
  objectId: string | null;
  ok: boolean;
  httpStatus: number | null;
  errorCode: string | null;
}

/** Hamma sinovlar; natija `MetaPermissionCheck`ga yoziladi. `sandbox`/`off` da — `ran: false`. */
export async function runPermissionChecks(): Promise<{
  ran: boolean;
  reason?: string;
  items: PermissionCheckItem[];
}> {
  if (!externalAllowed()) return { ran: false, reason: 'SANDBOX', items: [] };
  if (!(await getMetaApp())) return { ran: false, reason: 'NOT_CONNECTED', items: [] };
  const items: PermissionCheckItem[] = [];
  for (const t of await buildTasks()) {
    try {
      await t.run();
      items.push({
        permission: t.permission,
        objectId: t.objectId,
        ok: true,
        httpStatus: 200,
        errorCode: null,
      });
    } catch (err) {
      if (err instanceof GraphError) {
        items.push({
          permission: t.permission,
          objectId: t.objectId,
          ok: false,
          httpStatus: err.status,
          errorCode: String(err.code ?? err.status),
        });
      } else if (err instanceof HttpError) {
        items.push({
          permission: t.permission,
          objectId: t.objectId,
          ok: false,
          httpStatus: null,
          errorCode: `NETWORK_${err.kind}`,
        });
      } else {
        logger.warn({ err, permission: t.permission }, 'Meta ruxsat tekshiruvi xato berdi');
        items.push({
          permission: t.permission,
          objectId: t.objectId,
          ok: false,
          httpStatus: null,
          errorCode: 'ERROR',
        });
      }
    }
  }
  if (items.length) {
    const checkedAt = new Date();
    await prisma.metaPermissionCheck.createMany({
      data: items.map((i) => ({ ...i, checkedAt })),
    });
  }
  return { ran: true, items };
}

/** Kuniga 1 marta (`meta.permissions`): har daqiqalik tikda, oxirgi o'tkazilganidan 24 soat o'tsa. */
export async function permissionChecksTick(): Promise<{ ran: boolean }> {
  if (!externalAllowed() || !(await getMetaApp())) return { ran: false };
  const got = await redis.set('meta:permissions:daily', '1', 'EX', 86_400, 'NX');
  if (!got) return { ran: false };
  const r = await runPermissionChecks();
  return { ran: r.ran };
}

/** `GET …/meta/permission-checks`: har ruxsat bo'yicha oxirgi natija va tarix (≤ 30). */
export async function listPermissionChecks() {
  const rows = await prisma.metaPermissionCheck.findMany({
    orderBy: { checkedAt: 'desc' },
    take: 1000,
  });
  const byPermission = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = byPermission.get(r.permission) ?? [];
    if (list.length < 30) list.push(r);
    byPermission.set(r.permission, list);
  }
  return {
    items: [...byPermission.entries()].map(([permission, history]) => {
      const lastAt = history[0]!.checkedAt.getTime();
      const latest = history.filter((h) => h.checkedAt.getTime() === lastAt);
      return {
        permission,
        ok: latest.every((h) => h.ok),
        checkedAt: history[0]!.checkedAt,
        latest: latest.map((h) => ({
          objectId: h.objectId,
          ok: h.ok,
          httpStatus: h.httpStatus,
          errorCode: h.errorCode,
        })),
        history: history.map((h) => ({
          objectId: h.objectId,
          ok: h.ok,
          httpStatus: h.httpStatus,
          errorCode: h.errorCode,
          checkedAt: h.checkedAt,
        })),
      };
    }),
  };
}

// --- Reklama akkauntlari (9.20.2) ---

/** `account_status` matni (Meta hujjati). */
const AD_STATUS: Record<number, string> = {
  1: 'ACTIVE',
  2: 'DISABLED',
  3: 'UNSETTLED',
  7: 'PENDING_RISK_REVIEW',
  8: 'PENDING_SETTLEMENT',
  9: 'IN_GRACE_PERIOD',
  100: 'PENDING_CLOSURE',
  101: 'CLOSED',
  201: 'ANY_ACTIVE',
  202: 'ANY_CLOSED',
};

export const billingUrl = (accountId: string) =>
  `https://business.facebook.com/billing_hub/accounts/details?asset_id=${accountId.replace(/^act_/, '')}`;

/** `meta.adAccount` (har akkaunt alohida `subject`, «Kuzatmaslik» `meta.adAccount#{id}`). */
export async function adAccountsHealth(): Promise<CheckResult | CheckResult[]> {
  if (!(await getMetaApp())) return { status: 'OFF', code: 'NOT_CONNECTED' };
  const user = await metaUserCtx();
  if (!user) return { status: 'WARN', code: 'META_PERMISSION_MISSING' };
  let res: {
    data?: Array<{
      id: string;
      account_id?: string;
      name?: string;
      account_status?: number;
      disable_reason?: number;
      amount_spent?: string;
      balance?: string;
      currency?: string;
    }>;
  };
  try {
    res = await graph('GET', 'me/adaccounts', user, {
      query: {
        fields: 'name,account_id,account_status,disable_reason,amount_spent,balance,currency',
        limit: 100,
      },
    });
  } catch (err) {
    if (err instanceof GraphError && (err.cls === 'AUTH' || err.cls === 'PERMANENT')) {
      return {
        status: 'WARN',
        code: 'META_PERMISSION_MISSING',
        params: { error: err.code ?? err.status },
      };
    }
    return { status: 'WARN', code: 'META_ADS_UNAVAILABLE' };
  }
  const list = res.data ?? [];
  if (!list.length) return { status: 'OFF', code: 'NO_AD_ACCOUNTS' };
  return list.map((a) => {
    const status = a.account_status ?? 0;
    const params = {
      name: a.name ?? a.id,
      accountStatus: AD_STATUS[status] ?? String(status),
      disableReason: a.disable_reason ?? null,
      amountSpent: a.amount_spent ?? null,
      balance: a.balance ?? null,
      currency: a.currency ?? null,
    };
    if (status === 1) return { subject: a.id, status: 'OK' as const, code: 'OK', params };
    return {
      subject: a.id,
      status: 'CRIT' as const,
      code: 'AD_ACCOUNT_INACTIVE',
      params: { ...params, payUrl: billingUrl(a.account_id ?? a.id) },
    };
  });
}
