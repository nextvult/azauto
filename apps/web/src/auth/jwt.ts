/**
 * JWT payload'ini o'qish — faqat vaqt (`exp`) uchun (F.4.3.9).
 * Imzo tekshirilmaydi: buni server qiladi, frontend faqat oldindan yangilash vaqtini biladi.
 */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    const json: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof json === 'object' && json !== null && !Array.isArray(json)
      ? (json as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** `exp` (Unix soniya) yoki `null`. */
export function getJwtExp(token: string): number | null {
  const exp = decodeJwtPayload(token)?.exp;
  return typeof exp === 'number' && Number.isFinite(exp) ? exp : null;
}

/** `iat` (Unix soniya) yoki `null`. */
export function getJwtIat(token: string): number | null {
  const iat = decodeJwtPayload(token)?.iat;
  return typeof iat === 'number' && Number.isFinite(iat) ? iat : null;
}
