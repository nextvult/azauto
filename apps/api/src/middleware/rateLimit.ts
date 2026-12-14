import type { Request, RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';
import { redis } from '../lib/redis.js';

/** Umumiy Redis limiti (qat'iy oyna). Oshsa 429 RATE_LIMITED + Retry-After. */
export function rateLimit(opts: {
  name: string;
  max: number;
  windowSeconds: number;
  key?: (req: Request) => string;
}): RequestHandler {
  return async (req, res, next) => {
    const id = opts.key ? opts.key(req) : (req.ip ?? 'unknown');
    const key = `rl:${opts.name}:${id}`;
    const res2 = await redis
      .multi()
      .incr(key)
      .expire(key, opts.windowSeconds, 'NX')
      .ttl(key)
      .exec();
    const count = Number(res2?.[0]?.[1] ?? 0);
    const ttl = Math.max(1, Number(res2?.[2]?.[1] ?? opts.windowSeconds));
    res.setHeader('RateLimit-Limit', String(opts.max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, opts.max - count)));
    if (count > opts.max) {
      return next(
        new AppError('RATE_LIMITED', {
          headers: { 'Retry-After': String(ttl) },
          details: { retryAfter: ttl },
        }),
      );
    }
    next();
  };
}
