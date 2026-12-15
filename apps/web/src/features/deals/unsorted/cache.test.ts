import type { InfiniteData } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createTestQueryClient } from '@/test';
import { dealKeys } from '../keys';
import { removeDealFromUnsorted } from './cache';
import { makeUnsortedCard } from './testing/factories';
import type { DealCardPage } from './types';

describe('removeDealFromUnsorted (F.6.2 deal.accepted)', () => {
  const a = makeUnsortedCard();
  const b = makeUnsortedCard();
  const c = makeUnsortedCard();
  const data = (): InfiniteData<DealCardPage, string | undefined> => ({
    pages: [
      { items: [a, b], nextCursor: 'x' },
      { items: [c], nextCursor: null },
    ],
    pageParams: [undefined, 'x'],
  });

  it('qatorni har sahifadan olib tashlaydi, kursorlar saqlanadi', () => {
    const qc = createTestQueryClient();
    qc.setQueryData(dealKeys.unsorted('RETAIL', {}), data());
    removeDealFromUnsorted(qc, 'RETAIL', b.dealId);
    const next = qc.getQueryData<InfiniteData<DealCardPage>>(dealKeys.unsorted('RETAIL', {}))!;
    expect(next.pages.map((p) => p.items.map((i) => i.dealId))).toEqual([[a.dealId], [c.dealId]]);
    expect(next.pages[0]!.nextCursor).toBe('x');
  });

  it("qator topilmasa kesh obyekti o'zgarmaydi; boshqa segment keshiga tegilmaydi", () => {
    const qc = createTestQueryClient();
    const retail = data();
    const wholesale = data();
    qc.setQueryData(dealKeys.unsorted('RETAIL', {}), retail);
    qc.setQueryData(dealKeys.unsorted('WHOLESALE', {}), wholesale);
    removeDealFromUnsorted(qc, 'RETAIL', 'yo-q-id');
    expect(qc.getQueryData(dealKeys.unsorted('RETAIL', {}))).toBe(retail);
    removeDealFromUnsorted(qc, 'RETAIL', a.dealId);
    expect(qc.getQueryData(dealKeys.unsorted('WHOLESALE', {}))).toBe(wholesale);
  });

  it("kesh bo'lmasa xato bermaydi", () => {
    const qc = createTestQueryClient();
    expect(() => removeDealFromUnsorted(qc, 'RETAIL', a.dealId)).not.toThrow();
  });
});
