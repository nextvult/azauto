import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';
import { compareVersions, isValidVersion } from '../lib/version.js';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
export const CLIENT_VERSION_HEADER = 'x-client-version';

/**
 * F.16.7: har javobda `X-App-Version` (va sozlangan bo'lsa `X-Min-Client-Version`).
 * Frontend `X-Client-Version` yuborsa va u `MIN_CLIENT_VERSION`dan past bo'lsa → `426 CLIENT_OUTDATED`.
 * Sarlavhasiz so'rovlar (curl, load balancer) tekshirilmaydi.
 */
export function appVersion(opts: {
  appVersion: string;
  minClientVersion?: string | undefined;
  /** Shu yo'llar 426 tekshiruvidan ozod (masalan `/health`). */
  exempt?: string[];
}): RequestHandler {
  return (req, res, next) => {
    res.setHeader('X-App-Version', opts.appVersion);
    if (!opts.minClientVersion) return next();
    res.setHeader('X-Min-Client-Version', opts.minClientVersion);
    // S.2.13: faqat yozuvchi so'rovlar tekshiriladi; GET/HEAD/OPTIONS o'tadi.
    if (!MUTATING.has(req.method)) return next();
    if (opts.exempt?.some((p) => req.path === p || req.path.startsWith(`${p}/`))) return next();
    const client = req.get(CLIENT_VERSION_HEADER);
    if (client && isValidVersion(client) && compareVersions(client, opts.minClientVersion) < 0) {
      return next(
        new AppError('CLIENT_OUTDATED', {
          details: { clientVersion: client, minClientVersion: opts.minClientVersion },
        }),
      );
    }
    next();
  };
}
