import type { Readable } from 'node:stream';
import { isInlineMime } from '@azauto/shared';
import busboy from 'busboy';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { storage } from '../../lib/storage.js';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { validate, validated } from '../../middleware/validate.js';
import { loadSessionState } from '../auth/session.service.js';
import { getSetting } from '../settings/settings.service.js';
import {
  createFileFromStream,
  fileContentUrl,
  getFileRow,
  signFileToken,
  verifyFileToken,
  type FileRow,
  type FileView,
} from './files.service.js';

/** 2.11.3–2.11.6: yuklash, imzolangan yuklab olish, ochiq fayllar. */

const idParams = z.object({ id: z.uuid() });
const contentRequest = {
  params: idParams,
  query: z.object({ t: z.string().min(10).max(1000), v: z.enum(['preview']).optional() }),
};
const publicRequest = { params: idParams, query: z.object({ v: z.enum(['preview']).optional() }) };

/** 2.11.4: RFC 5987 bo'yicha fayl nomi. */
export function contentDisposition(mime: string, name: string): string {
  const type = isInlineMime(mime) ? 'inline' : 'attachment';
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

function parseRange(
  header: string | undefined,
  size: number,
): { start: number; end: number } | null {
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header) : null;
  if (!m || (!m[1] && !m[2])) return null;
  let start: number;
  let end: number;
  if (!m[1]) {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  }
  if (start > end || start >= size) return null;
  return { start, end };
}

async function sendFile(
  req: Request,
  res: Response,
  f: FileRow,
  variant: 'original' | 'preview',
  cache: string,
): Promise<void> {
  if (f.status !== 'READY') throw new AppError('FILE_NOT_READY');
  const usePreview = variant === 'preview' && !!f.previewKey;
  const key = usePreview ? f.previewKey! : f.storageKey;
  const mime = usePreview ? 'image/webp' : f.mime;
  const disposition = contentDisposition(mime, f.originalName);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', 'sandbox');
  res.setHeader('Cache-Control', cache);
  // s3: qisqa muddatli imzolangan havolaga yo'naltirish (5 daqiqa).
  if (storage.signedGetUrl) {
    res.redirect(302, await storage.signedGetUrl(key, 300, disposition));
    return;
  }
  const head = await storage.head(key);
  if (!head) throw new AppError('FILE_NOT_FOUND');
  const range = parseRange(req.get('range'), head.size);
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Disposition', disposition);
  res.setHeader('Accept-Ranges', 'bytes');
  let body: Readable;
  if (range) {
    res.status(206);
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${head.size}`);
    res.setHeader('Content-Length', String(range.end - range.start + 1));
    body = (await storage.get(key, range)).body;
  } else {
    res.setHeader('Content-Length', String(head.size));
    body = (await storage.get(key)).body;
  }
  await new Promise<void>((resolve, reject) => {
    body.on('error', reject);
    res.on('finish', resolve);
    res.on('close', resolve);
    body.pipe(res);
  });
}

/** `GET /api/v1/files/:id/content?t=` — imzo, muddat va ochiq sessiya (2.11.4). */
const content: RequestHandler = async (req, res) => {
  const { params, query } = validated(req, contentRequest);
  const who = verifyFileToken(params.id, query.t);
  if (!who) throw new AppError('FILE_URL_INVALID');
  try {
    const s = await loadSessionState(who.sessionId);
    if (s.userId !== who.userId || !s.isActive || s.expiresAt <= Date.now()) throw new Error('x');
  } catch {
    throw new AppError('FILE_URL_INVALID');
  }
  const f = await getFileRow(params.id);
  if (!f) throw new AppError('FILE_NOT_FOUND');
  await sendFile(req, res, f, query.v ?? 'original', 'private, max-age=3600');
};

/** Yuklangan fayl javobi (2.11.3). */
export function uploadView(f: FileView, actor: Actor) {
  const t = signFileToken(f.id, actor);
  return {
    id: f.id,
    name: f.name,
    mime: f.mime,
    size: f.size,
    kind: f.kind,
    url: fileContentUrl(f.id, t),
    ...(f.kind === 'IMAGE' ? { previewUrl: fileContentUrl(f.id, t, 'preview') } : {}),
  };
}

/** `POST /api/v1/files`: multipart, bitta `file` maydoni, ixtiyoriy `clientId`, `asVoice`. */
const upload: RequestHandler = async (req, res) => {
  const actor = actorOf(req);
  if (!req.is('multipart/form-data')) throw validationError({ file: ['MULTIPART_REQUIRED'] });
  const maxBytes = await getSetting('files.maxUploadBytes');
  const fields: Record<string, string> = {};
  const result = await new Promise<FileView>((resolve, reject) => {
    let started = false;
    let bb: busboy.Busboy;
    try {
      bb = busboy({ headers: req.headers, limits: { files: 1, fields: 10, fieldSize: 1000 } });
    } catch {
      reject(validationError({ file: ['MULTIPART_INVALID'] }));
      return;
    }
    bb.on('field', (name, value) => {
      fields[name] = value;
    });
    bb.on('file', (name, stream, info) => {
      if (name !== 'file' || started) {
        stream.resume();
        return;
      }
      started = true;
      void (async () => {
        const clientId = fields.clientId || null;
        if (clientId) {
          if (!z.uuid().safeParse(clientId).success)
            throw validationError({ clientId: ['INVALID'] });
          const c = await prisma.client.findFirst({
            where: { id: clientId, segment: actor.segment, deletedAt: null },
            select: { id: true },
          });
          if (!c) throw new AppError('CLIENT_NOT_FOUND');
        }
        return createFileFromStream({
          stream,
          name: info.filename || 'file',
          purpose: 'CHAT_UPLOAD',
          maxBytes,
          clientId,
          actor,
          asVoice: fields.asVoice === 'true' || fields.asVoice === '1',
        });
      })().then(resolve, (err: unknown) => {
        stream.resume();
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
    bb.on('error', () => reject(validationError({ file: ['MULTIPART_INVALID'] })));
    bb.on('close', () => {
      if (!started) reject(validationError({ file: ['REQUIRED'] }));
    });
    req.pipe(bb);
  });
  if (result.kind === 'IMAGE') {
    await getQueue(QUEUES.media).add(
      'preview',
      { fileId: result.id },
      { jobId: `preview-${result.id}` },
    );
  }
  res.status(201).json(uploadView(result, actor));
};

export const filesRouter = Router();
filesRouter.get('/:id/content', validate(contentRequest), content);
filesRouter.post('/', authenticate, upload);

/** `GET /api/public/files/:id?v=preview` (2.11.6): faqat `PUBLIC`, tokensiz. */
export const publicFilesRouter = Router();
publicFilesRouter.get('/:id', validate(publicRequest), async (req, res) => {
  const { params, query } = validated(req, publicRequest);
  const f = await getFileRow(params.id);
  if (!f || f.visibility !== 'PUBLIC') throw new AppError('FILE_NOT_FOUND');
  await sendFile(req, res, f, query.v ?? 'original', 'public, max-age=86400');
});
