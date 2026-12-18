import { integrationsMode } from '../../../../config/env.js';

/**
 * MTProto mijozi interfeysi (9.5.2). Kutubxona (`teleproto` — GramJS'ning faol davomi) shu
 * interfeys orqasida (`gramjs.ts`): servislar, `tg-worker` va testlar faqat shu tiplarni biladi.
 * Testlar `setMtprotoFactory` bilan soxta mijoz qo'yadi — haqiqiy Telegram'ga ulanish yo'q.
 *
 * `INTEGRATIONS_MODE` `sandbox`/`off` bo'lsa mijoz yaratilmaydi (tarmoqqa chiqish yo'q, 9.2.7);
 * testdagi `forceLive` buni chetlab o'tadi (soxta mijoz baribir tarmoqqa chiqmaydi).
 */

export interface TgUserInfo {
  id: string;
  accessHash?: string | null;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  /** Faqat Telegram bergan bo'lsa (kontakt): raqamlar `+` siz keladi. */
  phone?: string | null;
  isBot?: boolean;
  isSelf?: boolean;
}

export interface TgMediaInfo {
  kind: 'IMAGE' | 'VIDEO' | 'AUDIO' | 'VOICE' | 'FILE' | 'STICKER' | 'LOCATION' | 'CONTACT';
  mime?: string | null;
  name?: string | null;
  size?: number | null;
  location?: { lat: number; lng: number; label?: string | null };
  contact?: { name: string; phone: string };
}

/** Shaxsiy chat xabari (normallashtirilgan). */
export interface TgMessageInfo {
  /** Suhbatdosh (shaxsiy chatda — foydalanuvchi ID). */
  peerId: string;
  peerType: 'user' | 'chat' | 'channel';
  id: number;
  out: boolean;
  /** Unix soniya. */
  date: number;
  text: string;
  editDate?: number | null;
  replyToMsgId?: number | null;
  groupedId?: string | null;
  media?: TgMediaInfo | null;
  /** Yuboruvchi (shaxsiy chatda kiruvchi uchun = suhbatdosh). */
  sender?: TgUserInfo | null;
}

export type TgUpdate =
  | { kind: 'message'; message: TgMessageInfo }
  | { kind: 'edited'; message: TgMessageInfo }
  | { kind: 'deleted'; peerId?: string | null; ids: number[] }
  | { kind: 'readOutbox'; peerId: string; maxId: number }
  | { kind: 'connection'; state: 'connected' | 'disconnected' }
  | { kind: 'loggedOut'; code: string };

export interface TgPeerRef {
  userId?: string | null;
  accessHash?: string | null;
  username?: string | null;
}

export interface TgSendInput {
  peer: TgPeerRef;
  /** `random_id` (64 bit, o'nlik satr): bir xil qiymat ikki marta qabul qilinmaydi (9.5.5). */
  randomId: string;
  text?: string;
  replyToMsgId?: number | null;
  file?: {
    path: string;
    name: string;
    mime: string;
    size: number;
    kind: 'IMAGE' | 'VIDEO' | 'AUDIO' | 'VOICE' | 'FILE';
  };
  location?: { lat: number; lng: number };
  sticker?: { id: string; accessHash: string; fileReference: string };
}

export interface TgStickerInfo {
  id: string;
  accessHash: string;
  fileReference: string;
  emoji?: string | null;
}

export interface MtprotoClient {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** Hozir Telegram serveriga ulanganmi (holat tekshiruvi uchun, 9.5.7). */
  isConnected(): boolean;
  /** Joriy sessiya (`StringSession`) — `secretsEnc`da saqlanadi. */
  exportSession(): string;
  sendCode(phone: string): Promise<{ phoneCodeHash: string }>;
  signIn(input: {
    phone: string;
    phoneCodeHash: string;
    code: string;
  }): Promise<{ user: TgUserInfo } | { needPassword: true; hint: string | null }>;
  /** SRP bilan `auth.checkPassword` (parol saqlanmaydi). */
  checkPassword(password: string): Promise<{ user: TgUserInfo }>;
  getMe(): Promise<TgUserInfo>;
  logOut(): Promise<void>;
  /** `contacts.resolvePhone`, bo'lmasa `contacts.importContacts`. Topilmasa `null`. */
  resolvePhone(phone: string): Promise<TgUserInfo | null>;
  /** Yangi xabar ID'si; javobda ID kelmasa `null` (tasdiqlanmagan). */
  sendMessage(input: TgSendInput): Promise<{ id: number } | null>;
  getHistory(peer: TgPeerRef, limit: number): Promise<TgMessageInfo[]>;
  /** Kiruvchi media faylga yuklanadi; hajm baytda. */
  downloadMedia(peer: TgPeerRef, messageId: number, toPath: string): Promise<{ size: number }>;
  listStickers(): Promise<TgStickerInfo[]>;
  /** Uzilishdan keyin tushib qolganlarni olish (`updates.getDifference`). */
  catchUp(): Promise<void>;
  onUpdate(handler: (u: TgUpdate) => void): void;
}

export interface MtprotoClientOptions {
  apiId: number;
  apiHash: string;
  session: string;
}

/** Telegram RPC xatosi (`PHONE_CODE_INVALID`, `FLOOD_WAIT_30` → `FLOOD_WAIT` + `seconds`). */
export class MtprotoError extends Error {
  constructor(
    readonly code: string,
    readonly seconds: number | null = null,
  ) {
    super(code);
    this.name = 'MtprotoError';
  }
  static from(err: unknown): MtprotoError | null {
    if (err instanceof MtprotoError) return err;
    const e = err as { errorMessage?: unknown; message?: unknown; seconds?: unknown };
    const raw =
      typeof e?.errorMessage === 'string'
        ? e.errorMessage
        : typeof e?.message === 'string'
          ? e.message
          : '';
    const m = /([A-Z][A-Z0-9_]{3,})(?:_(\d+))?/.exec(raw);
    if (!m) return null;
    const flood = /^(FLOOD_WAIT|FLOOD_PREMIUM_WAIT|SLOWMODE_WAIT)_(\d+)$/.exec(m[0]);
    if (flood) return new MtprotoError('FLOOD_WAIT', Number(flood[2]));
    const sec = typeof e.seconds === 'number' ? e.seconds : null;
    return new MtprotoError(m[0], sec);
  }
}

/** Sessiya yaroqsiz — raqam qayta ulanishi kerak (9.5.7). */
export const LOGGED_OUT_CODES = new Set([
  'AUTH_KEY_UNREGISTERED',
  'AUTH_KEY_INVALID',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'USER_DEACTIVATED',
  'USER_DEACTIVATED_BAN',
]);

export type MtprotoFactory = (o: MtprotoClientOptions) => Promise<MtprotoClient>;

const realFactory: MtprotoFactory = async (o) => {
  const { createGramJsClient } = await import('./gramjs.js');
  return createGramJsClient(o);
};

let factory: MtprotoFactory = realFactory;
let forceLive = false;

/** Faqat testlar: soxta mijoz. `null` — haqiqiy (`teleproto`). */
export function setMtprotoFactory(f: MtprotoFactory | null, o: { forceLive?: boolean } = {}) {
  factory = f ?? realFactory;
  forceLive = f ? (o.forceLive ?? true) : false;
}

/** Tarmoqqa chiqish mumkinmi (`live` yoki testdagi `forceLive`). */
export function mtprotoAllowed(): boolean {
  return forceLive || integrationsMode() === 'live';
}

export async function createMtprotoClient(o: MtprotoClientOptions): Promise<MtprotoClient> {
  if (!mtprotoAllowed()) throw new MtprotoError('EXTERNAL_BLOCKED');
  return factory(o);
}
