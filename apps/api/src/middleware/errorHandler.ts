import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError, isAppError, validationError, zodFields } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { Prisma } from '../lib/prisma.js';

export const notFound: RequestHandler = (_req, _res, next) => next(new AppError('NOT_FOUND'));

function toAppError(err: unknown): AppError | null {
  if (isAppError(err)) return err;
  if (err instanceof ZodError) return validationError(zodFields(err));
  const e = err as { type?: string; status?: number };
  if (e?.type === 'entity.parse.failed') return validationError({ body: ['INVALID_JSON'] });
  if (e?.type === 'entity.too.large') return new AppError('PAYLOAD_TOO_LARGE');
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2025') return new AppError('NOT_FOUND');
    // Tutilmagan noyoblik buzilishi (parallel so'rov) yoki tranzaksiya to'qnashuvi/deadlock —
    // ziddiyat (A.5.4), 500 emas. Maydon nomi va SQL tafsiloti javobga chiqmaydi.
    if (err.code === 'P2002' || err.code === 'P2034') return new AppError('CONFLICT');
  }
  return null;
}

/** A.5.3: hamma xato bir xil formatda. 500'da ichki tafsilot ko'rsatilmaydi, faqat requestId. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const appErr = toAppError(err);
  if (appErr) {
    if (appErr.headers) for (const [k, v] of Object.entries(appErr.headers)) res.setHeader(k, v);
    if (appErr.status >= 500) logger.error({ err, requestId: req.requestId }, appErr.message);
    res.status(appErr.status).json(appErr.toBody());
    return;
  }
  logger.error({ err, requestId: req.requestId }, 'kutilmagan xato');
  const internal = new AppError('INTERNAL', { details: { requestId: req.requestId } });
  res.status(500).json(internal.toBody());
};
