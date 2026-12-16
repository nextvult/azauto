import type { Actor } from '../../lib/actor.js';
import { logger } from '../../lib/logger.js';

/** Menyu sanoqlari (3.19): `registerBadgeProvider` va `GET /api/v1/badges`. */

type Provider = (actor: Actor) => Promise<number>;

const providers = new Map<string, Provider>();

export function registerBadgeProvider(key: string, fn: Provider): void {
  providers.set(key, fn);
}

/** Hamma provayderlar parallel; xato bergani `0` (log bilan). */
export async function getBadges(actor: Actor): Promise<Record<string, number>> {
  const entries = await Promise.all(
    [...providers].map(async ([key, fn]) => {
      try {
        return [key, await fn(actor)] as const;
      } catch (err) {
        logger.error({ err, key }, 'badge provayderi xato berdi');
        return [key, 0] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}
