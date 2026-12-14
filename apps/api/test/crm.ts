import type { Segment } from '@azauto/shared';
import { prisma } from '../src/lib/prisma.js';
import { ingestLead, type IngestLeadInput } from '../src/modules/deals/ingest.service.js';
import { ensureDefaultStages, listStages } from '../src/modules/pipeline/pipeline.service.js';

/** 1-modul testlari uchun yordamchilar. */

export async function seedCrm(): Promise<void> {
  await ensureDefaultStages();
}

export async function stagesOf(segment: Segment = 'RETAIL') {
  return listStages(segment);
}

let phoneSeq = 0;
/** Har chaqiruvda yangi telefon: `+99890xxxxxxx`. */
export function nextPhone(): string {
  phoneSeq += 1;
  return `+99890${String(1_000_000 + phoneSeq).slice(-7)}`;
}

export function lead(input: Partial<IngestLeadInput> = {}) {
  return ingestLead({
    segment: 'RETAIL',
    channel: 'FORM',
    phones: [nextPhone()],
    name: 'Mijoz',
    ...input,
  });
}

export async function dealOf(clientId: string) {
  return prisma.deal.findFirstOrThrow({
    where: { clientId, status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } },
  });
}
