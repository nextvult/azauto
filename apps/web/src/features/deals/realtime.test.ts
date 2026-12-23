import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setQueryClient } from '@/api/queryClient';
import {
  attachRegistry,
  COALESCE_MS,
  resetForTests as resetRegistry,
  type BindableSocket,
} from '@/realtime/registry';
import { createTestQueryClient } from '@/test';
import { findCard, flattenCards, moveCard, patchCard } from './board/cache';
import { dealKeys } from './keys';
import {
  registerDealsRealtime,
  resetForTests,
  SUM_REFRESH_MS,
  toCardPrimaryTask,
} from './realtime';
import { makeBoard, makeDealCard, makeStageColumn } from './testing/factories';
import type { BoardResponse, DealCardPage } from './types';
import { unsortedCountKey } from './unsorted/unsortedCount';

class FakeSocket implements BindableSocket {
  private map = new Map<string, Array<(p: unknown) => void>>();
  on(event: string, fn: (...a: never[]) => void) {
    this.map.set(event, [...(this.map.get(event) ?? []), fn as (p: unknown) => void]);
  }
  off() {}
  serverEmit(event: string, payload: unknown) {
    for (const fn of this.map.get(event) ?? []) fn(payload);
  }
}

const S1 = '00000000-0000-4000-8000-000000000001';
const S2 = '00000000-0000-4000-8000-000000000002';
const S3 = '00000000-0000-4000-8000-000000000003';

let qc: QueryClient;
let socket: FakeSocket;
let invalidate: ReturnType<typeof vi.spyOn>;

const a = makeDealCard({ clientName: 'A' });
const b = makeDealCard({ clientName: 'B' });
const boardKey = dealKeys.board('RETAIL', {});

function seed(): void {
  qc.setQueryData<BoardResponse>(
    boardKey,
    makeBoard([makeStageColumn(S1, [a, b]), makeStageColumn(S2, []), makeStageColumn(S3, [])], {
      unsortedCount: 4,
    }),
  );
}

const board = () => qc.getQueryData<BoardResponse>(boardKey)!;
const col = (id: string) => board().stages.find((s) => s.stageId === id)!;
const invalidated = (): string[] =>
  (invalidate.mock.calls as unknown[][]).map((c) =>
    JSON.stringify((c[0] as { queryKey: unknown }).queryKey),
  );

beforeEach(() => {
  vi.useFakeTimers();
  qc = createTestQueryClient();
  setQueryClient(qc);
  invalidate = vi.spyOn(qc, 'invalidateQueries');
  socket = new FakeSocket();
  attachRegistry(socket);
  registerDealsRealtime();
  seed();
});

afterEach(() => {
  resetForTests();
  resetRegistry();
  vi.useRealTimers();
});

const moved = (version = 2) => ({
  dealId: a.dealId,
  clientId: a.clientId,
  from: S1,
  to: S2,
  version,
  segment: 'RETAIL',
});

describe("T18: deal.stage_changed (to'g'ridan-to'g'ri yozish)", () => {
  it("kartochka ustunlar orasida ko'chadi, sonlar ±1, version yangilanadi", () => {
    socket.serverEmit('deal.stage_changed', moved());
    expect(col(S1).items.map((c) => c.dealId)).toEqual([b.dealId]);
    expect(col(S1).count).toBe(1);
    expect(col(S2).items.map((c) => c.dealId)).toEqual([a.dealId]);
    expect(col(S2).count).toBe(1);
    expect(findCard(qc, 'RETAIL', a.dealId)!.card.version).toBe(2);
  });

  it("idempotent: ikki marta kelsa natija o'zgarmaydi (F.6.2.2)", () => {
    socket.serverEmit('deal.stage_changed', moved());
    socket.serverEmit('deal.stage_changed', moved());
    expect(col(S2).items).toHaveLength(1);
    expect(col(S2).count).toBe(1);
    expect(col(S1).count).toBe(1);
  });

  it("eski version'li hodisa e'tiborsiz (F.6.2.5)", () => {
    patchCard(qc, 'RETAIL', a.dealId, { version: 5 });
    socket.serverEmit('deal.stage_changed', moved(4));
    expect(col(S1).items.map((c) => c.dealId)).toContain(a.dealId);
    expect(col(S2).items).toHaveLength(0);
  });

  it("kartochka keshda yo'q bo'lsa doska bekor qilinadi; summa 500 ms debounce bilan", () => {
    socket.serverEmit('deal.stage_changed', { ...moved(), dealId: 'yoq' });
    vi.advanceTimersByTime(COALESCE_MS);
    expect(invalidated()).toContain(JSON.stringify(dealKeys.boards('RETAIL')));
    invalidate.mockClear();

    socket.serverEmit('deal.stage_changed', moved());
    vi.advanceTimersByTime(SUM_REFRESH_MS - 1);
    expect(invalidated()).not.toContain(JSON.stringify(dealKeys.boards('RETAIL')));
    vi.advanceTimersByTime(1 + COALESCE_MS);
    expect(invalidated()).toContain(JSON.stringify(dealKeys.boards('RETAIL')));
  });

  it('ochilgan ustun keshi (stage) ham yangilanadi', () => {
    const key = dealKeys.stage('RETAIL', S2, {});
    const extra = makeDealCard({ lastActivityAt: '2000-01-01T00:00:00.000Z' });
    qc.setQueryData<InfiniteData<DealCardPage, string | undefined>>(key, {
      pages: [{ items: [extra], nextCursor: null }],
      pageParams: [undefined],
    });
    socket.serverEmit('deal.stage_changed', moved());
    const data = qc.getQueryData<InfiniteData<DealCardPage>>(key)!;
    expect(flattenCards(data.pages).map((c) => c.dealId)).toEqual([a.dealId, extra.dealId]);
  });
});

describe('boshqa deal.* hodisalari', () => {
  it("deal.primary_task_changed kartochkaning primaryTask'ini yozadi; yo'q kartochka — hech narsa", () => {
    socket.serverEmit('deal.primary_task_changed', {
      dealId: a.dealId,
      clientId: a.clientId,
      primaryTask: { id: 't', dueAt: '2000-01-01T00:00:00.000Z' },
    });
    expect(findCard(qc, 'RETAIL', a.dealId)!.card.primaryTask).toEqual({
      dueAt: '2000-01-01T00:00:00.000Z',
      isOverdue: true,
    });
    socket.serverEmit('deal.primary_task_changed', {
      dealId: a.dealId,
      clientId: a.clientId,
      primaryTask: null,
    });
    expect(findCard(qc, 'RETAIL', a.dealId)!.card.primaryTask).toBeNull();
    expect(toCardPrimaryTask('x')).toBeUndefined();
    vi.advanceTimersByTime(COALESCE_MS);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('deal.accepted: navbat soni −1 va doska bekor', () => {
    socket.serverEmit('deal.accepted', {
      dealId: 'd',
      clientId: 'c',
      userId: 'u',
      segment: 'RETAIL',
    });
    expect(board().unsortedCount).toBe(3);
    vi.advanceTimersByTime(COALESCE_MS);
    expect(invalidated()).toContain(JSON.stringify(dealKeys.boards('RETAIL')));
  });

  it("deal.accepted / deal.created: menyudagi «Yangi kelganlar» sanog'i (−1 darhol, keyin bekor)", () => {
    qc.setQueryData(unsortedCountKey('RETAIL'), 5);
    socket.serverEmit('deal.accepted', {
      dealId: 'd',
      clientId: 'c',
      userId: 'u',
      segment: 'RETAIL',
    });
    expect(qc.getQueryData(unsortedCountKey('RETAIL'))).toBe(4);
    vi.advanceTimersByTime(COALESCE_MS);
    expect(invalidated()).toContain(JSON.stringify(unsortedCountKey('RETAIL')));
    // Navbat ro'yxatining o'zi bekor qilinmaydi (qatorni unsorted/realtime o'zi olib tashlaydi).
    expect(invalidated()).not.toContain(JSON.stringify(dealKeys.unsortedAll('RETAIL')));

    invalidate.mockClear();
    socket.serverEmit('deal.created', {
      dealId: 'd2',
      clientId: 'c',
      status: 'UNSORTED',
      segment: 'RETAIL',
    });
    vi.advanceTimersByTime(COALESCE_MS);
    // Prefiks `unsortedAll` sanoq key'ini ham qamraydi.
    expect(invalidated()).toContain(JSON.stringify(dealKeys.unsortedAll('RETAIL')));
    expect(unsortedCountKey('RETAIL').slice(0, 3)).toEqual([...dealKeys.unsortedAll('RETAIL')]);
  });

  it('deal.closed / deal.reopened: board, unsorted va detail bekor', () => {
    socket.serverEmit('deal.closed', {
      dealId: a.dealId,
      clientId: 'c',
      status: 'WON',
      version: 3,
      segment: 'RETAIL',
    });
    vi.advanceTimersByTime(COALESCE_MS);
    expect(invalidated()).toEqual(
      expect.arrayContaining([
        JSON.stringify(dealKeys.boards('RETAIL')),
        JSON.stringify(dealKeys.stages('RETAIL')),
        JSON.stringify(dealKeys.unsortedAll('RETAIL')),
        JSON.stringify(dealKeys.detail('RETAIL', a.dealId)),
      ]),
    );
    invalidate.mockClear();
    socket.serverEmit('deal.reopened', {
      dealId: a.dealId,
      clientId: 'c',
      version: 0,
      segment: 'RETAIL',
    });
    vi.advanceTimersByTime(COALESCE_MS);
    // version 0 < keshdagi 1 — eski hodisa.
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('deal.created va form.submitted: segment berilmasa ikkala segment', () => {
    socket.serverEmit('deal.created', { dealId: 'd', clientId: 'c', status: 'UNSORTED' });
    vi.advanceTimersByTime(COALESCE_MS);
    expect(invalidated()).toEqual(
      expect.arrayContaining([
        JSON.stringify(dealKeys.boards('RETAIL')),
        JSON.stringify(dealKeys.boards('WHOLESALE')),
        JSON.stringify(dealKeys.unsortedAll('WHOLESALE')),
      ]),
    );
  });

  it("client.updated: faqat ism o'zgarsa doska bekor", () => {
    socket.serverEmit('client.updated', { clientId: 'c', fields: ['region'], segment: 'RETAIL' });
    vi.advanceTimersByTime(COALESCE_MS);
    expect(invalidate).not.toHaveBeenCalled();
    socket.serverEmit('client.updated', { clientId: 'c', fields: ['name'], segment: 'RETAIL' });
    vi.advanceTimersByTime(COALESCE_MS);
    expect(invalidated()).toContain(JSON.stringify(dealKeys.boards('RETAIL')));
  });

  it.each([
    ['client.created', { clientId: 'c', segment: 'RETAIL' }],
    ['client.assigned', { clientIds: ['c'], from: null, to: 'u', segment: 'RETAIL' }],
    ['client.segment_moved', { clientId: 'c', from: 'RETAIL', to: 'WHOLESALE', ownerId: null }],
    ['client.merged', { primaryId: 'a', secondaryId: 'b' }],
    ['client.trashed', { clientIds: ['c'], segment: 'RETAIL' }],
    ['client.restored', { clientIds: ['c'], segment: 'RETAIL' }],
    ['form.submitted', { clientId: 'c', dealId: null, segment: 'RETAIL' }],
  ])('%s doskani bekor qiladi', (event, payload) => {
    socket.serverEmit(event, payload);
    vi.advanceTimersByTime(COALESCE_MS);
    expect(invalidated()).toContain(JSON.stringify(dealKeys.boards('RETAIL')));
  });
});

describe('cache.moveCard', () => {
  it("maqsad ustun yuklanmagan bo'lsa targetLoaded=false; tartib lastActivityAt desc", () => {
    expect(moveCard(qc, 'RETAIL', a.dealId, 'boshqa').targetLoaded).toBe(false);
    // b (eskiroq) S2 ga, keyin a — a tepada turadi.
    moveCard(qc, 'RETAIL', b.dealId, S2);
    moveCard(qc, 'RETAIL', a.dealId, S2);
    expect(col(S2).items.map((c) => c.clientName)).toEqual(['A', 'B']);
  });

  it("to'liq bo'lmagan ustunda (nextCursor bor) eskiroq kartochka joylanmaydi, son oshadi", () => {
    const newer = makeDealCard({ lastActivityAt: '2099-01-01T00:00:00.000Z' });
    qc.setQueryData<BoardResponse>(
      boardKey,
      makeBoard([
        makeStageColumn(S1, [a]),
        makeStageColumn(S2, [newer], { count: 30, nextCursor: 'x' }),
      ]),
    );
    moveCard(qc, 'RETAIL', a.dealId, S2);
    expect(col(S2).items.map((c) => c.dealId)).toEqual([newer.dealId]);
    expect(col(S2).count).toBe(31);
    expect(col(S1).count).toBe(0);
  });
});

describe('cache.findCard', () => {
  it('bir nechta doska keshida — eng yangi version qaytadi (nofaol filtrsiz doska eskirgan)', () => {
    // Jonli sinov (Y1): filtrsiz doska nofaol qolib eski version bilan turardi, filtrli doska
    // summa o'zgargach yangilandi; «Sotildi» eski version yuborib 409 olardi.
    const fresh = { ...a, version: a.version + 2 };
    qc.setQueryData<BoardResponse>(
      dealKeys.board('RETAIL', { q: 'A' }),
      makeBoard([makeStageColumn(S1, [fresh]), makeStageColumn(S2, []), makeStageColumn(S3, [])]),
    );
    expect(findCard(qc, 'RETAIL', a.dealId)!.card.version).toBe(a.version + 2);
  });
});
