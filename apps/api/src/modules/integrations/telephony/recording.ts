import busboy from 'busboy';
import type { Request } from 'express';
import type { ServiceActor } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError, validationError } from '../../../lib/errors.js';
import { transaction } from '../../../lib/prisma.js';
import { createFileFromStream } from '../../files/files.service.js';
import { upsertCallMessage } from '../../conversations/system.service.js';
import { ensurePhoneAccount } from './calls.service.js';

/** Yozuv: ≤ 80 MB; mp3, wav, m4a, aac, ogg, opus, amr, 3gp (9.10.3). */
export const RECORDING_MAX_BYTES = 80 * 1024 * 1024;
const RECORDING_MIMES = ['audio/*', 'video/3gpp', 'video/mp4', 'application/ogg'];

/** Multipart so'rovdan bitta fayl oqimini o'qiydi (`file` maydoni yoki birinchi fayl). */
export function readMultipartFile<T>(
  req: Request,
  fn: (stream: NodeJS.ReadableStream, filename: string) => Promise<T>,
): Promise<T> {
  if (!req.is('multipart/form-data')) throw validationError({ file: ['MULTIPART_REQUIRED'] });
  return new Promise<T>((resolve, reject) => {
    let started = false;
    let bb: busboy.Busboy;
    try {
      bb = busboy({ headers: req.headers, limits: { files: 1, fields: 10, fieldSize: 1000 } });
    } catch {
      reject(validationError({ file: ['MULTIPART_INVALID'] }));
      return;
    }
    bb.on('file', (_name, stream, info) => {
      if (started) {
        stream.resume();
        return;
      }
      started = true;
      fn(stream, info.filename || 'recording').then(resolve, (err: unknown) => {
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
}

/**
 * Qo'ng'iroq yozuvini saqlash: 2-modul `files` (`CALL_RECORDING`), `READY`, chat qatoriga
 * fayl, hodisa `call.recording_attached`. Takror yuklansa eski fayl o'rnida yangisi.
 */
export async function attachRecording(
  req: Request,
  call: { id: string; clientId: string | null },
  actor: ServiceActor,
): Promise<{ fileId: string }> {
  const file = await readMultipartFile(req, (stream, filename) =>
    createFileFromStream({
      stream: stream as never,
      name: filename,
      purpose: 'CALL_RECORDING',
      maxBytes: RECORDING_MAX_BYTES,
      allowedMimes: RECORDING_MIMES,
      clientId: call.clientId,
      actor,
    }),
  );
  await attachRecordingFile(call.id, file.id);
  return { fileId: file.id };
}

/** Saqlangan faylni qo'ng'iroqqa biriktirish (tranzaksiyada, hodisa commit'dan keyin). */
export async function attachRecordingFile(callId: string, fileId: string): Promise<void> {
  await transaction(async (tx) => {
    const row = await tx.call.update({
      where: { id: callId },
      data: { recordingFileId: fileId, recordingStatus: 'READY' },
    });
    if (!row.clientId) throw new AppError('CALL_NOT_FOUND');
    const client = await tx.client.findUnique({
      where: { id: row.clientId },
      select: { segment: true },
    });
    await upsertCallMessage(
      {
        callId: row.id,
        accountId: await ensurePhoneAccount(tx, client?.segment ?? row.segment),
        clientId: row.clientId,
        direction: row.direction,
        result: row.result === 'REJECTED' ? 'MISSED' : row.result,
        durationSec: row.talkSec,
        userId: row.userId,
        recordingFileId: fileId,
        at: row.startedAt,
      },
      { tx },
    );
    await domainEvents.emit('call.recording_attached', { callId: row.id }, { tx });
  });
}
