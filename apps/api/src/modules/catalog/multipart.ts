import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import busboy from 'busboy';
import type { Request } from 'express';
import { AppError, validationError } from '../../lib/errors.js';
import { workDir } from '../../lib/storage.js';

/** 8-modul multipart yuklashlari: hajm cheklovi oqim paytida (fayl oxirigacha o'qilmaydi). */

export interface MemFile {
  field: string;
  filename: string;
  mime: string;
  buffer: Buffer;
}

function open(req: Request, limits: busboy.Limits): busboy.Busboy {
  if (!req.is('multipart/form-data')) throw validationError({ file: ['MULTIPART_REQUIRED'] });
  try {
    return busboy({ headers: req.headers, limits });
  } catch {
    throw validationError({ file: ['MULTIPART_INVALID'] });
  }
}

/** Kichik fayllar xotiraga (rasm ≤ 6 MB, ≤ 50 ta). Ortiq fayl → `400`, katta → `413 FILE_TOO_LARGE`. */
export function readFiles(
  req: Request,
  o: { maxFiles: number; maxBytes: number },
): Promise<{ fields: Record<string, string>; files: MemFile[] }> {
  const bb = open(req, {
    files: o.maxFiles + 1,
    fileSize: o.maxBytes,
    fields: 20,
    fieldSize: 20_000,
  });
  return new Promise((resolve, reject) => {
    const fields: Record<string, string> = {};
    const files: MemFile[] = [];
    let error: AppError | null = null;
    let pending = 0;
    let closed = false;
    const done = () => {
      if (!closed || pending) return;
      if (error) reject(error);
      else resolve({ fields, files });
    };
    bb.on('field', (name, value) => {
      fields[name] = value;
    });
    bb.on('file', (field, stream, info) => {
      if (files.length + pending >= o.maxFiles) {
        error ??= validationError({ file: ['TOO_MANY'] });
        stream.resume();
        return;
      }
      pending++;
      const chunks: Buffer[] = [];
      stream.on('data', (c: Buffer) => chunks.push(c));
      stream.on('limit', () => {
        error ??= new AppError('FILE_TOO_LARGE', { details: { maxBytes: o.maxBytes } });
      });
      stream.on('end', () => {
        pending--;
        if (!(stream as unknown as { truncated?: boolean }).truncated) {
          files.push({
            field,
            filename: info.filename || 'file',
            mime: info.mimeType,
            buffer: Buffer.concat(chunks),
          });
        }
        done();
      });
    });
    bb.on('error', () => reject(validationError({ file: ['MULTIPART_INVALID'] })));
    bb.on('close', () => {
      closed = true;
      done();
    });
    req.pipe(bb);
  });
}

/** Katta fayl (import ≤ 35 MB) diskka: `workDir('imports')`. */
export function readFileToDisk(
  req: Request,
  o: { maxBytes: number },
): Promise<{ fields: Record<string, string>; path: string; filename: string }> {
  const bb = open(req, { files: 1, fileSize: o.maxBytes, fields: 10, fieldSize: 1000 });
  return new Promise((resolve, reject) => {
    const fields: Record<string, string> = {};
    let file: { path: string; filename: string } | null = null;
    let error: AppError | null = null;
    let writing: Promise<void> | null = null;
    bb.on('field', (name, value) => {
      fields[name] = value;
    });
    bb.on('file', (_field, stream, info) => {
      if (file) {
        stream.resume();
        return;
      }
      const path = join(workDir('imports'), `${randomUUID()}.upload`);
      file = { path, filename: info.filename || 'import' };
      const out = createWriteStream(path);
      stream.on('limit', () => {
        error ??= new AppError('FILE_TOO_LARGE', { details: { maxBytes: o.maxBytes } });
      });
      writing = new Promise((res, rej) => {
        out.on('finish', () => res());
        out.on('error', rej);
      });
      stream.pipe(out);
    });
    bb.on('error', () => reject(validationError({ file: ['MULTIPART_INVALID'] })));
    bb.on('close', () => {
      void (async () => {
        await writing?.catch(() => undefined);
        if (!file) return reject(validationError({ file: ['REQUIRED'] }));
        if (error) {
          await unlink(file.path).catch(() => undefined);
          return reject(error);
        }
        resolve({ fields, ...file });
      })();
    });
    req.pipe(bb);
  });
}
