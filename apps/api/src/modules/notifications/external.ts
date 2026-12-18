import { integrationsMode } from '../../config/env.js';
import { afterCommit, type Tx } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';

/**
 * Tashqi xabar interfeysi (3.18, S.2.8). Amalga oshirish (Telegram adapteri) 9-modulda;
 * adapter ulanmaguncha chaqiruvlar jim `DISABLED` qaytaradi.
 */

export interface ExternalMessage {
  code: string;
  params?: Record<string, unknown>;
  url?: string;
  buttons?: Array<Array<{ labelCode: string; action: string; payload: Record<string, string> }>>;
}

export type ExternalResult =
  'SENT' | 'QUEUED' | 'NOT_CONNECTED' | 'BLOCKED' | 'USER_INACTIVE' | 'DISABLED' | 'DUPLICATE';

export interface ExternalNotifier {
  send(
    userId: string,
    msg: ExternalMessage,
    o: { dedupeKey?: string; silent?: boolean },
  ): Promise<ExternalResult>;
  isConnected(userId: string): Promise<boolean>;
  // --- 6-modul --- (6.4.9): tarmoqqa chiqmaydigan adapter (9-modul `SandboxTransport`, test
  // soxtasi). `INTEGRATIONS_MODE=sandbox`da faqat shunday adapter chaqiriladi.
  sandboxSafe?: boolean;
}

let adapter: ExternalNotifier | null = null;

export function registerExternalNotifier(a: ExternalNotifier | null): void {
  adapter = a;
}

type SendOpts = { dedupeKey?: string; silent?: boolean; tx?: Tx };

export async function notifyUserExternal(
  userId: string,
  msg: ExternalMessage,
  o: SendOpts = {},
): Promise<ExternalResult> {
  const a = adapter;
  if (!a) return 'DISABLED';
  // --- 6-modul --- (6.4.9): `sandbox`da `notifyUserExternal` faqat jurnalga yozadi — ro'yxatdan
  // o'tgan haqiqiy adapter (Telegram bot) chaqirilmaydi; `off`da hech narsa.
  const mode = integrationsMode();
  if (mode === 'off') return 'DISABLED';
  if (mode === 'sandbox' && !a.sandboxSafe) {
    logger.info(
      { userId, code: msg.code, dedupeKey: o.dedupeKey, sandbox: true },
      'tashqi xabar (sandbox): yuborilmadi, faqat jurnal',
    );
    return 'SENT';
  }
  const { tx, ...rest } = o;
  if (tx) {
    afterCommit(tx, () =>
      a.send(userId, msg, rest).catch((err: unknown) => {
        logger.error({ err, userId, code: msg.code }, 'tashqi xabar yuborilmadi');
      }),
    );
    return 'QUEUED';
  }
  return a.send(userId, msg, rest);
}

export async function notifyUsersExternal(
  userIds: string[],
  msg: ExternalMessage,
  o: SendOpts = {},
): Promise<Record<string, ExternalResult>> {
  const out: Record<string, ExternalResult> = {};
  for (const id of [...new Set(userIds)]) out[id] = await notifyUserExternal(id, msg, o);
  return out;
}

export async function isUserExternalConnected(userId: string): Promise<boolean> {
  return adapter ? adapter.isConnected(userId) : false;
}

// --- 6-modul --- (6.7): panelda `requires: TELEGRAM_BOT` holati — adapter ulanganmi.
export function isExternalNotifierRegistered(): boolean {
  return adapter !== null;
}
