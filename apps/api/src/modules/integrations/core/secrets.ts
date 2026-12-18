import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { decodeKey, env } from '../../../config/env.js';

/**
 * Maxfiy kalitlar (9.2.2, A.6): AES-256-GCM, har yozishda yangi 12 baytli IV.
 * Format: `v1.{keyId}.{iv}.{authTag}.{ciphertext}` (base64url).
 * AAD = `"{integrationId}:{kind}"` — shifrlangan qiymatni boshqa qatorga ko'chirib bo'lmaydi.
 * Kalit almashtirish: `ENCRYPTION_KEY` + `ENCRYPTION_KEY_ID` (joriy), `ENCRYPTION_KEYS_OLD`
 * (`id:base64,…` — faqat o'qish uchun). `pnpm secrets:rotate` hammasini joriy kalitga o'tkazadi.
 */

const VERSION = 'v1';

function keyring(): { currentId: string; keys: Map<string, Buffer> } {
  const keys = new Map<string, Buffer>();
  for (const part of env.ENCRYPTION_KEYS_OLD.split(',')) {
    const t = part.trim();
    if (!t) continue;
    const i = t.indexOf(':');
    if (i <= 0) throw new Error('ENCRYPTION_KEYS_OLD formati: id:base64');
    const k = decodeKey(t.slice(i + 1));
    if (!k || k.length !== 32)
      throw new Error(`ENCRYPTION_KEYS_OLD: ${t.slice(0, i)} 32 bayt emas`);
    keys.set(t.slice(0, i), k);
  }
  const cur = decodeKey(env.ENCRYPTION_KEY);
  if (!cur || cur.length !== 32) throw new Error('ENCRYPTION_KEY 32 bayt emas');
  keys.set(env.ENCRYPTION_KEY_ID, cur);
  return { currentId: env.ENCRYPTION_KEY_ID, keys };
}

export const aadOf = (integrationId: string, kind: string) => `${integrationId}:${kind}`;

export function encryptSecrets(value: Record<string, string>, aad: string): string {
  const { currentId, keys } = keyring();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keys.get(currentId)!, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const enc = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return [
    VERSION,
    currentId,
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    enc.toString('base64url'),
  ].join('.');
}

export function decryptSecrets(payload: string, aad: string): Record<string, string> {
  const parts = payload.split('.');
  if (parts.length !== 5 || parts[0] !== VERSION) throw new Error('SECRETS_FORMAT');
  const [, keyId, ivB, tagB, encB] = parts as [string, string, string, string, string];
  const key = keyring().keys.get(keyId);
  if (!key) throw new Error(`SECRETS_KEY_UNKNOWN:${keyId}`);
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB, 'base64url'), {
    authTagLength: 16,
  });
  d.setAAD(Buffer.from(aad, 'utf8'));
  // GCM: qisqartirilgan teg qabul qilinmaydi (aks holda soxtalashtirish osonlashadi).
  const tag = Buffer.from(tagB, 'base64url');
  if (tag.length !== 16) throw new Error('SECRETS_FORMAT');
  d.setAuthTag(tag);
  const json = Buffer.concat([d.update(Buffer.from(encB, 'base64url')), d.final()]).toString(
    'utf8',
  );
  return JSON.parse(json) as Record<string, string>;
}

/** Qiymat joriy kalit bilan shifrlanganmi (`secrets:rotate` uchun). */
export function isCurrentKey(payload: string): boolean {
  return payload.split('.')[1] === env.ENCRYPTION_KEY_ID;
}
