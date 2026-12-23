import {
  settingsItemsResponse,
  settingsPatchBody,
  shopAccountPutBody,
  shopAccountResponse,
  shopAdminOrderSchema,
  shopBannerBody,
  shopBannerImageResponse,
  shopBannerPatchBody,
  shopBannerSchema,
  shopBannersResponse,
  shopOrderStatusBody,
  type Segment,
  type ShopAccountPutBody,
  type ShopOrderStatusCode,
} from '@azauto/shared';
import type { z } from 'zod';
import { api } from '@/api/client';

// F.5.3: tz/10 8.3.7, 8.3.1, 8.3.3 — xodim yo'llari (oddiy xodim tokeni bilan).

export const fetchOrder = (segment: Segment, id: string, signal?: AbortSignal) =>
  api.get(`/shop/admin/orders/${id}`, { signal, segment, schema: shopAdminOrderSchema });

export const setOrderStatus = (
  segment: Segment,
  id: string,
  body: { status: ShopOrderStatusCode; version: number },
) =>
  api.patch(`/shop/admin/orders/${id}/status`, {
    segment,
    body: shopOrderStatusBody.parse(body),
    schema: shopAdminOrderSchema,
  });

export const fetchBanners = (signal?: AbortSignal) =>
  api.get('/shop/admin/banners', { signal, schema: shopBannersResponse });

export function uploadBannerImage(file: File) {
  const form = new FormData();
  form.append('file', file, file.name);
  return api.post('/shop/admin/banners/image', { body: form, schema: shopBannerImageResponse });
}

export const createBanner = (body: z.input<typeof shopBannerBody>) =>
  api.post('/shop/admin/banners', { body: shopBannerBody.parse(body), schema: shopBannerSchema });

export const patchBanner = (id: string, body: z.input<typeof shopBannerPatchBody>) =>
  api.patch(`/shop/admin/banners/${id}`, {
    body: shopBannerPatchBody.parse(body),
    schema: shopBannerSchema,
  });

export const deleteBanner = (id: string) => api.delete<void>(`/shop/admin/banners/${id}`);

export const fetchAccount = (segment: Segment, clientId: string, signal?: AbortSignal) =>
  api.get(`/clients/${clientId}/shop-account`, { signal, segment, schema: shopAccountResponse });

export const putAccount = (segment: Segment, clientId: string, body: ShopAccountPutBody) =>
  api.put(`/clients/${clientId}/shop-account`, {
    segment,
    body: shopAccountPutBody.parse(body),
    schema: shopAccountResponse,
  });

export const deleteAccount = (segment: Segment, clientId: string) =>
  api.delete<void>(`/clients/${clientId}/shop-account`, { segment });

export type SettingChange = { key: string; value: unknown; version?: number };

export const fetchSettings = (segment: Segment, signal?: AbortSignal) =>
  api.get('/settings', { signal, segment, schema: settingsItemsResponse });

export const saveSettings = (segment: Segment, items: readonly SettingChange[]) =>
  api.patch('/settings', {
    segment,
    body: settingsPatchBody.parse({ items }),
    schema: settingsItemsResponse,
  });
