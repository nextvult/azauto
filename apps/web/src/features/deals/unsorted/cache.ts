import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { Segment } from '@azauto/shared';
import { dealKeys } from '../keys';
import type { DealCardPage } from './types';

/**
 * Navbat keshi: `GET /deals/unsorted` filtrsiz ishlaydi (`UnsortedFilters` faqat `limit`), shuning
 * uchun key'ning prefiksi hamma variantni qamraydi (`setQueriesData` qisman moslashadi).
 */
export function unsortedKey(segment: Segment) {
  return dealKeys.unsorted(segment, {});
}

/**
 * F.6.2 `deal.accepted`: qatorni keshdan olib tashlaydi (har sahifadan). Kursor (`lastActivityAt, id`)
 * qatorga bog'liq emas, shuning uchun o'chirish keyingi sahifa kursorini buzmaydi.
 * Qator topilmasa kesh o'zgarmaydi (object identity saqlanadi — ortiqcha render yo'q).
 */
export function removeDealFromUnsorted(qc: QueryClient, segment: Segment, dealId: string): void {
  qc.setQueriesData<InfiniteData<DealCardPage>>({ queryKey: unsortedKey(segment) }, (data) => {
    if (!data) return data;
    let changed = false;
    const pages = data.pages.map((page) => {
      const items = page.items.filter((c) => c.dealId !== dealId);
      if (items.length === page.items.length) return page;
      changed = true;
      return { ...page, items };
    });
    return changed ? { ...data, pages } : data;
  });
}
