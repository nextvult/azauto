import { ERROR_CODES, type ErrorBody, type ErrorCode } from '@azauto/shared';
import type { z } from 'zod';

/** Kutilgan (biznes) xato. errorHandler uni A.5.3 formatiga o'giradi. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: Record<string, unknown> | undefined;
  readonly headers: Record<string, string> | undefined;

  constructor(
    code: ErrorCode,
    opts: {
      message?: string;
      details?: Record<string, unknown>;
      headers?: Record<string, string>;
      status?: number;
    } = {},
  ) {
    super(opts.message ?? ERROR_CODES[code].message);
    this.name = 'AppError';
    this.code = code;
    this.status = opts.status ?? ERROR_CODES[code].status;
    this.details = opts.details;
    this.headers = opts.headers;
  }

  toBody(): ErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}

/** Zod xatosidan `details.fields`: `{ "items.0.value": ["..."] }`. */
export function zodFields(error: z.ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.map(String).join('.') : '_';
    (fields[key] ??= []).push(issue.message);
  }
  return fields;
}

export function validationError(
  fields: Record<string, string[]>,
  extra: Record<string, unknown> = {},
): AppError {
  return new AppError('VALIDATION_ERROR', { details: { fields, ...extra } });
}

export function fromZod(error: z.ZodError, prefix?: string): AppError {
  const fields = zodFields(error);
  if (!prefix) return validationError(fields);
  return validationError(
    Object.fromEntries(
      Object.entries(fields).map(([k, v]) => [k === '_' ? prefix : `${prefix}.${k}`, v]),
    ),
  );
}
