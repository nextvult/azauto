import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  FORBIDDEN_FILE_EXTENSIONS,
  type FileKind,
  type FilePurpose,
  type FileStatus,
  type FileVisibility,
} from '@azauto/shared';
import { fileTypeFromFile } from 'file-type';
import sharp from 'sharp';
import { env } from '../../config/env.js';
import { isUserActor, type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { prisma, type Prisma, type Tx } from '../../lib/prisma.js';
import { newStorageKey, storage, workDir } from '../../lib/storage.js';

/**
 * `File` jadvali va `files` servisi (S.2.4, 2.11; egasi 2-modul). Boshqa modullar faylni faqat
 * shu servis orqali yaratadi va o'qiydi. Saqlash drayveri — `lib/storage` (0-modul).
 */

type Opts = { tx?: Tx };

export interface FileView {
  id: string;
  name: string;
  mime: string;
  size: number;
  kind: FileKind;
  status: FileStatus;
  visibility: FileVisibility;
  width?: number;
  height?: number;
  durationSec?: number;
  meta: Record<string, unknown>;
}

export const fileSelect = {
  id: true,
  storageKey: true,
  previewKey: true,
  originalName: true,
  mime: true,
  sizeBytes: true,
  kind: true,
  width: true,
  height: true,
  durationSec: true,
  status: true,
  purpose: true,
  visibility: true,
  ownerType: true,
  ownerId: true,
  clientId: true,
  uploadedById: true,
  meta: true,
  deletedAt: true,
} satisfies Prisma.FileSelect;
export type FileRow = Prisma.FileGetPayload<{ select: typeof fileSelect }>;

export function fileView(f: FileRow): FileView {
  return {
    id: f.id,
    name: f.originalName,
    mime: f.mime,
    size: Number(f.sizeBytes),
    kind: f.kind,
    status: f.status,
    visibility: f.visibility,
    ...(f.width != null ? { width: f.width } : {}),
    ...(f.height != null ? { height: f.height } : {}),
    ...(f.durationSec != null ? { durationSec: f.durationSec } : {}),
    meta: (f.meta ?? {}) as Record<string, unknown>,
  };
}

/** Foydalanuvchi bergan nom: yo'l va boshqaruv belgilari olinadi, 255 belgigacha. */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '').trim();
  return (clean || 'file').slice(0, 255);
}

const extOf = (name: string) => /\.([a-z0-9]{1,10})$/i.exec(name)?.[1]?.toLowerCase() ?? '';

const EXECUTABLE_MIMES = new Set([
  'application/x-msdownload',
  'application/x-msi',
  'application/x-elf',
  'application/x-mach-binary',
  'application/java-archive',
  'application/x-sh',
  'text/x-shellscript',
]);

/** Matnli fayl turini birinchi baytlardan taxmin qilish (`file-type` matnni aniqlamaydi). */
async function sniffText(path: string, name: string): Promise<string> {
  const fh = await open(path, 'r');
  try {
    const buf = Buffer.alloc(4096);
    const { bytesRead } = await fh.read(buf, 0, 4096, 0);
    const head = buf.subarray(0, bytesRead);
    if (head.includes(0)) return 'application/octet-stream';
    const text = head.toString('utf8');
    if (text.startsWith('#!')) return 'text/x-shellscript';
    if (/<svg[\s>]/i.test(text)) return 'image/svg+xml';
    if (/<!doctype html|<html[\s>]/i.test(text)) return 'text/html';
    if (extOf(name) === 'csv') return 'text/csv';
    if (extOf(name) === 'json') return 'application/json';
    return 'text/plain';
  } finally {
    await fh.close();
  }
}

export function kindOf(mime: string, opts: { asVoice?: boolean; kind?: FileKind } = {}): FileKind {
  if (opts.kind) return opts.kind;
  if (mime.startsWith('audio/')) return opts.asVoice ? 'VOICE' : 'AUDIO';
  if (mime.startsWith('video/')) return 'VIDEO';
  if (mime.startsWith('image/') && mime !== 'image/svg+xml') return 'IMAGE';
  return 'FILE';
}

export interface CreateFileInput {
  stream: Readable;
  name: string;
  /** Berilmasa tarkibdan aniqlanadi; berilsa ham tarkib ustun (brauzerga ishonilmaydi, 2.11.3). */
  mime?: string;
  purpose: FilePurpose;
  visibility?: FileVisibility;
  maxBytes: number;
  allowedMimes?: string[];
  clientId?: string | null;
  ownerType?: string;
  ownerId?: string;
  actor: ServiceActor;
  /** 2-modul ichki: ovozli xabar (`asVoice`), stiker. */
  asVoice?: boolean;
  kind?: FileKind;
}

class TooLarge extends Error {}

/** Oqimni vaqtinchalik faylga yozish: hajm limiti va SHA-256 bir vaqtda (xotiraga yuklanmaydi). */
async function spool(stream: Readable, maxBytes: number) {
  const tmp = join(workDir('tmp'), `upload-${randomUUID()}`);
  const hash = createHash('sha256');
  let size = 0;
  const guard = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length;
      if (size > maxBytes) return cb(new TooLarge());
      hash.update(chunk);
      cb(null, chunk);
    },
  });
  try {
    await pipeline(stream, guard, createWriteStream(tmp));
  } catch (err) {
    await rm(tmp, { force: true });
    // Qolgan baytlar o'qilmasa so'rov osilib qoladi.
    stream.resume();
    if (err instanceof TooLarge) {
      throw new AppError('FILE_TOO_LARGE', { details: { maxBytes } });
    }
    throw err;
  }
  return { tmp, size, sha256: hash.digest('hex') };
}

/** Fayl turini aniqlash va xavfli turlarni rad etish (2.11.3). */
async function detectMime(tmp: string, name: string): Promise<string> {
  const ft = await fileTypeFromFile(tmp);
  const mime = ft?.mime ?? (await sniffText(tmp, name));
  const ext = extOf(name);
  const forbidden =
    EXECUTABLE_MIMES.has(mime) ||
    (FORBIDDEN_FILE_EXTENSIONS as readonly string[]).includes(ft?.ext ?? '') ||
    (FORBIDDEN_FILE_EXTENSIONS as readonly string[]).includes(ext);
  if (forbidden) throw new AppError('FILE_TYPE_FORBIDDEN', { details: { mime, ext } });
  return mime;
}

/** `createFileFromStream` (S.2.4). */
export async function createFileFromStream(
  input: CreateFileInput,
  opts: Opts = {},
): Promise<FileView> {
  const name = sanitizeFileName(input.name);
  const { tmp, size, sha256 } = await spool(input.stream, input.maxBytes);
  try {
    const mime = await detectMime(tmp, name);
    if (input.allowedMimes && !input.allowedMimes.some((m) => matchMime(m, mime))) {
      throw new AppError('FILE_TYPE_FORBIDDEN', { details: { mime, allowed: input.allowedMimes } });
    }
    const kind = kindOf(mime, input);
    let dims: { width?: number; height?: number } = {};
    if (kind === 'IMAGE' || kind === 'STICKER') dims = await imageSize(tmp);
    const key = newStorageKey();
    await storage.put(key, createReadStream(tmp), { mime, size });
    const db = opts.tx ?? prisma;
    try {
      const row = await db.file.create({
        data: {
          storageKey: key,
          originalName: name,
          mime,
          sizeBytes: size,
          sha256,
          kind,
          width: dims.width ?? null,
          height: dims.height ?? null,
          status: 'READY',
          purpose: input.purpose,
          visibility: input.visibility ?? 'PRIVATE',
          ownerType: input.ownerType ?? null,
          ownerId: input.ownerId ?? null,
          clientId: input.clientId ?? null,
          uploadedById:
            input.actor && isUserActor(input.actor)
              ? input.actor.userId
              : (input.actor.userId ?? null),
        },
        select: fileSelect,
      });
      return fileView(row);
    } catch (err) {
      await storage.delete(key).catch(() => undefined);
      throw err;
    }
  } finally {
    await rm(tmp, { force: true });
  }
}

function matchMime(pattern: string, mime: string): boolean {
  return pattern.endsWith('/*') ? mime.startsWith(pattern.slice(0, -1)) : pattern === mime;
}

async function imageSize(path: string): Promise<{ width?: number; height?: number }> {
  try {
    const m = await sharp(path).metadata();
    return { ...(m.width ? { width: m.width } : {}), ...(m.height ? { height: m.height } : {}) };
  } catch {
    return {};
  }
}

/** 2-modul ichki: kiruvchi media uchun `PENDING` fayl (2.10.4, 4-qadam). */
export async function createPendingFile(
  input: { name: string; mime?: string; purpose: FilePurpose; kind: FileKind; clientId: string },
  opts: Opts = {},
): Promise<FileRow> {
  return (opts.tx ?? prisma).file.create({
    data: {
      storageKey: newStorageKey(),
      originalName: sanitizeFileName(input.name),
      mime: input.mime ?? 'application/octet-stream',
      sizeBytes: 0,
      sha256: '',
      kind: input.kind,
      status: 'PENDING',
      purpose: input.purpose,
      clientId: input.clientId,
    },
    select: fileSelect,
  });
}

/** `PENDING` faylni oqim bilan to'ldirish → `READY` (2.11.5). */
export async function completePendingFile(
  id: string,
  stream: Readable,
  hint: { mime?: string; name?: string; maxBytes: number },
): Promise<FileRow> {
  const f = await prisma.file.findUniqueOrThrow({ where: { id }, select: fileSelect });
  const name = hint.name ? sanitizeFileName(hint.name) : f.originalName;
  const { tmp, size, sha256 } = await spool(stream, hint.maxBytes);
  try {
    const ft = await fileTypeFromFile(tmp);
    const mime = ft?.mime ?? hint.mime ?? (await sniffText(tmp, name));
    const kind = f.kind === 'VOICE' || f.kind === 'STICKER' ? f.kind : kindOf(mime);
    const dims = kind === 'IMAGE' || kind === 'STICKER' ? await imageSize(tmp) : {};
    await storage.put(f.storageKey, createReadStream(tmp), { mime, size });
    return prisma.file.update({
      where: { id },
      data: {
        status: 'READY',
        mime,
        originalName: name,
        sizeBytes: size,
        sha256,
        kind,
        width: dims.width ?? null,
        height: dims.height ?? null,
      },
      select: fileSelect,
    });
  } finally {
    await rm(tmp, { force: true });
  }
}

/** Mediani yuklab olish urinishlari tugadi (2.11.5): `FAILED`. */
export async function failPendingFile(id: string): Promise<void> {
  await prisma.file.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'FAILED' } });
}

/** 480 px WebP ko'rinish (2.11.3). Worker (`media` navbati) chaqiradi. */
export async function generatePreview(id: string): Promise<boolean> {
  const f = await prisma.file.findUnique({ where: { id }, select: fileSelect });
  if (!f || f.deletedAt || f.status !== 'READY' || (f.kind !== 'IMAGE' && f.kind !== 'STICKER'))
    return false;
  if (f.previewKey) return true;
  const { body } = await storage.get(f.storageKey);
  const chunks: Buffer[] = [];
  for await (const c of body) chunks.push(c as Buffer);
  try {
    const out = await sharp(Buffer.concat(chunks))
      .rotate()
      .resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    const key = `${f.storageKey}-preview`;
    await storage.put(key, out, { mime: 'image/webp', size: out.length });
    await prisma.file.update({ where: { id }, data: { previewKey: key } });
    return true;
  } catch (err) {
    logger.warn({ err, fileId: id }, "ko'rinish (preview) yasalmadi");
    return false;
  }
}

export async function getFileRow(id: string, opts: Opts = {}): Promise<FileRow | null> {
  const f = await (opts.tx ?? prisma).file.findUnique({ where: { id }, select: fileSelect });
  return f && !f.deletedAt ? f : null;
}

/** `getFile` (S.2.4). */
export async function getFile(id: string, opts: Opts = {}): Promise<FileView | null> {
  const f = await getFileRow(id, opts);
  return f ? fileView(f) : null;
}

/** `openFileStream` (S.2.4). */
export async function openFileStream(
  id: string,
  range?: { start: number; end?: number },
  variant: 'original' | 'preview' = 'original',
): Promise<{ body: Readable; size: number; mime: string }> {
  const f = await getFileRow(id);
  if (!f) throw new AppError('FILE_NOT_FOUND');
  if (f.status !== 'READY') throw new AppError('FILE_NOT_READY');
  const usePreview = variant === 'preview' && !!f.previewKey;
  const { body, size } = await storage.get(usePreview ? f.previewKey! : f.storageKey, range);
  return { body, size, mime: usePreview ? 'image/webp' : f.mime };
}

/** `attachFile` (S.2.4): biriktirilgan fayl tozalanmaydi. */
export async function attachFile(
  id: string,
  owner: { ownerType: string; ownerId: string; clientId?: string },
  opts: Opts = {},
): Promise<void> {
  await (opts.tx ?? prisma).file.update({
    where: { id },
    data: {
      ownerType: owner.ownerType,
      ownerId: owner.ownerId,
      ...(owner.clientId ? { clientId: owner.clientId } : {}),
    },
  });
}

/** `setFileMeta` (S.2.4): JSONB `||`. */
export async function setFileMeta(
  id: string,
  patch: Record<string, unknown>,
  opts: Opts = {},
): Promise<void> {
  await (opts.tx ?? prisma).$executeRaw`
    UPDATE "File" SET meta = meta || ${JSON.stringify(patch)}::jsonb WHERE id = ${id}::uuid`;
}

/** `deleteFile` (S.2.4): yumshoq. Saqlash joyidagi nusxa tozalash ishida o'chadi. */
export async function deleteFile(id: string, opts: Opts = {}): Promise<void> {
  await (opts.tx ?? prisma).file.updateMany({
    where: { id, deletedAt: null },
    data: { deletedAt: new Date() },
  });
}

/** Boshqa mijozga yuborishda (2.7.6): o'sha `storageKey`ga ishora qiluvchi yangi qator. */
export async function cloneFileForClient(id: string, clientId: string, tx: Tx): Promise<FileRow> {
  const f = await tx.file.findUniqueOrThrow({ where: { id } });
  const { id: _id, createdAt: _c, deletedAt: _d, ownerType: _ot, ownerId: _oi, ...rest } = f;
  return tx.file.create({
    data: { ...rest, meta: rest.meta as Prisma.InputJsonValue, clientId },
    select: fileSelect,
  });
}

// --- Imzolangan havola (2.11.4) ---

export const FILE_URL_TTL_SEC = 12 * 3600;

function hmacOf(data: string): string {
  return createHmac('sha256', env.FILE_URL_SECRET).update(data).digest('base64url');
}

/** Ruxsat tekshirilmaydi — chaqiruvchi (xabar DTO'si) allaqachon ko'rish huquqini tekshirgan. */
export function signFileToken(
  fileId: string,
  who: { userId: string; sessionId: string },
  ttlSec = FILE_URL_TTL_SEC,
): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const data = Buffer.from(JSON.stringify([fileId, who.userId, who.sessionId, exp])).toString(
    'base64url',
  );
  return `${data}.${hmacOf(data)}`;
}

export function fileContentUrl(fileId: string, token: string, variant?: 'preview'): string {
  return `/api/v1/files/${fileId}/content?t=${token}${variant ? `&v=${variant}` : ''}`;
}

export function verifyFileToken(
  fileId: string,
  token: string,
): { userId: string; sessionId: string } | null {
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = Buffer.from(hmacOf(data));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const [f, u, s, exp] = JSON.parse(Buffer.from(data, 'base64url').toString()) as [
      string,
      string,
      string,
      number,
    ];
    if (f !== fileId || exp * 1000 < Date.now()) return null;
    return { userId: u, sessionId: s };
  } catch {
    return null;
  }
}

/**
 * `signFileUrl` (S.2.4). Ruxsat havola yaratilayotganda tekshiriladi (2.11.4): fayl ko'rish
 * huquqi bor mijozga tegishli yoki o'zi yuklagan; `ADMIN_NOTE` fayli faqat ruxsat bilan.
 */
export async function signFileUrl(
  id: string,
  actor: ServiceActor,
  o: { ttlSec?: number } = {},
): Promise<string> {
  const f = await getFileRow(id);
  if (!f) throw new AppError('FILE_NOT_FOUND');
  if (f.visibility === 'PUBLIC') return publicFileUrl(id);
  if (!isUserActor(actor)) throw new AppError('FORBIDDEN');
  if (f.uploadedById !== actor.userId) {
    if (f.clientId) {
      const c = await prisma.client.findFirst({
        where: { id: f.clientId, segment: actor.segment, deletedAt: null },
        select: { id: true },
      });
      if (!c) throw new AppError('FILE_NOT_FOUND');
      if (!actor.permissions.has('messages.adminNotes')) {
        const adminOnly = await prisma.message.count({
          where: { fileId: id, type: 'ADMIN_NOTE' },
        });
        if (adminOnly) throw new AppError('FORBIDDEN');
      }
    } else if (f.purpose === 'CHAT_UPLOAD') {
      throw new AppError('FILE_NOT_FOUND');
    }
  }
  return fileContentUrl(id, signFileToken(id, actor, o.ttlSec));
}

/** `publicFileUrl` (S.2.4): `PUBLIC` fayl uchun tokensiz havola (2.11.6). */
export function publicFileUrl(id: string, variant: 'original' | 'preview' = 'original'): string {
  return `/api/public/files/${id}${variant === 'preview' ? '?v=preview' : ''}`;
}

// --- Tozalash (2.11.3, `2.files.unattached`) ---

/** Hech bir xabar, qoralama va egaga biriktirilmagan, 24 soatdan eski fayllar. */
export async function purgeUnattachedFiles(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - 24 * 3600_000);
  const rows = await prisma.$queryRaw<
    Array<{ id: string; storageKey: string; previewKey: string | null }>
  >`
    SELECT f.id, f."storageKey", f."previewKey" FROM "File" f
    WHERE f."deletedAt" IS NULL AND f."ownerType" IS NULL AND f."createdAt" < ${before}
      AND NOT EXISTS (SELECT 1 FROM "Message" m WHERE m."fileId" = f.id)
      AND NOT EXISTS (SELECT 1 FROM "MessageDraft" d WHERE f.id = ANY (d."fileIds"))
    LIMIT 1000`;
  for (const r of rows) {
    await prisma.file.update({ where: { id: r.id }, data: { deletedAt: now } });
    // Boshqa qator shu kalitga ishora qilmasa (forward nusxasi) saqlash joyidan o'chadi.
    const shared = await prisma.file.count({
      where: { storageKey: r.storageKey, deletedAt: null },
    });
    if (!shared) {
      await storage.delete(r.storageKey).catch(() => undefined);
      if (r.previewKey) await storage.delete(r.previewKey).catch(() => undefined);
    }
  }
  return rows.length;
}

/** Test va tozalash uchun: lokal fayl hajmi. */
export async function fileSizeOnDisk(path: string): Promise<number | null> {
  return (await stat(path).catch(() => null))?.size ?? null;
}

export function bufferStream(buf: Buffer): Readable {
  return Readable.from([buf]);
}
