import { FORBIDDEN_FILE_EXTENSIONS, type MessageType } from '@azauto/shared';
import type { Message, MessageFile } from '../types';
import type { ChatMessage, ComposeTarget, UploadedFile } from './types';

// Chatning sof yordamchilari (testlanadi, React'siz).

/** Kompaniya vaqt zonasidagi kun (`YYYY-MM-DD`) — kun ajratgichi uchun (F.12.1). */
export function dayKey(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export type Row =
  | { kind: 'day'; key: string; day: string; iso: string }
  | { kind: 'unread'; key: string }
  | { kind: 'message'; key: string; message: ChatMessage };

/**
 * Virtual ro'yxat qatorlari: kun ajratgichlari va «o'qilmagan xabarlar» chizig'i (manba 2.2).
 * Chiziq chat ochilgandagi `lastReadAt` dan keyingi birinchi kiruvchi xabar oldiga qo'yiladi.
 */
export function buildRows(
  messages: readonly ChatMessage[],
  timeZone: string,
  lastReadAt: string | null,
): Row[] {
  const rows: Row[] = [];
  let prevDay = '';
  let unreadPlaced = !lastReadAt;
  for (const m of messages) {
    const day = dayKey(m.occurredAt, timeZone);
    if (day !== prevDay) {
      rows.push({ kind: 'day', key: `day:${day}`, day, iso: m.occurredAt });
      prevDay = day;
    }
    if (!unreadPlaced && m.direction === 'IN' && !m.local && m.occurredAt > lastReadAt!) {
      rows.push({ kind: 'unread', key: 'unread' });
      unreadPlaced = true;
    }
    rows.push({
      kind: 'message',
      key: m.local ? `local:${m.local.clientMessageId}` : m.id,
      message: m,
    });
  }
  return rows;
}

const extOf = (name: string) => {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
};

export type FileKindGroup = 'image' | 'video' | 'audio' | 'file';
export function fileGroup(mime: string): FileKindGroup {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'file';
}

export type FileRejection = 'forbidden' | 'tooLarge' | 'unsupported' | 'tooMany';

/**
 * Yuklashdan oldingi tekshiruv (2.11.3, 2.7.2-3): bajariladigan fayl, hajm (sozlama va kanal
 * limitining kichigi), kanal turni qabul qilmasa. Server ham tekshiradi — bu faqat tezkor javob.
 */
export function checkFile(
  file: { name: string; size: number; type: string },
  o: { maxBytes: number; target: ComposeTarget | null },
): FileRejection | null {
  if ((FORBIDDEN_FILE_EXTENSIONS as readonly string[]).includes(extOf(file.name))) {
    return 'forbidden';
  }
  if (file.size > o.maxBytes) return 'tooLarge';
  if (o.target && !o.target.supports[fileGroup(file.type || '')]) return 'unsupported';
  return null;
}

/** Yuklash limiti: `files.maxUploadBytes` va (xabar rejimida) kanal limitining kichigi. */
export function uploadLimit(settingBytes: number, target: ComposeTarget | null): number {
  return target ? Math.min(settingBytes, target.maxFileBytes) : settingBytes;
}

export function formatBytes(n: number, locale: string): string {
  const mb = n / (1024 * 1024);
  if (mb >= 1)
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(mb)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** `@` dan keyingi so'rovning eng katta uzunligi va so'z soni (ism-familiya yozib topish uchun). */
const MENTION_MAX_CHARS = 30;
const MENTION_MAX_WORDS = 3;

/**
 * Kursor oldidagi `@so'z` (izoh rejimida `@mention` menyusi uchun). So'rov bo'sh joyni ham o'z ichiga
 * oladi («@T3 Op»), lekin ko'pi bilan 30 belgi va 3 so'z; qator uzilishi so'rovni tugatadi.
 */
export function mentionQuery(text: string, caret: number): { query: string; start: number } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at < 0) return null;
  if (at > 0 && !/\s/u.test(before.charAt(at - 1))) return null;
  const query = before.slice(at + 1);
  if (query.length > MENTION_MAX_CHARS) return null;
  if (!/^[\p{L}\p{N}_ ]*$/u.test(query)) return null;
  if (query.split(' ').filter(Boolean).length > MENTION_MAX_WORDS) return null;
  return { query, start: at };
}

/** Matnda hali turgan `@Ism` lar → id'lar (2.9.3: so'rovda `mentions: uuid[]`). */
export function collectMentions(
  text: string,
  picked: ReadonlyArray<{ id: string; name: string }>,
): string[] {
  return [...new Set(picked.filter((p) => text.includes(`@${p.name}`)).map((p) => p.id))];
}

/** `/buyruq` rejimi: matn `/` bilan boshlanadi va bo'sh joysiz (manba 2.10). */
export function quickReplyQuery(text: string): string | null {
  const m = /^\/(\S*)$/.exec(text);
  return m ? (m[1] ?? '').toLowerCase() : null;
}

/** Yuklangan fayl → pufakdagi fayl ko'rinishi (optimistic xabar uchun). */
export function toMessageFile(f: UploadedFile): MessageFile {
  return {
    id: f.id,
    name: f.name,
    mime: f.mime,
    size: f.size,
    kind: f.kind,
    status: 'READY',
    url: f.url,
    previewUrl: f.previewUrl ?? null,
    width: null,
    height: null,
    durationSec: null,
  };
}

const KIND_TYPE: Record<string, MessageType> = {
  IMAGE: 'IMAGE',
  VIDEO: 'VIDEO',
  AUDIO: 'AUDIO',
  VOICE: 'VOICE',
  STICKER: 'STICKER',
};
export function typeForFile(kind: string): MessageType {
  return KIND_TYPE[kind] ?? 'FILE';
}

/** Iqtibos va forward uchun xabarning qisqa matni. */
export function messageSnippet(m: Pick<Message, 'text' | 'file'>): string | null {
  return m.text ?? m.file?.name ?? null;
}

/** Pufak ko'rinishi (manba 2.2): kiruvchi / chiquvchi / ichki izoh / admin izohi / tizim. */
export function bubbleKind(
  m: Pick<Message, 'type' | 'authorType' | 'direction'>,
): 'in' | 'out' | 'note' | 'admin-note' | 'system' {
  if (m.type === 'EVENT' || m.authorType === 'SYSTEM') return 'system';
  if (m.type === 'ADMIN_NOTE') return 'admin-note';
  if (m.direction === 'INTERNAL') return 'note';
  return m.direction === 'IN' ? 'in' : 'out';
}
