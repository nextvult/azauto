import type { Worker } from 'bullmq';
import { expect } from 'vitest';
import { startCatalogWorkers } from '../src/jobs/catalog.js';
import { registerAiProvider, type AiProvider } from '../src/lib/ai.js';
import { prisma } from '../src/lib/prisma.js';
import { registerCatalog } from '../src/modules/catalog/catalog.listeners.js';
import { startDeliveryTestWorkers } from './delivery.js';
import { api, bearer, waitFor } from './helpers.js';

/** 8-modul kross-katalog testlari uchun yordamchilar. */

export function startCatalogTestWorkers(): Worker[] {
  registerCatalog();
  return [...startDeliveryTestWorkers(), ...startCatalogWorkers()];
}

/** CSV importi (API orqali) va ish tugashini kutish. */
export async function importCsv(
  token: string,
  csv: string,
  mode: 'UPSERT' | 'REPLACE' = 'UPSERT',
  name = 'katalog.csv',
) {
  const r = await api()
    .post('/api/v1/catalog/factory/import')
    .set(bearer(token))
    .field('mode', mode)
    .attach('file', Buffer.from(csv, 'utf8'), name);
  expect(r.status).toBe(202);
  const jobId = r.body.jobId as string;
  await waitFor(async () => {
    const j = await prisma.catalogImportJob.findUniqueOrThrow({ where: { id: jobId } });
    return j.status === 'DONE' || j.status === 'FAILED';
  }, 15_000);
  return (await api().get(`/api/v1/catalog/factory/import/${jobId}`).set(bearer(token))).body as {
    status: string;
    total: number;
    created: number;
    updated: number;
    skipped: number;
    errors: Array<{ row: number; message: string }>;
  };
}

/** Soxta AI provayder (9-modul o'rniga). */
export function fakeAi(o: {
  extract?: (input: unknown) => unknown;
  translate?: (names: string[]) => Array<{ original: string; latin: string }>;
  enabled?: boolean;
}) {
  const calls: Array<{ task: string; input: unknown }> = [];
  const p: AiProvider = {
    isEnabled: () => Promise.resolve(o.enabled ?? true),
    run: ((task: string, input: unknown) => {
      calls.push({ task, input });
      if (task === 'CAR_NAME_TRANSLATE') {
        return Promise.resolve({
          data: o.translate!((input as { names: string[] }).names),
          usageId: 'u',
          model: 'fake',
        });
      }
      return Promise.resolve({ data: o.extract!(input), usageId: 'u', model: 'fake' });
    }) as AiProvider['run'],
  };
  registerAiProvider(p);
  return { calls, reset: () => registerAiProvider(null) };
}

/** Kichik haqiqiy PNG (sharp bilan). */
export async function pngBuffer(w = 40, h = 30): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
  return sharp({
    create: { width: w, height: h, channels: 3, background: { r: 200, g: 10, b: 10 } },
  })
    .png()
    .toBuffer();
}
