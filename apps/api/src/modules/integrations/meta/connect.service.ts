import { randomBytes } from 'node:crypto';
import type { Channel, IntegrationKind, Segment } from '@azauto/shared';
import type { ServiceActor } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma, transaction, type Tx } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { ensureChannelAccount, ensureSystemLeadSource } from '../core/channelAccounts.js';
import { externalAllowed, HttpError } from '../core/http.js';
import {
  config,
  createIntegration,
  getIntegration,
  invalidateIntegration,
  loadSecrets,
  patchConfig,
  setStatus,
  toView,
  writeSecrets,
  type IntegrationRow,
} from '../core/integrations.service.js';
import { registerDisconnector, registerVerifier } from '../core/registry.js';
import {
  appSecretOf,
  graphCtxOf,
  requireMetaApp,
  webhookUrl,
  type MetaChannelConfig,
} from './app.service.js';
import { graph, GraphError, type GraphCtx } from './graph.js';
import { rememberMetaUserToken } from './permissions.js'; // --- 9-modul (qo'shimcha) ---

/** Instagram, Facebook sahifa va WhatsApp ulanishi (9.6.2, 9.7, 9.8.1). */

export const PAGE_FIELDS =
  'messages,messaging_postbacks,message_echoes,message_reads,message_edits,leadgen';
export const IG_FIELDS = 'messages,messaging_seen,message_edit,comments';

const DAY = 86_400_000;

function graphFail(
  err: unknown,
  code: 'META_TOKEN_INVALID' | 'META_OAUTH_FAILED' | 'WA_REGISTER_FAILED' = 'META_TOKEN_INVALID',
): never {
  if (err instanceof AppError) throw err;
  if (err instanceof GraphError) {
    throw new AppError(err.cls === 'PERMANENT' ? 'META_PERMISSION_MISSING' : code, {
      details: { metaCode: err.code ?? null, message: err.message },
    });
  }
  if (err instanceof HttpError) {
    throw new AppError('INTEGRATION_VERIFY_FAILED', { details: { reason: err.kind } });
  }
  throw err;
}

/** Ulanishni yaratish yoki (qayta ulashda) token va config'ni yangilash. */
async function upsertChannelIntegration(
  tx: Tx,
  input: {
    kind: IntegrationKind;
    externalId: string;
    name: string;
    parentId: string;
    config: Record<string, unknown>;
    secrets: Record<string, string>;
  },
  actor: ServiceActor,
): Promise<IntegrationRow> {
  const existing = await tx.integration.findFirst({
    where: { kind: input.kind, externalId: input.externalId, deletedAt: null },
  });
  if (!existing) {
    return createIntegration({ ...input, status: 'CONNECTED' }, actor, { tx });
  }
  await tx.integration.update({
    where: { id: existing.id },
    data: {
      name: input.name,
      parentId: input.parentId,
      status: 'CONNECTED',
      config: { ...config<Record<string, unknown>>(existing), ...input.config } as never,
    },
  });
  await writeSecrets(tx, existing, input.secrets, actor);
  return tx.integration.findUniqueOrThrow({ where: { id: existing.id } });
}

interface AccountSpec {
  kind: 'INSTAGRAM_ACCOUNT' | 'FACEBOOK_PAGE';
  externalId: string;
  name: string;
  token: string;
  tokenType: 'PAGE' | 'INSTAGRAM_LOGIN';
  pageId?: string | null;
  username?: string | null;
  tokenExpiresAt?: Date | null;
}

/** Integratsiya + `ChannelAccount` (+ Instagram izoh manbasi). */
async function persistAccount(
  spec: AccountSpec,
  o: { segment: Segment; humanAgentEnabled?: boolean | undefined },
  actor: ServiceActor,
) {
  const app = await requireMetaApp();
  const appId = config<{ appId?: string }>(app).appId ?? null;
  const channel: Channel = spec.kind === 'INSTAGRAM_ACCOUNT' ? 'INSTAGRAM' : 'MESSENGER';
  const cfg: MetaChannelConfig = {
    tokenType: spec.tokenType,
    pageId: spec.pageId ?? (spec.kind === 'FACEBOOK_PAGE' ? spec.externalId : null),
    ...(spec.kind === 'INSTAGRAM_ACCOUNT'
      ? { igId: spec.externalId, username: spec.username ?? null }
      : {}),
    humanAgentEnabled: o.humanAgentEnabled ?? false,
    tokenIssuedAt: new Date().toISOString(),
    tokenExpiresAt: spec.tokenExpiresAt?.toISOString() ?? null,
  };
  const r = await transaction(async (tx) => {
    const row = await upsertChannelIntegration(
      tx,
      {
        kind: spec.kind,
        externalId: spec.externalId,
        name: spec.name,
        parentId: app.id,
        config: cfg,
        secrets: { accessToken: spec.token },
      },
      actor,
    );
    const commentLeadSourceId =
      channel === 'INSTAGRAM'
        ? await ensureSystemLeadSource(
            { kind: 'INSTAGRAM_COMMENT', channel, segment: o.segment, name: 'Instagram izoh' },
            actor,
            { tx },
          )
        : undefined;
    const account = await ensureChannelAccount(
      {
        channel,
        name: spec.name,
        externalAccountId: spec.externalId,
        segment: o.segment,
        integrationId: row.id,
        sourceName: channel === 'INSTAGRAM' ? `Instagram ${spec.name}` : `Messenger ${spec.name}`,
        config: {
          metaAppId: app.id,
          appId,
          humanAgentEnabled: o.humanAgentEnabled ?? false,
          ...(commentLeadSourceId ? { commentLeadSourceId } : {}),
        },
      },
      actor,
      { tx },
    );
    return { row, account };
  });
  await invalidateIntegration(r.row.id);
  // Obuna (9.6.2-5): xatosi ulanishni to'xtatmaydi, holatda ko'rinadi.
  let subscribed = false;
  if (externalAllowed()) {
    try {
      const { ctx } = await graphCtxOf(r.row.id);
      if (spec.tokenType === 'INSTAGRAM_LOGIN') {
        await graph('POST', 'me/subscribed_apps', ctx, { query: { subscribed_fields: IG_FIELDS } });
      } else if (cfg.pageId) {
        await graph('POST', `${cfg.pageId}/subscribed_apps`, ctx, {
          query: {
            subscribed_fields:
              spec.kind === 'INSTAGRAM_ACCOUNT' ? `${PAGE_FIELDS},${IG_FIELDS}` : PAGE_FIELDS,
          },
        });
      }
      subscribed = true;
    } catch (err) {
      logger.warn({ err, integrationId: r.row.id }, 'Meta obunasi bajarilmadi');
    }
  }
  return {
    integration: toView(await getIntegration(r.row.id)),
    channelAccountId: r.account.id,
    subscribed,
  };
}

// --- Qo'lda ulash (manba 4.15) ---

export interface ManualBody {
  kind: 'INSTAGRAM_ACCOUNT' | 'FACEBOOK_PAGE';
  accessToken: string;
  segment: Segment;
  humanAgentEnabled?: boolean | undefined;
  /** Faqat sandbox: tarmoqsiz ulash uchun akkaunt ID va nomi. */
  externalId?: string | undefined;
  name?: string | undefined;
}

export async function connectManual(body: ManualBody, actor: ServiceActor) {
  const app = await requireMetaApp();
  if (!externalAllowed()) {
    if (!body.externalId)
      throw new AppError('VALIDATION_ERROR', { details: { externalId: ['REQUIRED_IN_SANDBOX'] } });
    return persistAccount(
      {
        kind: body.kind,
        externalId: body.externalId,
        name: body.name ?? body.externalId,
        token: body.accessToken,
        tokenType: 'PAGE',
        username: body.name ?? null,
      },
      body,
      actor,
    );
  }
  const isIgLogin = body.kind === 'INSTAGRAM_ACCOUNT' && /^IG/.test(body.accessToken);
  try {
    if (isIgLogin) {
      const me = await graph<{ user_id?: string; id?: string; username?: string }>(
        'GET',
        'me',
        { token: body.accessToken, host: 'instagram' },
        { query: { fields: 'user_id,username' } },
      );
      const igId = me.user_id ?? me.id;
      if (!igId) throw new AppError('META_TOKEN_INVALID');
      return await persistAccount(
        {
          kind: 'INSTAGRAM_ACCOUNT',
          externalId: igId,
          name: me.username ? `@${me.username}` : igId,
          username: me.username ?? null,
          token: body.accessToken,
          tokenType: 'INSTAGRAM_LOGIN',
          tokenExpiresAt: new Date(Date.now() + 60 * DAY),
        },
        body,
        actor,
      );
    }
    const ctx: GraphCtx = { token: body.accessToken, appSecret: await appSecretOf(app.id) };
    const me = await graph<{
      id?: string;
      name?: string;
      instagram_business_account?: { id?: string; username?: string };
    }>('GET', 'me', ctx, { query: { fields: 'id,name,instagram_business_account{id,username}' } });
    if (!me.id) throw new AppError('META_TOKEN_INVALID');
    if (body.kind === 'FACEBOOK_PAGE') {
      return await persistAccount(
        {
          kind: 'FACEBOOK_PAGE',
          externalId: me.id,
          name: me.name ?? me.id,
          token: body.accessToken,
          tokenType: 'PAGE',
        },
        body,
        actor,
      );
    }
    const ig = me.instagram_business_account;
    if (!ig?.id)
      throw new AppError('META_PERMISSION_MISSING', {
        details: { reason: 'NO_INSTAGRAM_ACCOUNT' },
      });
    return await persistAccount(
      {
        kind: 'INSTAGRAM_ACCOUNT',
        externalId: ig.id,
        name: ig.username ? `@${ig.username}` : ig.id,
        username: ig.username ?? null,
        token: body.accessToken,
        tokenType: 'PAGE',
        pageId: me.id,
      },
      body,
      actor,
    );
  } catch (err) {
    graphFail(err);
  }
}

// --- «Facebook bilan ulash» (9.6.2) ---

interface OauthPage {
  id: string;
  name: string;
  token: string;
  ig?: { id: string; username?: string | undefined } | undefined;
}
const oauthKey = (k: string) => `meta-oauth-${k}`;

export async function oauthCallback(body: { code: string; redirectUri: string }) {
  const app = await requireMetaApp();
  const appId = config<{ appId?: string }>(app).appId;
  const secret = await appSecretOf(app.id);
  if (!appId || !secret)
    throw new AppError('INTEGRATION_SECRET_MISSING', { details: { name: 'appSecret' } });
  try {
    const noAuth: GraphCtx = { token: '' };
    const short = await graph<{ access_token?: string }>('GET', 'oauth/access_token', noAuth, {
      query: {
        client_id: appId,
        client_secret: secret,
        redirect_uri: body.redirectUri,
        code: body.code,
      },
    });
    if (!short.access_token) throw new AppError('META_OAUTH_FAILED');
    const long = await graph<{ access_token?: string }>('GET', 'oauth/access_token', noAuth, {
      query: {
        grant_type: 'fb_exchange_token',
        client_id: appId,
        client_secret: secret,
        fb_exchange_token: short.access_token,
      },
    });
    const userToken = long.access_token ?? short.access_token;
    // --- 9-modul (qo'shimcha) --- ruxsat tekshiruvi va reklama akkauntlari uchun (9.20).
    await rememberMetaUserToken(userToken);
    const accounts = await graph<{
      data?: Array<{
        id: string;
        name?: string;
        access_token?: string;
        instagram_business_account?: { id?: string; username?: string };
      }>;
    }>(
      'GET',
      'me/accounts',
      { token: userToken, appSecret: secret },
      {
        query: {
          fields: 'id,name,access_token,instagram_business_account{id,username}',
          limit: 100,
        },
      },
    );
    const pages: OauthPage[] = (accounts.data ?? [])
      .filter((p) => p.access_token)
      .map((p) => ({
        id: p.id,
        name: p.name ?? p.id,
        token: p.access_token!,
        ig: p.instagram_business_account?.id
          ? { id: p.instagram_business_account.id, username: p.instagram_business_account.username }
          : undefined,
      }));
    const sessionKey = randomBytes(18).toString('base64url');
    await redis.set(oauthKey(sessionKey), JSON.stringify(pages), 'EX', 900);
    return {
      sessionKey,
      pages: pages.map((p) => ({ id: p.id, name: p.name })),
      instagram: pages
        .filter((p) => p.ig)
        .map((p) => ({ id: p.ig!.id, username: p.ig!.username ?? null, pageId: p.id })),
    };
  } catch (err) {
    graphFail(err, 'META_OAUTH_FAILED');
  }
}

export async function connectSelected(
  body: {
    sessionKey: string;
    pageIds: string[];
    instagramIds: string[];
    segment: Segment;
    humanAgentEnabled?: boolean | undefined;
  },
  actor: ServiceActor,
) {
  const raw = await redis.get(oauthKey(body.sessionKey));
  if (!raw) throw new AppError('META_OAUTH_FAILED', { details: { reason: 'SESSION_EXPIRED' } });
  const pages = JSON.parse(raw) as OauthPage[];
  const out = [];
  for (const p of pages) {
    if (body.pageIds.includes(p.id)) {
      out.push(
        await persistAccount(
          {
            kind: 'FACEBOOK_PAGE',
            externalId: p.id,
            name: p.name,
            token: p.token,
            tokenType: 'PAGE',
          },
          body,
          actor,
        ),
      );
    }
    if (p.ig && body.instagramIds.includes(p.ig.id)) {
      out.push(
        await persistAccount(
          {
            kind: 'INSTAGRAM_ACCOUNT',
            externalId: p.ig.id,
            name: p.ig.username ? `@${p.ig.username}` : p.ig.id,
            username: p.ig.username ?? null,
            token: p.token,
            tokenType: 'PAGE',
            pageId: p.id,
          },
          body,
          actor,
        ),
      );
    }
  }
  return { connected: out };
}

// --- WhatsApp (9.8.1) ---

export interface WhatsappBody {
  phoneNumberId: string;
  wabaId: string;
  systemUserToken: string;
  pin?: string | undefined;
  segment: Segment;
  /** Faqat sandbox. */
  displayPhone?: string | undefined;
}

export async function connectWhatsapp(body: WhatsappBody, actor: ServiceActor) {
  const app = await requireMetaApp();
  const appId = config<{ appId?: string }>(app).appId ?? null;
  let info: {
    display_phone_number?: string;
    verified_name?: string;
    status?: string;
    quality_rating?: string;
  } = {};
  if (externalAllowed()) {
    try {
      info = await graph(
        'GET',
        body.phoneNumberId,
        { token: body.systemUserToken, appSecret: await appSecretOf(app.id) },
        {
          query: { fields: 'display_phone_number,verified_name,status,quality_rating' },
        },
      );
    } catch (err) {
      graphFail(err);
    }
  }
  const displayPhone = info.display_phone_number ?? body.displayPhone ?? body.phoneNumberId;
  const r = await transaction(async (tx) => {
    const row = await upsertChannelIntegration(
      tx,
      {
        kind: 'WHATSAPP',
        externalId: body.phoneNumberId,
        name: `WhatsApp ${displayPhone}`,
        parentId: app.id,
        config: {
          tokenType: 'SYSTEM_USER',
          phoneNumberId: body.phoneNumberId,
          wabaId: body.wabaId,
          displayPhone,
          verifiedName: info.verified_name ?? null,
          numberStatus: info.status ?? null,
          qualityRating: info.quality_rating ?? null,
        },
        secrets: { systemUserToken: body.systemUserToken, ...(body.pin ? { pin: body.pin } : {}) },
      },
      actor,
    );
    const account = await ensureChannelAccount(
      {
        channel: 'WHATSAPP',
        name: `WhatsApp ${displayPhone}`,
        externalAccountId: body.phoneNumberId,
        segment: body.segment,
        integrationId: row.id,
        config: { metaAppId: app.id, appId },
      },
      actor,
      { tx },
    );
    return { row, account };
  });
  await invalidateIntegration(r.row.id);
  const secrets = await loadSecrets(app.id);
  return {
    integration: toView(await getIntegration(r.row.id)),
    channelAccountId: r.account.id,
    webhookUrl: webhookUrl(app.id),
    verifyToken: secrets.verifyToken,
  };
}

async function waRow(id: string) {
  const row = await getIntegration(id);
  if (row.kind !== 'WHATSAPP') throw new AppError('INTEGRATION_NOT_FOUND');
  return row;
}

export async function registerWhatsapp(id: string, body: { pin?: string | undefined }) {
  const row = await waRow(id);
  if (body.pin) await transaction((tx) => writeSecrets(tx, row, { pin: body.pin! }, null));
  const pin = (await loadSecrets(row.id)).pin;
  if (!pin) throw new AppError('INTEGRATION_SECRET_MISSING', { details: { name: 'pin' } });
  if (externalAllowed()) {
    const { ctx, cfg } = await graphCtxOf(row.id);
    try {
      await graph('POST', `${cfg.phoneNumberId}/register`, ctx, {
        body: { messaging_product: 'whatsapp', pin },
      });
    } catch (err) {
      graphFail(err, 'WA_REGISTER_FAILED');
    }
  }
  await patchConfig(row.id, { registeredAt: new Date().toISOString() });
  return toView(await getIntegration(row.id));
}

export async function subscribeWhatsapp(id: string) {
  const row = await waRow(id);
  if (externalAllowed()) {
    const { ctx, cfg } = await graphCtxOf(row.id);
    try {
      await graph('POST', `${cfg.wabaId}/subscribed_apps`, ctx);
    } catch (err) {
      graphFail(err);
    }
  }
  await patchConfig(row.id, { subscribedAt: new Date().toISOString() });
  return toView(await getIntegration(row.id));
}

// --- Tekshirish va uzish (`/integrations/:id/verify`, `DELETE`) ---

export function registerMetaConnectHooks(): void {
  const verifyChannel = async (row: IntegrationRow) => {
    try {
      const { ctx, cfg } = await graphCtxOf(row.id);
      if (row.kind === 'WHATSAPP') {
        const r = await graph<{ status?: string; quality_rating?: string }>(
          'GET',
          cfg.phoneNumberId!,
          ctx,
          {
            query: { fields: 'status,quality_rating' },
          },
        );
        await patchConfig(row.id, {
          numberStatus: r.status ?? null,
          qualityRating: r.quality_rating ?? null,
        });
        return {
          ok: true as const,
          details: { status: r.status, qualityRating: r.quality_rating },
        };
      }
      await graph('GET', ctx.host === 'instagram' ? 'me' : (row.externalId ?? 'me'), ctx, {
        query: { fields: ctx.host === 'instagram' ? 'user_id,username' : 'id' },
      });
      return { ok: true as const };
    } catch (err) {
      if (err instanceof GraphError && err.cls === 'AUTH')
        return { ok: false as const, code: 'META_TOKEN_INVALID' };
      if (err instanceof GraphError && err.cls === 'PERMANENT')
        return { ok: false as const, code: 'META_PERMISSION_MISSING' };
      return {
        ok: false as const,
        code: err instanceof HttpError ? `NETWORK_${err.kind}` : 'INTEGRATION_VERIFY_FAILED',
      };
    }
  };
  registerVerifier('INSTAGRAM_ACCOUNT', verifyChannel);
  registerVerifier('FACEBOOK_PAGE', verifyChannel);
  registerVerifier('WHATSAPP', verifyChannel);
  registerVerifier('META_APP', async (row) => {
    const secret = await appSecretOf(row.id);
    const appId = config<{ appId?: string }>(row).appId;
    if (!secret || !appId) return { ok: false, code: 'INTEGRATION_SECRET_MISSING' };
    if (!externalAllowed()) return { ok: true, details: { sandbox: true } };
    try {
      await graph('GET', appId, { token: `${appId}|${secret}` }, { query: { fields: 'id,name' } });
      return { ok: true };
    } catch {
      return { ok: false, code: 'META_TOKEN_INVALID' };
    }
  });
  const unsubscribe = async (row: IntegrationRow) => {
    if (!externalAllowed()) return;
    const { ctx, cfg } = await graphCtxOf(row.id);
    if (row.kind === 'WHATSAPP') await graph('DELETE', `${cfg.wabaId}/subscribed_apps`, ctx);
    else if (ctx.host === 'instagram') await graph('DELETE', 'me/subscribed_apps', ctx);
    else if (cfg.pageId && row.kind === 'FACEBOOK_PAGE')
      await graph('DELETE', `${cfg.pageId}/subscribed_apps`, ctx);
  };
  registerDisconnector('INSTAGRAM_ACCOUNT', unsubscribe);
  registerDisconnector('FACEBOOK_PAGE', unsubscribe);
  registerDisconnector('WHATSAPP', unsubscribe);
}

/** Tokenni yangilash (9.6.3, har 6 soatda). */
export async function refreshTokens(
  now = new Date(),
): Promise<{ refreshed: number; invalid: number }> {
  if (!externalAllowed()) return { refreshed: 0, invalid: 0 };
  const rows = await prisma.integration.findMany({
    where: {
      kind: { in: ['INSTAGRAM_ACCOUNT', 'FACEBOOK_PAGE'] },
      deletedAt: null,
      status: { not: 'DISABLED' },
    },
  });
  let refreshed = 0;
  let invalid = 0;
  for (const row of rows) {
    const cfg = config<MetaChannelConfig>(row);
    try {
      const { ctx } = await graphCtxOf(row.id);
      if (cfg.tokenType === 'INSTAGRAM_LOGIN') {
        const issued = cfg.tokenIssuedAt ? new Date(cfg.tokenIssuedAt).getTime() : 0;
        const expires = cfg.tokenExpiresAt ? new Date(cfg.tokenExpiresAt).getTime() : Infinity;
        if (now.getTime() - issued < DAY || expires < now.getTime()) continue;
        const r = await graph<{ access_token?: string; expires_in?: number }>(
          'GET',
          'refresh_access_token',
          ctx,
          {
            query: { grant_type: 'ig_refresh_token' },
            absolute: false,
          },
        );
        if (r.access_token) {
          await transaction(async (tx) => {
            const cur = await tx.integration.findUniqueOrThrow({ where: { id: row.id } });
            await writeSecrets(tx, cur, { accessToken: r.access_token! }, null);
          });
          await patchConfig(row.id, {
            tokenIssuedAt: now.toISOString(),
            tokenExpiresAt: new Date(
              now.getTime() + (r.expires_in ?? 60 * 86400) * 1000,
            ).toISOString(),
          });
          refreshed++;
        }
      } else {
        const app = row.parentId ? await getIntegration(row.parentId).catch(() => null) : null;
        const appId = app ? config<{ appId?: string }>(app).appId : null;
        const secret = app ? await appSecretOf(app.id) : null;
        if (!appId || !secret) continue;
        const r = await graph<{ data?: { is_valid?: boolean } }>(
          'GET',
          'debug_token',
          { token: `${appId}|${secret}` },
          {
            query: { input_token: ctx.token },
          },
        );
        if (r.data?.is_valid === false) throw new GraphError(400, 190, undefined, 'token invalid');
      }
    } catch (err) {
      if (err instanceof GraphError && err.cls === 'AUTH') {
        invalid++;
        await setStatus(row.id, 'ERROR', {
          code: 'META_TOKEN_INVALID',
          text: 'Facebook bilan qayta ulang',
        });
      } else {
        logger.warn({ err, integrationId: row.id }, "Meta tokenini tekshirib bo'lmadi");
      }
    }
  }
  return { refreshed, invalid };
}
