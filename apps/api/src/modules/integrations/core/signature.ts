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

export const sha256Hex = (v: string) => createHash('sha256').update(v, 'utf8').digest('hex');
export const hmacSha256Hex = (key: string, v: string | Buffer) =>
  createHmac('sha256', key).update(v).digest('hex');
