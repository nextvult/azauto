import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Webhook imzo tekshiruvi yordamchilari (9.2.3). Hammasi vaqt-xavfsiz (`timingSafeEqual`):
 * uzunlik farqli bo'lsa ham xesh orqali solishtiriladi, shunda vaqt bo'yicha sir chiqmaydi.
 */

/** Ikki satrni vaqt-xavfsiz solishtirish (uzunlikdan qat'i nazar). */
export function safeCompare(a: string | undefined | null, b: string | undefined | null): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ha = createHash('sha256').update(a, 'utf8').digest();
  const hb = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

/** Meta: `X-Hub-Signature-256: sha256=HMAC(appSecret, rawBody)`. */
export function verifyMetaSignature(
  rawBody: Buffer | undefined,
  header: string | undefined,
  appSecret: string,
): boolean {
  if (!rawBody || !header || !header.startsWith('sha256=') || !appSecret) return false;
  const expected = createHmac('sha256', appSecret).update(rawBody).digest('hex');
  return safeCompare(header.slice(7).toLowerCase(), expected);
}

/** Telegram: `X-Telegram-Bot-Api-Secret-Token` = `setWebhook`dagi sir. */
export function verifyTelegramSecret(header: string | undefined, secret: string): boolean {
  return safeCompare(header, secret);
}

/** Payme: `Authorization: Basic base64("Paycom:{key}")`. */
export function verifyPaymeAuth(header: string | undefined, keys: string[]): boolean {
  if (!header?.startsWith('Basic ')) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8');
  } catch {
    return false;
  }
  const i = decoded.indexOf(':');
  if (i < 0) return false;
  const login = decoded.slice(0, i);
  const pass = decoded.slice(i + 1);
  // Hamma kalitlar tekshiriladi (test va asosiy) — erta chiqish yo'q.
  let ok = false;
  for (const k of keys) if (k && safeCompare(pass, k)) ok = true;
  return safeCompare(login, 'Paycom') && ok;
}

/** Click: `sign_string = md5(click_trans_id + service_id + secretKey + merchant_trans_id + [merchant_prepare_id] + amount + action + sign_time)`. */
export function clickSign(p: {
  clickTransId: string;
  serviceId: string;
  secretKey: string;
  merchantTransId: string;
  merchantPrepareId?: string;
  amount: string;
  action: string;
  signTime: string;
}): string {
  return createHash('md5')
    .update(
      p.clickTransId +
        p.serviceId +
        p.secretKey +
        p.merchantTransId +
        (p.merchantPrepareId ?? '') +
        p.amount +
        p.action +
        p.signTime,
      'utf8',
    )
    .digest('hex');
}

export const sha256Hex = (v: string) => createHash('sha256').update(v, 'utf8').digest('hex');
export const hmacSha256Hex = (key: string, v: string | Buffer) =>
  createHmac('sha256', key).update(v).digest('hex');
