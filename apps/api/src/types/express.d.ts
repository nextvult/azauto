import type { Actor } from '../lib/actor.js';

declare global {
  namespace Express {
    interface Request {
      /** So'rov identifikatori (A.5.5). */
      requestId: string;
      /** `authenticate` middleware'dan keyin (0.6.6, 4-qadam). */
      ctx?: Actor;
      /** `validate` middleware natijasi. */
      valid?: { body?: unknown; query?: unknown; params?: unknown };
      // --- 9-modul --- (9.2.3): webhook imzosi uchun xom tana.
      rawBody?: Buffer;
    }
  }
}

export {};
