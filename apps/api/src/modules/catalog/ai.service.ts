import { catalogAiDraft, SETTINGS_REGISTRY, type CatalogAiDraft } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { getAiProvider } from '../../lib/ai.js';
import { AppError } from '../../lib/errors.js';
import { consumeHourlyLimit } from '../../lib/hourlyLimit.js';
import { logger } from '../../lib/logger.js';
import { getSetting } from '../settings/settings.service.js';
import { assertImage } from './images.service.js';

/** AI bilan to'ldirish (8.9.11): qoralama, bazaga yozilmaydi. */

const DEFAULT_LIMITS = { textPerHour: 60, imagePerHour: 150 };

/** `ai.limits.catalog` — kalit egasi 9-modul; ro'yxatda bo'lmasa manbadagi standart (60 / 150). */
export async function catalogAiLimits(): Promise<{ textPerHour: number; imagePerHour: number }> {
  if (!('ai.limits' in SETTINGS_REGISTRY)) return DEFAULT_LIMITS;
  const v = (await (getSetting as (k: string) => Promise<unknown>)('ai.limits')) as
    { catalog?: Partial<typeof DEFAULT_LIMITS> } | undefined;
  return { ...DEFAULT_LIMITS, ...(v?.catalog ?? {}) };
}

export async function aiExtract(
  actor: Actor,
  input: { text: string } | { image: { mime: string; data: Buffer } },
): Promise<CatalogAiDraft> {
  const provider = getAiProvider();
  if (!provider || !(await provider.isEnabled('CATALOG_IMPORT')))
    throw new AppError('CATALOG_AI_UNAVAILABLE');
  const kind = 'text' in input ? 'text' : 'image';
  if ('image' in input) await assertImage(input.image.data);
  const limits = await catalogAiLimits();
  const max = kind === 'text' ? limits.textPerHour : limits.imagePerHour;
  const lim = await consumeHourlyLimit(`catalogAi:${kind}`, actor.userId, max);
  if (!lim.ok) {
    throw new AppError('AI_LIMIT_EXCEEDED', {
      details: { kind, limit: lim.limit, retryAfterSec: lim.retryAfterSec },
      headers: { 'Retry-After': String(lim.retryAfterSec) },
    });
  }
  try {
    const r = await provider.run(
      'CATALOG_IMPORT',
      'text' in input ? { text: input.text } : { image: input.image },
      {
        actor,
        segment: actor.segment,
        priority: 'INTERACTIVE',
      },
    );
    const parsed = catalogAiDraft.safeParse(r.data);
    if (!parsed.success) throw new Error('AI javobi sxemaga mos emas');
    return parsed.data;
  } catch (err) {
    // Muvaffaqiyatsiz chaqiruv limitga sanalmaydi.
    await lim.release();
    if (err instanceof AppError) throw err;
    logger.warn({ err }, 'AI ekstrakt xatosi');
    throw new AppError('CATALOG_AI_UNAVAILABLE');
  }
}
