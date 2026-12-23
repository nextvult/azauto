import { SEGMENTS, type Segment } from '@azauto/shared';
import { debounce } from '@/lib/debounce';
import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import { findCard, moveCard, patchCard } from './board/cache';
import { dealKeys } from './keys';
import type { BoardResponse, CardPrimaryTask } from './types';
import { unsortedCountKey } from './unsorted/unsortedCount';

// F.6.2: `deal.*` (va doskaga tegadigan `client.*`) hodisalari → deal keshi. Standart — bekor
// qilish (coalesce 300 ms, `ctx.invalidate`); to'g'ridan-to'g'ri yozish faqat jadvalda
// aytilgan ikki holatda: `deal.stage_changed` va `deal.primary_task_changed`.
// «Yangi kelganlar» ro'yxatidan qatorni olib tashlash (`deal.accepted`) — F3-Navbat (unsorted/).

/** Payload'da `segment` bo'lmasa (eski hodisa turlari) ikkala segment keshi ham ko'riladi. */
function segmentsOf(p: { segment?: Segment }): readonly Segment[] {
  return p.segment ? [p.segment] : SEGMENTS;
}

/** F.6.2: `sumUzs` ni frontend hisoblamaydi — doska 500 ms debounce bilan bekor qilinadi. */
export const SUM_REFRESH_MS = 500;
const sumRefresh = new Map<Segment, ReturnType<typeof debounce<[RealtimeContext]>>>();
function scheduleSumRefresh(s: Segment, ctx: RealtimeContext): void {
  let fn = sumRefresh.get(s);
  if (!fn) {
    fn = debounce((c: RealtimeContext) => c.invalidate(dealKeys.boards(s)), SUM_REFRESH_MS);
    sumRefresh.set(s, fn);
  }
  fn(ctx);
}

function invalidateBoards(ctx: RealtimeContext, s: Segment): void {
  ctx.invalidate(dealKeys.boards(s));
  ctx.invalidate(dealKeys.stages(s));
}

/** F.6.2.5: hodisadagi `version` keshdagidan eski bo'lsa — hodisa e'tiborsiz. */
function isStale(ctx: RealtimeContext, s: Segment, dealId: string, version?: number): boolean {
  if (version === undefined) return false;
  const cached = findCard(ctx.queryClient, s, dealId)?.card.version;
  return cached !== undefined && version < cached;
}

/** 3-modul `primaryTask` payloadi → kartochka shakli; tushunarsiz bo'lsa `undefined` (yozilmaydi). */
export function toCardPrimaryTask(raw: unknown): CardPrimaryTask | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'object' || raw === undefined) return undefined;
  const r = raw as { dueAt?: unknown; isOverdue?: unknown };
  const dueAt = typeof r.dueAt === 'string' ? r.dueAt : null;
  const isOverdue =
    typeof r.isOverdue === 'boolean'
      ? r.isOverdue
      : dueAt !== null && new Date(dueAt).getTime() < Date.now();
  return { dueAt, isOverdue };
}

function decrementUnsortedCount(ctx: RealtimeContext, s: Segment): void {
  ctx.queryClient.setQueriesData<BoardResponse>({ queryKey: dealKeys.boards(s) }, (d) =>
    d ? { ...d, unsortedCount: Math.max(0, d.unsortedCount - 1) } : d,
  );
  // Menyu sanog'i: darhol −1, keyin serverdan aniq son (navbat ro'yxatining o'zi qayta so'ralmaydi).
  ctx.queryClient.setQueryData<number>(unsortedCountKey(s), (n) =>
    n === undefined ? n : Math.max(0, n - 1),
  );
  ctx.invalidate(unsortedCountKey(s));
}

export function registerDealsRealtime(): () => void {
  return registerRealtimeHandlers({
    'deal.created': (p, ctx) => {
      for (const s of segmentsOf(p)) {
        invalidateBoards(ctx, s);
        ctx.invalidate(dealKeys.unsortedAll(s));
      }
    },

    // Kartochkani ustunlar orasida ko'chirish (idempotent, F.6.2.2).
    'deal.stage_changed': (p, ctx) => {
      for (const s of segmentsOf(p)) {
        if (isStale(ctx, s, p.dealId, p.version)) continue;
        const extra = p.version === undefined ? {} : { version: p.version };
        const r = moveCard(ctx.queryClient, s, p.dealId, p.to, extra);
        if (!r.found || !r.targetLoaded || r.fromOld) invalidateBoards(ctx, s);
        // UNSORTED → OPEN bo'lsa navbat soni ham o'zgaradi.
        if (p.from === null) ctx.invalidate(dealKeys.unsortedAll(s));
        ctx.invalidate(dealKeys.detail(s, p.dealId));
        scheduleSumRefresh(s, ctx);
      }
    },

    // Navbatdan olindi: doskada yangi kartochka (qabul qilgan xodimda) va navbat soni −1.
    'deal.accepted': (p, ctx) => {
      for (const s of segmentsOf(p)) {
        decrementUnsortedCount(ctx, s);
        invalidateBoards(ctx, s);
      }
    },

    'deal.closed': (p, ctx) => {
      for (const s of segmentsOf(p)) {
        if (isStale(ctx, s, p.dealId, p.version)) continue;
        invalidateBoards(ctx, s);
        ctx.invalidate(dealKeys.unsortedAll(s));
        ctx.invalidate(dealKeys.detail(s, p.dealId));
      }
    },

    'deal.reopened': (p, ctx) => {
      for (const s of segmentsOf(p)) {
        if (isStale(ctx, s, p.dealId, p.version)) continue;
        invalidateBoards(ctx, s);
        ctx.invalidate(dealKeys.unsortedAll(s));
        ctx.invalidate(dealKeys.detail(s, p.dealId));
      }
    },

    // To'g'ridan-to'g'ri yozish; kartochka keshda yo'q bo'lsa hech narsa qilinmaydi (F.6.2).
    'deal.primary_task_changed': (p, ctx) => {
      const primaryTask = toCardPrimaryTask(p.primaryTask);
      if (primaryTask === undefined) return;
      for (const s of SEGMENTS) patchCard(ctx.queryClient, s, p.dealId, { primaryTask });
    },

    'form.submitted': (p, ctx) => {
      for (const s of segmentsOf(p)) {
        invalidateBoards(ctx, s);
        ctx.invalidate(dealKeys.unsortedAll(s));
      }
    },

    // `client.*` hodisalarining doskaga tegishli qismi (F.6.2 jadvali: «deals.board bekor»).
    'client.created': (p, ctx) => {
      for (const s of segmentsOf(p)) invalidateBoards(ctx, s);
    },
    'client.updated': (p, ctx) => {
      // Kartochkada faqat ism ko'rinadi (1.6.4).
      if (!p.fields.includes('name')) return;
      for (const s of segmentsOf(p)) invalidateBoards(ctx, s);
    },
    'client.assigned': (p, ctx) => {
      for (const s of segmentsOf(p)) {
        invalidateBoards(ctx, s);
        ctx.invalidate(dealKeys.unsortedAll(s));
      }
    },
    'client.segment_moved': (_p, ctx) => {
      for (const s of SEGMENTS) {
        invalidateBoards(ctx, s);
        ctx.invalidate(dealKeys.unsortedAll(s));
      }
    },
    'client.merged': (_p, ctx) => {
      for (const s of SEGMENTS) invalidateBoards(ctx, s);
    },
    'client.trashed': (p, ctx) => {
      for (const s of segmentsOf(p)) {
        invalidateBoards(ctx, s);
        ctx.invalidate(dealKeys.unsortedAll(s));
      }
    },
    'client.restored': (p, ctx) => {
      for (const s of segmentsOf(p)) invalidateBoards(ctx, s);
    },
  });
}

/** Testlar uchun (resetAppState avtomatik chaqiradi): kutayotgan debounce'lar to'xtatiladi. */
export function resetForTests(): void {
  for (const fn of sumRefresh.values()) fn.cancel();
  sumRefresh.clear();
}
