import { randomBytes } from 'node:crypto';
import { env } from '../../../config/env.js';
import type { ServiceActor } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { transaction } from '../../../lib/prisma.js';
import {
  config,
  createIntegration,
  findActiveByKind,
  getIntegration,
  getIntegrationCached,
  invalidateIntegration,
  loadSecrets,
  toView,
  writeSecrets,
  type IntegrationRow,
} from '../core/integrations.service.js';
import { hmacSha256Hex, safeCompare } from '../core/signature.js';
import type { GraphCtx, GraphHost } from './graph.js';

/** Meta ilovasi (9.6.1): `META_APP` ulanishi, webhook manzili, `verifyToken`. */

export interface MetaAppConfig {
  appId: string;
  loginConfigId?: string | null;
  [k: string]: unknown;
}

export const webhookUrl = (metaAppId: string) =>
  `${env.PUBLIC_BASE_URL.replace(/\/$/, '')}/api/hooks/meta/${metaAppId}`;

export async function getMetaApp(): Promise<IntegrationRow | null> {
  return findActiveByKind('META_APP');
}

export async function requireMetaApp(): Promise<IntegrationRow> {
  const row = await getMetaApp();
  if (!row) throw new AppError('INTEGRATION_NOT_CONNECTED', { details: { kind: 'META_APP' } });
  return row;
}

/**
 * `POST /integrations/meta/app { appId, appSecret, loginConfigId? }`. Bor bo'lsa kalit va
 * `appId` yangilanadi; `verifyToken` bir marta yaratiladi va o'zgarmaydi. Javobda webhook
 * manzili va `verifyToken` (admin Meta'ga kiritadi, 9.8.1-4) — boshqa maxfiy qiymat qaytmaydi.
 */
export async function connectMetaApp(
  body: { appId: string; appSecret: string; loginConfigId?: string | null | undefined },
  actor: ServiceActor,
) {
  const existing = await getMetaApp();
  const cfg = { appId: body.appId, loginConfigId: body.loginConfigId ?? null };
  let id: string;
  if (existing) {
    id = existing.id;
    await transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Integration" WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await getIntegration(id, tx);
      await tx.integration.update({
        where: { id },
        data: { config: { ...config(row), ...cfg }, externalId: body.appId, status: 'CONNECTED' },
      });
      await writeSecrets(tx, row, { appSecret: body.appSecret }, actor);
    });
    await invalidateIntegration(id);
  } else {
    const row = await createIntegration(
      {
        kind: 'META_APP',
        name: `Meta ilovasi ${body.appId}`,
        externalId: body.appId,
        status: 'CONNECTED',
        config: cfg,
        secrets: { appSecret: body.appSecret, verifyToken: randomBytes(24).toString('base64url') },
      },
      actor,
    );
    id = row.id;
  }
  const row = await getIntegration(id);
  const secrets = await loadSecrets(row);
  return { integration: toView(row), webhookUrl: webhookUrl(id), verifyToken: secrets.verifyToken };
}

/** Ilova sirini olish (imzo tekshiruvi, `appsecret_proof`). */
export async function appSecretOf(metaAppId: string): Promise<string | null> {
  const row = await getIntegrationCached(metaAppId);
  if (!row || row.kind !== 'META_APP') return null;
  return (await loadSecrets(row.id)).appSecret ?? null;
}

export async function verifyTokenMatches(metaAppId: string, token: string | undefined) {
  const row = await getIntegrationCached(metaAppId);
  if (!row || row.kind !== 'META_APP') return false;
  return safeCompare((await loadSecrets(row.id)).verifyToken, token ?? '');
}

/** Ulanish (`INSTAGRAM_ACCOUNT`, `FACEBOOK_PAGE`, `WHATSAPP`) config'i. */
export interface MetaChannelConfig {
  /** `PAGE` — sahifa tokeni (`graph.facebook.com`); `INSTAGRAM_LOGIN` — `graph.instagram.com`. */
  tokenType?: 'PAGE' | 'INSTAGRAM_LOGIN' | 'SYSTEM_USER';
  pageId?: string | null;
  igId?: string | null;
  username?: string | null;
  humanAgentEnabled?: boolean;
  tokenIssuedAt?: string;
  tokenExpiresAt?: string | null;
  phoneNumberId?: string;
  wabaId?: string;
  displayPhone?: string;
  [k: string]: unknown;
}

/** Ulanish bo'yicha Graph konteksti: token, `appsecret_proof`, host. */
export async function graphCtxOf(
  integrationId: string,
): Promise<{ ctx: GraphCtx; row: IntegrationRow; cfg: MetaChannelConfig }> {
  const row = await getIntegrationCached(integrationId);
  if (!row) throw new AppError('INTEGRATION_NOT_FOUND');
  const cfg = config<MetaChannelConfig>(row);
  const secrets = await loadSecrets(row.id);
  const token = secrets.accessToken ?? secrets.systemUserToken;
  if (!token)
    throw new AppError('INTEGRATION_SECRET_MISSING', { details: { name: 'accessToken' } });
  const host: GraphHost = cfg.tokenType === 'INSTAGRAM_LOGIN' ? 'instagram' : 'facebook';
  const appSecret = host === 'facebook' && row.parentId ? await appSecretOf(row.parentId) : null;
  return { ctx: { token, appSecret, host, integrationId: row.id }, row, cfg };
}

// --- Chiquvchi fayl havolasi: Meta faylni shu manzildan o'zi yuklab oladi (9.6.6) ---

const MEDIA_TTL_SEC = 3600;

export async function signMediaUrl(metaAppId: string, fileId: string): Promise<string> {
  const secret = await appSecretOf(metaAppId);
  if (!secret) throw new AppError('INTEGRATION_SECRET_MISSING', { details: { name: 'appSecret' } });
  const exp = Math.floor(Date.now() / 1000) + MEDIA_TTL_SEC;
  const sig = hmacSha256Hex(secret, `media:${fileId}:${exp}`);
  return `${webhookUrl(metaAppId)}/media/${fileId}?exp=${exp}&sig=${sig}`;
}

export async function verifyMediaSig(
  metaAppId: string,
  fileId: string,
  exp: string | undefined,
  sig: string | undefined,
): Promise<boolean> {
  const n = Number(exp);
  if (!Number.isFinite(n) || n * 1000 < Date.now()) return false;
  const secret = await appSecretOf(metaAppId);
  if (!secret) return false;
  return safeCompare(hmacSha256Hex(secret, `media:${fileId}:${n}`), sig ?? '');
}
