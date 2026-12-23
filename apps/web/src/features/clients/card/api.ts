import type {
  ClientPatchBody,
  complaintCreateBody,
  complaintResolveBody,
  dealLoseBody,
  dealPatchBody,
  dealReopenBody,
  dealSpamBody,
  dealStageBody,
  dealWinBody,
  productRequestCreateBody,
  productRequestResolveBody,
  Segment,
  VehicleInput,
} from '@azauto/shared';
import type { z } from 'zod';
import { api } from '@/api/client';
import type { ClientCard, ClientComplaint, ClientProductRequest, ClientVehicle } from '../types';
import type { CardStaff, DealView, MoveSegmentResult, VehicleModelSuggestion } from './types';

// F.4.1 / F.5.3: kartaning API chaqiruvlari (sof funksiyalar). Yo'llar backend kodidan:
// apps/api/src/modules/clients/clients.routes.ts va deals/deals.routes.ts.

type Items<T> = { items: T[] };
type Signal = { signal?: AbortSignal };
type Keepalive = { keepalive?: boolean };

export type ComplaintCreate = z.infer<typeof complaintCreateBody>;
export type ComplaintResolve = z.infer<typeof complaintResolveBody>;
export type ProductRequestCreate = z.infer<typeof productRequestCreateBody>;
export type ProductRequestResolve = z.infer<typeof productRequestResolveBody>;
export type DealLose = z.infer<typeof dealLoseBody>;
export type DealSpam = z.infer<typeof dealSpamBody>;
export type DealReopen = z.infer<typeof dealReopenBody>;
export type DealWin = z.input<typeof dealWinBody>;
export type DealPatch = z.input<typeof dealPatchBody>;
export type DealStage = z.infer<typeof dealStageBody>;

const STAFF_PAGE = 100;
const STAFF_MAX_PAGES = 20;

export const cardApi = {
  get: (id: string, o: Signal = {}) => api.get<ClientCard>(`/clients/${id}`, o),
  /** Javob — yangilangan to'liq karta (yangi `version` bilan). */
  patch: (id: string, body: ClientPatchBody, o: Keepalive = {}) =>
    api.patch<ClientCard>(`/clients/${id}`, { body, ...o }),
  star: (id: string) => api.put<void>(`/clients/${id}/star`),
  unstar: (id: string) => api.delete<void>(`/clients/${id}/star`),
  moveSegment: (id: string, to: Segment) =>
    api.post<MoveSegmentResult>(`/clients/${id}/move-segment`, { body: { to } }),

  // Mashinalar (1.14.3). `GET /clients/:id/vehicles` backendda yo'q: ro'yxat kartadan olinadi.
  addVehicle: (clientId: string, body: VehicleInput) =>
    api.post<ClientVehicle>(`/clients/${clientId}/vehicles`, { body }),
  patchVehicle: (vehicleId: string, body: Partial<VehicleInput>, o: Keepalive = {}) =>
    api.patch<ClientVehicle>(`/vehicles/${vehicleId}`, { body, ...o }),
  deleteVehicle: (vehicleId: string) => api.delete<void>(`/vehicles/${vehicleId}`),
  vehicleModels: (q: string, o: Signal = {}) =>
    api.get<Items<VehicleModelSuggestion>>('/vehicles/models', { query: { q }, ...o }),

  // Shikoyatlar va tovar so'rovlari (1.12).
  complaints: (clientId: string, o: Signal = {}) =>
    api.get<Items<ClientComplaint>>(`/clients/${clientId}/complaints`, o),
  createComplaint: (clientId: string, body: ComplaintCreate) =>
    api.post<ClientComplaint>(`/clients/${clientId}/complaints`, { body }),
  resolveComplaint: (id: string, body: ComplaintResolve) =>
    api.post<ClientComplaint>(`/complaints/${id}/resolve`, { body }),
  productRequests: (clientId: string, o: Signal = {}) =>
    api.get<Items<ClientProductRequest>>(`/clients/${clientId}/product-requests`, o),
  createProductRequest: (clientId: string, body: ProductRequestCreate) =>
    api.post<ClientProductRequest>(`/clients/${clientId}/product-requests`, { body }),
  resolveProductRequest: (id: string, body: ProductRequestResolve) =>
    api.post<ClientProductRequest>(`/product-requests/${id}/resolve`, { body }),

  // Murojaat amallari (1.7, 1.9.2). Hammasi `dealView` qaytaradi.
  getDeal: (dealId: string) => api.get<DealView>(`/deals/${dealId}`),
  patchDeal: (dealId: string, body: DealPatch, o: Keepalive = {}) =>
    api.patch<DealView>(`/deals/${dealId}`, { body, ...o }),
  changeStage: (dealId: string, body: DealStage) =>
    api.patch<DealView>(`/deals/${dealId}/stage`, { body }),
  win: (dealId: string, body: DealWin) => api.post<DealView>(`/deals/${dealId}/win`, { body }),
  lose: (dealId: string, body: DealLose) => api.post<DealView>(`/deals/${dealId}/lose`, { body }),
  spam: (dealId: string, body: DealSpam) => api.post<DealView>(`/deals/${dealId}/spam`, { body }),
  reopen: (dealId: string, body: DealReopen) =>
    api.post<DealView>(`/deals/${dealId}/reopen`, { body }),
  markUnread: (dealId: string) => api.post<DealView>(`/deals/${dealId}/mark-unread`),
  accept: (dealId: string) => api.post<DealView>(`/deals/${dealId}/accept`),

  /** Tarixdagi xodim ismlari: backend sahifasi ≤ 100, shuning uchun kursor bo'yicha hammasi. */
  staff: async (o: Signal = {}): Promise<CardStaff[]> => {
    const out: CardStaff[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < STAFF_MAX_PAGES; i++) {
      const page = await api.get<{ items: CardStaff[]; nextCursor: string | null }>('/users', {
        query: { limit: STAFF_PAGE, cursor },
        ...o,
      });
      out.push(...page.items);
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    return out;
  },
};
