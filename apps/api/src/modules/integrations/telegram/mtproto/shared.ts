import { createHash } from 'node:crypto';
import { AppError } from '../../../../lib/errors.js';
import { getNamedQueue, getQueueEvents, type QueueName } from '../../../../lib/queue.js';
import { redis } from '../../../../lib/redis.js';
import { findActiveByKind, loadSecrets } from '../../core/integrations.service.js';
import type { TgMessageInfo, TgPeerRef, TgStickerInfo, TgUserInfo } from './client.js';

/**
 * MTProto (9.5) umumiy nomlari: Redis kalitlari, `tg.out` navbati va undagi ish turlari,
 * `random_id` hosil qilish, API ilovasi (`TELEGRAM_API_APP`).
 */

/** `WebhookInbox.provider` — `tg-worker` hodisalari shu nom bilan yoziladi. */
export const TG_MTPROTO_PROVIDER = 'tg-mtproto';

/** Raqamga bitta jarayon: TTL 30 s, har 10 s yangilanadi (9.5.2). */
export const lockKey = (integrationId: string) => `lock:tgacc:${integrationId}`;
/** Oxirgi «ulangan» vaqti (ms) — `channels.telegram` holat tekshiruvi uchun (9.5.7). */
export const aliveKey = (integrationId: string) => `tg:alive:${integrationId}`;
/** `random_id` → yuborilgan xabar ID (qayta yuborishda tashqi ID tiklanadi). */
export const ridKey = (integrationId: string, randomId: string) =>
  `tg:rid:${integrationId}:${randomId}`;
/** `{peerId}:{msgId}` → CRM xabari (CRM yuborgan xabarning aks-sadosini ajratish, 9.5.4). */
export const sentKey = (integrationId: string, externalId: string) =>
  `tg:sent:${integrationId}:${externalId}`;
/** Foydalanuvchi `access_hash` (ID bo'yicha yozish uchun). */
export const hashKey = (integrationId: string) => `tg:ah:${integrationId}`;

/** `tg.out:{integrationId}` (9.5.2). BullMQ navbat nomida `:` taqiqlangan — nuqta bilan. */
export const outQueueName = (integrationId: string) => `tg-out.${integrationId}`;

export const extIdOf = (peerId: string, messageId: number) => `${peerId}:${messageId}`;

/** `random_id` `messageId`dan (64 bit xesh, 9.5.5): bir xabar — doim bir xil qiymat. */
export function randomIdOf(messageId: string, part = 0): string {
  const h = createHash('sha256').update(`tg-rid:${messageId}:${part}`).digest();
  return h.readBigInt64BE(0).toString();
}

export const tgConfig = {
  /** `send` ishi natijasini kutish (2-modul `sendTimeoutMs` 30 s dan kichik). */
  sendTimeoutMs: 20_000,
  rpcTimeoutMs: 60_000,
  lockTtlMs: 30_000,
  tickMs: 10_000,
  /** Shundan eski xabar yuborilmaydi (manba 3.6: 20 daqiqa). */
  maxSendAgeMs: 20 * 60_000,
  /** Uzilish: 2 daqiqadan `WARN`, 10 daqiqadan `CRIT` (9.5.7). */
  warnAfterMs: 2 * 60_000,
  critAfterMs: 10 * 60_000,
};

// --- `tg.out` navbatidagi ishlar ---

export interface OutPart {
  randomId: string;
  text?: string;
  fileId?: string;
  fileKind?: 'IMAGE' | 'VIDEO' | 'AUDIO' | 'VOICE' | 'FILE';
  location?: { lat: number; lng: number };
  sticker?: { id: string; accessHash: string; fileReference: string };
  replyToMsgId?: number | null;
}

export type OutJob =
  | {
      op: 'send';
      messageId: string;
      /** ISO; 20 daqiqadan eski xabar yuborilmaydi. */
      createdAt: string;
      peer: TgPeerRef | null;
      /** Profil yo'q: raqam bo'yicha birinchi yozish (9.5.6). */
      phone: string | null;
      parts: OutPart[];
    }
  | { op: 'download'; peer: TgPeerRef; messageId: number }
  | { op: 'history'; peer: TgPeerRef; limit: number }
  | { op: 'stickers' };

export type SendJobResult =
  | { ok: true; peerId: string; ids: number[]; resolved?: TgUserInfo | null }
  | { ok: false; code: string; seconds?: number | null };

export interface RpcResults {
  send: SendJobResult;
  download: { path: string; size: number };
  history: { messages: TgMessageInfo[] };
  stickers: { items: TgStickerInfo[] };
}

/** Raqam hozir biror `tg-worker`da ochiqmi (lock egasi bor). */
export async function isOnline(integrationId: string): Promise<boolean> {
  return (await redis.exists(lockKey(integrationId))) === 1;
}

/**
 * `tg-worker`ga ish berib natijani kutish. Raqam ochiq bo'lmasa `OFFLINE` (ish qo'yilmaydi),
 * vaqt tugasa `TIMEOUT` (ish navbatda qoladi — `random_id` sababli qayta yuborish xavfsiz).
 */
export async function rpc<K extends OutJob['op']>(
  integrationId: string,
  job: Extract<OutJob, { op: K }>,
  timeoutMs: number,
): Promise<RpcResults[K] | 'OFFLINE' | 'TIMEOUT'> {
  if (!(await isOnline(integrationId))) return 'OFFLINE';
  const name = outQueueName(integrationId);
  const events = await getQueueEvents(name as QueueName);
  const added = await getNamedQueue(name).add(job.op, job, {
    attempts: 1,
    removeOnComplete: { age: 3600, count: 1000 },
    removeOnFail: { age: 86_400, count: 1000 },
  });
  try {
    return (await added.waitUntilFinished(events, timeoutMs)) as RpcResults[K];
  } catch (err) {
    if (/timed out/i.test(String((err as Error)?.message ?? err))) return 'TIMEOUT';
    throw err;
  }
}

// --- API ilovasi (`TELEGRAM_API_APP`, 9.5.2) ---

export async function loadApiApp(): Promise<{ apiId: number; apiHash: string }> {
  const row = await findActiveByKind('TELEGRAM_API_APP');
  if (!row)
    throw new AppError('INTEGRATION_NOT_CONNECTED', { details: { kind: 'TELEGRAM_API_APP' } });
  const s = await loadSecrets(row.id);
  const apiId = Number(s.apiId);
  if (!Number.isInteger(apiId) || apiId <= 0 || !s.apiHash) {
    throw new AppError('INTEGRATION_SECRET_MISSING', { details: { name: 'apiHash' } });
  }
  return { apiId, apiHash: s.apiHash };
}
