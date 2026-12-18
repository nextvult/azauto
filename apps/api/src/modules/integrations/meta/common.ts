import type { MessageType } from '@azauto/shared';
import type { SendResult } from '../../conversations/channels.js';
import { HttpError } from '../core/http.js';
import { GraphError } from './graph.js';

/** Meta kanallari uchun umumiy yordamchilar. */

/** Matnni `max` belgidan bo'lish: avval qator, keyin bo'shliq chegarasida (9.6.6, 900). */
export function splitText(text: string, max: number): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut < max * 0.5) cut = rest.lastIndexOf(' ', max);
    if (cut < max * 0.5) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Xatoni `SendResult` ga aylantirish. */
export function failOf(err: unknown, detail?: string): Extract<SendResult, { ok: false }> {
  if (err instanceof HttpError) {
    if (err.kind === 'CONNECT')
      return { ok: false, reason: 'NETWORK_ERROR', retryable: true, detail: err.message };
    if (err.kind === 'BLOCKED')
      return { ok: false, reason: 'PROVIDER_ERROR', retryable: false, detail: err.message };
    return {
      ok: false,
      reason: 'NETWORK_ERROR',
      retryable: false,
      ambiguous: true,
      detail: err.message,
    };
  }
  if (err instanceof GraphError) {
    const d = detail ?? `META_${err.code ?? err.status}: ${err.message}`.slice(0, 300);
    if (err.cls === 'AUTH')
      return { ok: false, reason: 'CHANNEL_DISCONNECTED', retryable: false, detail: d };
    if (err.cls === 'RETRYABLE')
      return { ok: false, reason: 'RATE_LIMITED', retryable: true, detail: d };
    // 551 / 2018001 / 100 subcode 2018001 — foydalanuvchi topilmadi.
    if (err.code === 551 || err.subcode === 2018001 || err.subcode === 2534014)
      return { ok: false, reason: 'RECIPIENT_NOT_FOUND', retryable: false, detail: d };
    if (err.subcode === 2018278 || err.subcode === 2534022)
      return { ok: false, reason: 'WINDOW_EXPIRED', retryable: false, detail: d };
    return { ok: false, reason: 'PROVIDER_ERROR', retryable: false, detail: d };
  }
  return {
    ok: false,
    reason: 'PROVIDER_ERROR',
    retryable: false,
    detail: (err instanceof Error ? err.message : String(err)).slice(0, 300),
  };
}

/** Messenger/Instagram `attachment.type`. */
export function attachmentTypeOf(t: MessageType): 'image' | 'video' | 'audio' | 'file' | null {
  switch (t) {
    case 'IMAGE':
    case 'STICKER':
      return 'image';
    case 'VIDEO':
      return 'video';
    case 'AUDIO':
    case 'VOICE':
      return 'audio';
    case 'FILE':
      return 'file';
    default:
      return null;
  }
}

/** Messenger/Instagram kiruvchi `attachments[].type` → `MessageType`. */
export function messageTypeOf(t: string | undefined): MessageType {
  switch (t) {
    case 'image':
      return 'IMAGE';
    case 'video':
    case 'ig_reel':
    case 'reel':
      return 'VIDEO';
    case 'audio':
      return 'AUDIO';
    case 'file':
      return 'FILE';
    case 'sticker':
      return 'STICKER';
    case 'location':
      return 'LOCATION';
    default:
      return 'FILE';
  }
}

export const mapLink = (lat: number, lng: number, label?: string) =>
  `${label ? `${label}\n` : ''}https://maps.google.com/?q=${lat},${lng}`;

export const tsOf = (v: unknown): Date => {
  const n = typeof v === 'number' ? v : Number(v);
  if (Number.isFinite(n) && n > 0) return new Date(n < 1e12 ? n * 1000 : n);
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? new Date() : d;
};

export const asObj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
export const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined;
