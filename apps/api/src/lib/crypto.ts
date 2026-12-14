import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { decodeKey, env } from '../config/env.js';

/**
 * AES-256-GCM (A.6): kanal tokenlari va boshqa maxfiy qiymatlarni bazada saqlash uchun.
 * Format: `v1.<iv>.<tag>.<shifrlangan>` (base64url).
 */
const VERSION = 'v1';
const IV_BYTES = 12;

function key(): Buffer {
  const k = decodeKey(env.ENCRYPTION_KEY);
  if (!k || k.length !== 32) throw new Error('ENCRYPTION_KEY 32 bayt emas');
  return k;
}

export function encrypt(plaintext: string, aad?: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  if (aad) cipher.setAAD(Buffer.from(aad, 'utf8'));
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv, tag, enc]
    .map((p) => (typeof p === 'string' ? p : p.toString('base64url')))
    .join('.');
}

export function decrypt(payload: string, aad?: string): string {
  const parts = payload.split('.');
  if (parts.length !== 4 || parts[0] !== VERSION)
    throw new Error("Shifrlangan qiymat formati noto'g'ri");
  const [, ivB, tagB, encB] = parts as [string, string, string, string];
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(ivB, 'base64url'));
  if (aad) decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(Buffer.from(tagB, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encB, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

/** Tasodifiy token (refresh token: 32 bayt, base64url). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
