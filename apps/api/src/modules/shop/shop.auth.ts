import { createHmac, hkdfSync, randomInt } from 'node:crypto';
import { normalizeLogin, normalizePhone } from '@azauto/shared';
import type { CookieOptions, NextFunction, Request, RequestHandler, Response } from 'express';
import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';
import type { Segment, ShopAccountKind } from '../../generated/prisma/client.js';
import { decodeKey, env, isProd } from '../../config/env.js';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { randomToken, sha256 } from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { verifyDummy, verifyPassword } from '../../lib/password.js';
import { isUniqueViolation, prisma, transaction } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { sms } from '../../lib/sms.js';
import { ingestLead } from '../deals/ingest.service.js';
import { createLeadSource } from '../leads/leads.service.js';
import { getSetting } from '../settings/settings.service.js';

/** Mobil do'kon: mijoz kirishi, tokenlar, `shopAuth` (8.3.2, 8.3.8). Xodim auth'idan alohida. */

export const SHOP_REFRESH_COOKIE = 'srt';
export const SHOP_ACCESS_TTL_SECONDS = 15 * 60;
const AUD = 'shop';
const ALG = 'HS256';
const REUSE_GRACE_MS = 10_000;
const cookieBase: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: 'strict',
  path: '/api/v1/shop/auth',
};

export interface ShopCtx {
  accountId: string;
  clientId: string;
  kind: ShopAccountKind;
  segment: Segment;
}

function secret(): Uint8Array {
  // `JWT_SHOP_SECRET` yo'q bo'lsa do'kon ishlamaydi (`shopEnabled` 404 qaytaradi).
  if (!env.JWT_SHOP_SECRET) throw new AppError('SHOP_DISABLED');
  return new TextEncoder().encode(env.JWT_SHOP_SECRET);
}

/** O'chiq do'kon: hamma yo'l `404 SHOP_DISABLED` (8.3). */
export const shopEnabled: RequestHandler = async (_req, _res, next) => {
  if (!(await getSetting('shop.enabled')) || !env.JWT_SHOP_SECRET) {
    next(new AppError('SHOP_DISABLED'));
    return;
  }
  next();
};

async function signShopToken(accountId: string, sid: string, tv: number): Promise<string> {
  return new SignJWT({ sid, tv })
    .setProtectedHeader({ alg: ALG, typ: 'JWT' })
    .setSubject(accountId)
    .setAudience(AUD)
    .setIssuedAt()
    .setExpirationTime(`${SHOP_ACCESS_TTL_SECONDS}s`)
    .sign(secret());
}

// --- Hisob holati keshi (0.6.6 uslubida) ---

const stateKey = (id: string) => `shop:acc:${id}`;

interface AccountState {
  tv: number;
  blocked: boolean;
  clientId: string;
  kind: ShopAccountKind;
  segment: Segment;
}

async function accountState(id: string): Promise<AccountState | null> {
  const c = await redis.get(stateKey(id));
  if (c) return JSON.parse(c) as AccountState;
  const a = await prisma.shopAccount.findUnique({ where: { id } });
  if (!a) return null;
  const client = await prisma.client.findUnique({
    where: { id: a.clientId },
    select: { segment: true, deletedAt: true },
  });
  if (!client || client.deletedAt) return null;
  const s: AccountState = {
    tv: a.tokenVersion,
    blocked: a.isBlocked,
    clientId: a.clientId,
    kind: a.kind,
    segment: client.segment,
  };
  await redis.set(stateKey(id), JSON.stringify(s), 'EX', 60);
  return s;
}

/**
 * Hisob turi mijoz segmentiga mos bo'lishi shart: mijoz boshqa segmentga ko'chirilsa (1.14.5),
 * eski turdagi hisob ishlamaydi. Aks holda optom hisobga SMS kod bilan kirish yoki dona
 * hisobida optom narxlar ochilib qolardi (audit, 19.12.2026).
 */
export function kindMatchesSegment(kind: ShopAccountKind, segment: Segment): boolean {
  return (kind === 'WHOLESALE') === (segment === 'WHOLESALE');
}

const segmentMismatch = () =>
  new AppError('SHOP_AUTH_REQUIRED', { details: { reason: 'SEGMENT_MISMATCH' } });

async function clientSegmentOf(clientId: string): Promise<Segment | null> {
  const c = await prisma.client.findUnique({
    where: { id: clientId },
    select: { segment: true, deletedAt: true },
  });
  return c && !c.deletedAt ? c.segment : null;
}

export async function dropAccountState(id: string): Promise<void> {
  await redis.del(stateKey(id));
}

async function readToken(req: Request): Promise<ShopCtx> {
  const h = req.get('authorization');
  if (!h?.startsWith('Bearer ')) throw new AppError('SHOP_AUTH_REQUIRED');
  let sub: string;
  let tv: number;
  try {
    const { payload } = await jwtVerify(h.slice(7), secret(), { algorithms: [ALG], audience: AUD });
    if (typeof payload.sub !== 'string' || typeof payload.tv !== 'number')
      throw new Error('claims');
    sub = payload.sub;
    tv = payload.tv;
  } catch (err) {
    if (err instanceof joseErrors.JWTExpired) throw new AppError('AUTH_TOKEN_EXPIRED');
    throw new AppError('SHOP_AUTH_REQUIRED');
  }
  const s = await accountState(sub);
  if (!s || s.tv !== tv || s.blocked) throw new AppError('SHOP_AUTH_REQUIRED');
  if (!kindMatchesSegment(s.kind, s.segment)) throw segmentMismatch();
  return { accountId: sub, clientId: s.clientId, kind: s.kind, segment: s.segment };
}

/** Majburiy mijoz tokeni. */
export const shopAuth: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  res.locals.shop = await readToken(req);
  next();
};

/** Mehmon ham bo'lishi mumkin; sarlavha berilgan bo'lsa tekshiriladi. */
export const shopOptional: RequestHandler = async (req, res, next) => {
  if (req.get('authorization')) res.locals.shop = await readToken(req);
  next();
};

export function shopOf(res: Response): ShopCtx {
  const s = res.locals.shop as ShopCtx | undefined;
  if (!s) throw new AppError('SHOP_AUTH_REQUIRED');
  return s;
}

export function maybeShop(res: Response): ShopCtx | null {
  return (res.locals.shop as ShopCtx | undefined) ?? null;
}

// --- Sessiyalar ---

async function issueSession(accountId: string, tv: number, req: Request, res: Response) {
  const days = await getSetting('shop.sessionDays');
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + days * 86400_000);
  const s = await prisma.shopSession.create({
    data: {
      accountId,
      refreshTokenHash: sha256(token),
      expiresAt,
      ip: req.ip ?? null,
      userAgent: req.get('user-agent')?.slice(0, 300) ?? null,
    },
  });
  res.cookie(SHOP_REFRESH_COOKIE, token, { ...cookieBase, expires: expiresAt });
  await prisma.shopAccount.update({ where: { id: accountId }, data: { lastLoginAt: new Date() } });
  return {
    accessToken: await signShopToken(accountId, s.id, tv),
    expiresIn: SHOP_ACCESS_TTL_SECONDS,
  };
}

async function accountView(accountId: string) {
  const a = await prisma.shopAccount.findUniqueOrThrow({ where: { id: accountId } });
  const c = await prisma.client.findUniqueOrThrow({
    where: { id: a.clientId },
    select: {
      name: true,
      phones: {
        orderBy: [{ isPrimary: 'desc' }, { position: 'asc' }],
        take: 1,
        select: { e164: true },
      },
    },
  });
  return {
    id: a.id,
    kind: a.kind,
    name: c.name,
    phone: c.phones[0]?.e164 ?? null,
    address: a.address,
  };
}

/** Hisobning hamma sessiyasini yopish va tokenlarni bekor qilish (8.3.8). */
export async function revokeAllSessions(accountId: string): Promise<void> {
  await prisma.$transaction([
    prisma.shopSession.updateMany({
      where: { accountId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    prisma.shopAccount.update({
      where: { id: accountId },
      data: { tokenVersion: { increment: 1 } },
    }),
  ]);
  await dropAccountState(accountId);
}

function cookieOf(req: Request): string | undefined {
  const v = (req.cookies as Record<string, unknown> | undefined)?.[SHOP_REFRESH_COOKIE];
  return typeof v === 'string' && v ? v : undefined;
}

/** `POST /shop/auth/refresh`: rotatsiya, 10 soniyalik takror oynasi (0.6.8). */
export async function refresh(req: Request, res: Response) {
  const raw = cookieOf(req);
  if (!raw) throw new AppError('SHOP_AUTH_REQUIRED');
  const hash = sha256(raw);
  const now = new Date();
  const s = await prisma.shopSession.findFirst({
    where: { OR: [{ refreshTokenHash: hash }, { previousTokenHash: hash }] },
    include: {
      account: { select: { tokenVersion: true, isBlocked: true, kind: true, clientId: true } },
    },
  });
  const segment = s ? await clientSegmentOf(s.account.clientId) : null;
  if (
    !s ||
    s.revokedAt ||
    s.expiresAt <= now ||
    s.account.isBlocked ||
    !segment ||
    !kindMatchesSegment(s.account.kind, segment)
  ) {
    res.clearCookie(SHOP_REFRESH_COOKIE, cookieBase);
    throw new AppError('SHOP_AUTH_REQUIRED');
  }
  const access = () => signShopToken(s.accountId, s.id, s.account.tokenVersion);
  if (s.refreshTokenHash !== hash) {
    const since = s.rotatedAt ? now.getTime() - s.rotatedAt.getTime() : Infinity;
    if (since < REUSE_GRACE_MS)
      return { accessToken: await access(), expiresIn: SHOP_ACCESS_TTL_SECONDS };
    await prisma.shopSession.update({ where: { id: s.id }, data: { revokedAt: now } });
    res.clearCookie(SHOP_REFRESH_COOKIE, cookieBase);
    throw new AppError('SHOP_AUTH_REQUIRED');
  }
  const next = randomToken(32);
  const r = await prisma.shopSession.updateMany({
    where: { id: s.id, refreshTokenHash: hash, revokedAt: null },
    data: { refreshTokenHash: sha256(next), previousTokenHash: hash, rotatedAt: now },
  });
  if (r.count) res.cookie(SHOP_REFRESH_COOKIE, next, { ...cookieBase, expires: s.expiresAt });
  return { accessToken: await access(), expiresIn: SHOP_ACCESS_TTL_SECONDS };
}

export async function logout(req: Request, res: Response): Promise<void> {
  const raw = cookieOf(req);
  if (raw) {
    const hash = sha256(raw);
    await prisma.shopSession.updateMany({
      where: { OR: [{ refreshTokenHash: hash }, { previousTokenHash: hash }], revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  res.clearCookie(SHOP_REFRESH_COOKIE, cookieBase);
}

// --- Limitlar ---

async function hit(key: string, max: number, windowSec: number): Promise<void> {
  const r = await redis.multi().incr(key).expire(key, windowSec, 'NX').ttl(key).exec();
  const n = Number(r?.[0]?.[1] ?? 0);
  if (n > max) {
    const ttl = Math.max(1, Number(r?.[2]?.[1] ?? windowSec));
    throw new AppError('RATE_LIMITED', {
      headers: { 'Retry-After': String(ttl) },
      details: { retryAfter: ttl },
    });
  }
}

// --- SMS kod (8.3.2) ---

let otpKey: Buffer | null = null;
function otpHash(phone: string, code: string): string {
  otpKey ??= Buffer.from(
    hkdfSync('sha256', decodeKey(env.ENCRYPTION_KEY)!, Buffer.alloc(0), 'shop-otp', 32),
  );
  return createHmac('sha256', otpKey).update(`${phone}:${code}`).digest('hex');
}

function phoneOf(raw: string): string {
  const p = normalizePhone(raw);
  if (!p) throw new AppError('CLIENT_PHONE_INVALID');
  return p.e164;
}

const otpStore = (purpose: string, phone: string) => `shop:otp:${purpose}:${phone}`;

/** Kod yaratish va yuborish. `purpose`: `login` yoki `phone:<accountId>`. */
export async function requestOtp(
  purpose: string,
  rawPhone: string,
  ctx: { ip: string; deviceId?: string | undefined },
) {
  const phone = phoneOf(rawPhone);
  const lim = await getSetting('shop.otp');
  await hit(`shop:otp:pm:${phone}`, lim.perPhonePerMinute, 60);
  await hit(`shop:otp:ph:${phone}`, lim.perPhonePerHour, 3600);
  await hit(`shop:otp:ip:${ctx.ip}`, lim.perDevicePerHour, 3600);
  if (ctx.deviceId) await hit(`shop:otp:dev:${ctx.deviceId}`, lim.perDevicePerHour, 3600);
  const code = String(randomInt(0, 10_000)).padStart(4, '0');
  const refId = randomToken(12);
  const tpl = await getSetting('shop.otpText');
  const text = tpl.uz.replace('{code}', code);
  const r = await sms.sendAutomated('SHOP_OTP', { refId, phone, text });
  if (r.status === 'SKIPPED') {
    if (r.reason === 'NOT_CONNECTED' && !isProd)
      logger.info({ phone, code }, "do'kon SMS kodi (SMS ulanmagan)");
    else throw new AppError('SHOP_SMS_UNAVAILABLE');
  }
  // Hash: `h` — kod xeshi, `wrong` — xato urinishlar (`OTP_CHECK` skriptida atomar oshiriladi).
  const key = otpStore(purpose, phone);
  await redis
    .multi()
    .del(key)
    .hset(key, 'h', otpHash(phone, code), 'wrong', '0')
    .expire(key, lim.ttlMinutes * 60)
    .exec();
}

/**
 * Kodni atomar tekshirish (Lua): xeshni solishtirish va xato sonini oshirish bitta qadamda. Aks holda
 * parallel so'rovlar bir xil `wrong`ni o'qib, `maxWrong` chegarasini chetlab o'tardi (4 xonali kodni
 * parallel so'rovlar bilan terib topish). Natija: 1 — to'g'ri, 0 — noto'g'ri, -1 — kod yo'q,
 * -2 — chegaraga yetdi (kod o'chirildi).
 */
const OTP_CHECK = `
local h = redis.call('HGET', KEYS[1], 'h')
if not h then return -1 end
if h == ARGV[1] then return 1 end
local wrong = redis.call('HINCRBY', KEYS[1], 'wrong', 1)
if wrong >= tonumber(ARGV[2]) then
  redis.call('DEL', KEYS[1])
  return -2
end
return 0
`;

/**
 * Kodni tekshirish. To'g'ri kod `consume()` chaqirilmaguncha sarflanmaydi (ism so'rash uchun).
 * Kod bir marta ishlaydi: sarflash Redis `DEL` bilan (ikki parallel so'rovdan bittasi o'tadi).
 */
async function checkOtp(
  purpose: string,
  phone: string,
  code: string,
): Promise<{ consume: () => Promise<boolean> }> {
  const key = otpStore(purpose, phone);
  const { maxWrong } = await getSetting('shop.otp');
  const r = Number(await redis.eval(OTP_CHECK, 1, key, otpHash(phone, code), maxWrong));
  if (r === -2) throw new AppError('SHOP_OTP_LOCKED');
  if (r !== 1) throw new AppError('SHOP_OTP_INVALID');
  return { consume: async () => (await redis.del(key)) === 1 };
}

export async function verifyPhoneOtp(
  purpose: string,
  rawPhone: string,
  code: string,
): Promise<string> {
  const phone = phoneOf(rawPhone);
  const c = await checkOtp(purpose, phone, code);
  if (!(await c.consume())) throw new AppError('SHOP_OTP_INVALID');
  return phone;
}

/** Lid manbasi (8.3.2): `MOBILE_APP`, segment va nom bo'yicha bitta. */
export async function ensureShopLeadSource(
  segment: Segment,
  purpose: 'signup' | 'order',
): Promise<string> {
  const name = (await getSetting('shop.leadNames'))[purpose];
  const find = () =>
    prisma.leadSource.findFirst({
      where: { type: 'MOBILE_APP', segment, name },
      select: { id: true },
    });
  const found = await find();
  if (found) return found.id;
  return transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`shop-lead:${segment}:${name}`}))`;
    const again = await tx.leadSource.findFirst({
      where: { type: 'MOBILE_APP', segment, name },
      select: { id: true },
    });
    if (again) return again.id;
    const s = await createLeadSource({ type: 'MOBILE_APP', segment, name }, SYSTEM_ACTOR, { tx });
    return s.id;
  });
}

async function retailAccountByPhone(phone: string) {
  const p = normalizePhone(phone)!;
  const rows = await prisma.$queryRaw<Array<{ id: string; clientId: string }>>`
    SELECT a.id, a."clientId" FROM "ShopAccount" a
    JOIN "ClientPhone" cp ON cp."clientId" = a."clientId"
    JOIN "Client" c ON c.id = a."clientId"
    WHERE a.kind = 'RETAIL' AND cp.segment = 'RETAIL' AND cp.key = ${p.key} AND c."deletedAt" IS NULL
    LIMIT 1`;
  return rows[0] ?? null;
}

/** `POST /shop/auth/otp/verify`. */
export async function verifyLogin(
  req: Request,
  res: Response,
  body: { phone: string; code: string; name?: string | undefined },
) {
  const phone = phoneOf(body.phone);
  const c = await checkOtp('login', phone, body.code);
  let acc = await retailAccountByPhone(phone);
  if (!acc && !body.name) throw new AppError('SHOP_NAME_REQUIRED');
  if (!(await c.consume())) throw new AppError('SHOP_OTP_INVALID');
  if (!acc) {
    const leadSourceId = await ensureShopLeadSource('RETAIL', 'signup');
    const lead = await ingestLead({
      segment: 'RETAIL',
      leadSourceId,
      channel: 'FORM',
      phones: [phone],
      name: body.name ?? null,
    });
    try {
      await prisma.shopAccount.create({ data: { clientId: lead.client.id, kind: 'RETAIL' } });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
    const a = await prisma.shopAccount.findUniqueOrThrow({ where: { clientId: lead.client.id } });
    acc = { id: a.id, clientId: a.clientId };
  }
  const a = await prisma.shopAccount.findUniqueOrThrow({ where: { id: acc.id } });
  // Optom hisobi bor mijoz dona segmentiga ko'chgan bo'lsa — SMS kod optom hisobni ochmaydi.
  if (a.kind !== 'RETAIL') throw segmentMismatch();
  if (a.isBlocked) throw new AppError('SHOP_ACCOUNT_BLOCKED');
  const tokens = await issueSession(a.id, a.tokenVersion, req, res);
  const v = await accountView(a.id);
  return { ...tokens, account: { id: v.id, kind: v.kind, name: v.name, phone: v.phone } };
}

/** `POST /shop/auth/login` (optom). Xato doim `401`; to'g'ri parol + blok → `403`. */
export async function wholesaleLogin(
  req: Request,
  res: Response,
  body: { login: string; password: string },
) {
  const lim = await getSetting('shop.wholesaleLoginLimit');
  const login = normalizeLogin(body.login);
  await hit(`shop:login:${req.ip ?? ''}:${login}`, lim.maxAttempts, lim.windowMinutes * 60);
  const a = await prisma.shopAccount.findFirst({ where: { login } });
  // Login yo'q bo'lsa ham bir xil vaqt (0.6.3): javob vaqtidan login borligini bilib bo'lmaydi.
  const ok = a?.passwordHash
    ? await verifyPassword(a.passwordHash, body.password)
    : await verifyDummy(body.password);
  if (!a || !ok) throw new AppError('SHOP_INVALID_CREDENTIALS');
  const segment = await clientSegmentOf(a.clientId);
  if (!segment || !kindMatchesSegment(a.kind, segment))
    throw new AppError('SHOP_INVALID_CREDENTIALS');
  if (a.isBlocked) throw new AppError('SHOP_ACCOUNT_BLOCKED');
  const tokens = await issueSession(a.id, a.tokenVersion, req, res);
  const v = await accountView(a.id);
  return { ...tokens, account: { id: v.id, kind: v.kind, name: v.name, phone: v.phone } };
}

export { accountView };
