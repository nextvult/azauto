import type { Request, RequestHandler } from 'express';
import type { z } from 'zod';
import { validationError, zodFields } from '../lib/errors.js';

export interface RequestSchemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
}

type Parsed<S extends RequestSchemas> = {
  [K in keyof S]: S[K] extends z.ZodType ? z.output<S[K]> : never;
};

/** A.4.2: body, query va params Zod bilan tekshiriladi. Natija `req.valid`da. */
export function validate(schemas: RequestSchemas): RequestHandler {
  return (req, _res, next) => {
    const valid: NonNullable<Request['valid']> = {};
    const fields: Record<string, string[]> = {};
    for (const part of ['params', 'query', 'body'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) {
        valid[part] = result.data;
      } else {
        for (const [k, v] of Object.entries(zodFields(result.error))) {
          fields[k === '_' ? part : `${part === 'body' ? '' : `${part}.`}${k}`] = v;
        }
      }
    }
    if (Object.keys(fields).length) return next(validationError(fields));
    req.valid = valid;
    next();
  };
}

/** Controller'da tekshirilgan qiymatlarni turi bilan olish. */
export function validated<S extends RequestSchemas>(req: Request, _schemas: S): Parsed<S> {
  if (!req.valid) throw new Error('validate() middleware ulanmagan');
  return req.valid as Parsed<S>;
}
