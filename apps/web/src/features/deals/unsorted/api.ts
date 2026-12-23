import { clientAssignBody } from '@azauto/shared';
import type { z } from 'zod';
import { api } from '@/api/client';
import type { AcceptedDeal, AssignResult, StaffOption } from './types';

/** `POST /clients/assign` tanasi (shared sxemadan). */
export type AssignInput = z.input<typeof clientAssignBody>;

// F.8.6: sof API funksiyalari. Yo'llar: apps/api/src/modules/deals/deals.routes.ts,
// clients/clients.routes.ts, users/users.routes.ts.

export const UNSORTED_PATH = '/deals/unsorted';
/** A.5.2: ro'yxat standarti (kursor sahifasi). */
export const UNSORTED_PAGE_SIZE = 50;

/** Qabul qilish: poygaga chidamli SQL serverda (1.9.2). Muvaffaqiyatda murojaat `OPEN` bo'ladi. */
export function acceptDeal(dealId: string): Promise<AcceptedDeal> {
  return api.post<AcceptedDeal>(`/deals/${dealId}/accept`);
}

/** `clients.assign` ruxsati; sabab majburiy (shared sxema bilan tekshiriladi, F.4.6). */
export function assignClients(input: AssignInput): Promise<AssignResult> {
  return api.post<AssignResult>('/clients/assign', { body: clientAssignBody.parse(input) });
}

const STAFF_PAGE_SIZE = 100;
const STAFF_MAX_PAGES = 20;

/** Faol xodimlar: backend sahifasi 100 gacha, shuning uchun kursor bo'yicha hammasi olinadi. */
export async function listStaff(signal?: AbortSignal): Promise<StaffOption[]> {
  const out: StaffOption[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < STAFF_MAX_PAGES; i++) {
    const page = await api.get<{ items: StaffOption[]; nextCursor: string | null }>('/users', {
      query: { isActive: true, limit: STAFF_PAGE_SIZE, cursor },
      signal,
    });
    out.push(...page.items);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return out;
}
