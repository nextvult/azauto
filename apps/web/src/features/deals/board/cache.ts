import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import type { Segment } from '@azauto/shared';
import { dealKeys, type ColumnFilters } from '../keys';
import type { BoardColumnBlock, BoardResponse, DealCard, DealCardPage } from '../types';

// Doska keshini to'g'ridan-to'g'ri o'zgartirish (F.5.5 optimistic, F.6.2 `deal.stage_changed`,
// `deal.primary_task_changed`). Kesh ikki xil: `board` (har ustunning 1-sahifasi) va `stage`
// (ustun ochilgach keyingi sahifalar, F.5.4). Hamma amal IDEMPOTENT (F.6.2.2): bir xil ko'chirish
// ikki marta qo'llansa natija o'zgarmaydi.

/** Ustun identifikatori: bosqich `id` si yoki yopilganlar uchun `WON`/`LOST`. */
export type ColumnId = string;

type StageData = InfiniteData<DealCardPage, string | undefined>;

export type CardLocation = { card: DealCard; column: ColumnId; old: boolean };

function stageKeyParts(key: QueryKey): { column: ColumnId; old: boolean } {
  // ['deals', s, 'stage', stageId, filters]
  const filters = (key[4] ?? {}) as ColumnFilters;
  return { column: String(key[3]), old: filters.old === true };
}

/** Board javobidagi hamma ustun bloklari (`stages`, `won`, `lost`). */
function blocksOf(data: BoardResponse): Array<[ColumnId, BoardColumnBlock]> {
  const out: Array<[ColumnId, BoardColumnBlock]> = data.stages.map((s) => [s.stageId, s]);
  if (data.won) out.push(['WON', data.won]);
  if (data.lost) out.push(['LOST', data.lost]);
  return out;
}

function mapBlocks(
  data: BoardResponse,
  fn: (block: BoardColumnBlock, column: ColumnId) => BoardColumnBlock,
): BoardResponse {
  let changed = false;
  const wrap = <B extends BoardColumnBlock>(b: B, col: ColumnId): B => {
    const next = fn(b, col);
    if (next !== b) changed = true;
    return next === b ? b : { ...b, ...next };
  };
  const stages = data.stages.map((s) => wrap(s, s.stageId));
  const won = data.won && wrap(data.won, 'WON');
  const lost = data.lost && wrap(data.lost, 'LOST');
  if (!changed) return data;
  return {
    ...data,
    stages,
    ...(won ? { won } : {}),
    ...(lost ? { lost } : {}),
  };
}

/** Tartib: `lastActivityAt desc, dealId desc` (backend kursori bilan bir xil, 1.6.2). */
function before(a: DealCard, b: DealCard): boolean {
  if (a.lastActivityAt !== b.lastActivityAt) return a.lastActivityAt > b.lastActivityAt;
  return a.dealId > b.dealId;
}

/**
 * Kartochkani tartib bo'yicha joyiga qo'yadi. Yuklangan qismdan pastda bo'lsa va keyingi sahifa
 * bor bo'lsa qo'yilmaydi: u keyingi sahifada keladi (aks holda tartib buziladi).
 */
function insertSorted(items: DealCard[], card: DealCard, hasMore: boolean): DealCard[] | null {
  const idx = items.findIndex((it) => before(card, it));
  if (idx === -1) return hasMore ? null : [...items, card];
  return [...items.slice(0, idx), card, ...items.slice(idx)];
}

/**
 * Kartochka bir nechta keshda bo'lishi mumkin (masalan filtrsiz doska nofaol qolib, filtrli doska
 * yangilangan). Eng yangi `version` li nusxa qaytariladi: eski nofaol kesh 409 `CONFLICT` ga olib
 * kelmasin. Teng bo'lsa — birinchi topilgani (doska, keyin ustun sahifalari).
 */
export function findCard(qc: QueryClient, s: Segment, dealId: string): CardLocation | null {
  let best: CardLocation | null = null;
  const consider = (loc: CardLocation) => {
    if (!best || loc.card.version > best.card.version) best = loc;
  };
  for (const [, data] of qc.getQueriesData<BoardResponse>({ queryKey: dealKeys.boards(s) })) {
    if (!data) continue;
    for (const [column, block] of blocksOf(data)) {
      const card = block.items.find((c) => c.dealId === dealId);
      if (card) consider({ card, column, old: false });
    }
  }
  for (const [key, data] of qc.getQueriesData<StageData>({ queryKey: dealKeys.stages(s) })) {
    if (!data) continue;
    for (const page of data.pages) {
      const card = page.items.find((c) => c.dealId === dealId);
      if (card) consider({ card, ...stageKeyParts(key) });
    }
  }
  return best;
}

/** Kartochka maydonlarini hamma keshda yangilash (version, primaryTask, needsReply…). */
export function patchCard(
  qc: QueryClient,
  s: Segment,
  dealId: string,
  patch: Partial<Omit<DealCard, 'dealId'>>,
): boolean {
  let found = false;
  const apply = (items: DealCard[]) => {
    const idx = items.findIndex((c) => c.dealId === dealId);
    if (idx === -1) return items;
    found = true;
    const next = [...items];
    next[idx] = { ...items[idx]!, ...patch };
    return next;
  };
  qc.setQueriesData<BoardResponse>({ queryKey: dealKeys.boards(s) }, (data) =>
    data
      ? mapBlocks(data, (b) => {
          const items = apply(b.items);
          return items === b.items ? b : { ...b, items };
        })
      : data,
  );
  qc.setQueriesData<StageData>({ queryKey: dealKeys.stages(s) }, (data) => {
    if (!data) return data;
    let changed = false;
    const pages = data.pages.map((p) => {
      const items = apply(p.items);
      if (items === p.items) return p;
      changed = true;
      return { ...p, items };
    });
    return changed ? { ...data, pages } : data;
  });
  return found;
}

export type MoveResult = {
  /** Kartochka biror keshda topildi. */
  found: boolean;
  /** Maqsad ustun biror doska keshida bor. */
  targetLoaded: boolean;
  /** Kartochka «Eskilar» ro'yxatidan ko'chdi: sonlar serverdan qayta olinadi. */
  fromOld: boolean;
};

/**
 * `deal.stage_changed` / optimistic sudrash: kartochkani `toStageId` ustuniga ko'chiradi,
 * ikki ustunning `count` ini ±1 qiladi. `sumUzs` hisoblanmaydi (F.6.2: board bekor qilinadi).
 * Kartochka allaqachon `to` ustunida bo'lsa hech narsa o'zgarmaydi (F.6.2.2).
 */
export function moveCard(
  qc: QueryClient,
  s: Segment,
  dealId: string,
  toStageId: string,
  extra: Partial<Omit<DealCard, 'dealId'>> = {},
): MoveResult {
  const loc = findCard(qc, s, dealId);
  const result: MoveResult = { found: !!loc, targetLoaded: false, fromOld: !!loc?.old };
  if (!loc) return result;
  const card: DealCard = { ...loc.card, ...extra };

  qc.setQueriesData<BoardResponse>({ queryKey: dealKeys.boards(s) }, (data) => {
    if (!data) return data;
    const blocks = blocksOf(data);
    if (!blocks.some(([col]) => col === toStageId)) return data;
    result.targetLoaded = true;
    const from = blocks.find(([, b]) => b.items.some((c) => c.dealId === dealId))?.[0];
    // Shu doskada kartochka yuklanmagan va boshqa keshdan ham ustuni ma'lum emas: sonlarni taxmin
    // qilmaymiz (chaqiruvchi doskani bekor qiladi).
    const source = from ?? (loc.old ? undefined : loc.column);
    if (source === toStageId) {
      return mapBlocks(data, (b) => {
        const idx = b.items.findIndex((c) => c.dealId === dealId);
        if (idx === -1) return b;
        const items = [...b.items];
        items[idx] = { ...items[idx]!, ...extra };
        return { ...b, items };
      });
    }
    return mapBlocks(data, (b, col) => {
      if (col === source) {
        return {
          ...b,
          items: b.items.filter((c) => c.dealId !== dealId),
          count: Math.max(0, b.count - 1),
        };
      }
      if (col === toStageId) {
        const items = insertSorted(b.items, card, b.nextCursor !== null);
        return { ...b, items: items ?? b.items, count: b.count + 1 };
      }
      return b;
    });
  });

  for (const [key, data] of qc.getQueriesData<StageData>({ queryKey: dealKeys.stages(s) })) {
    if (!data) continue;
    const { column, old } = stageKeyParts(key);
    const has = data.pages.some((p) => p.items.some((c) => c.dealId === dealId));
    if (column === toStageId && !old) {
      if (has) {
        qc.setQueryData<StageData>(key, {
          ...data,
          pages: data.pages.map((p) => ({
            ...p,
            items: p.items.map((c) => (c.dealId === dealId ? { ...c, ...extra } : c)),
          })),
        });
        continue;
      }
      // Ochilgan ustun: sahifalar bo'ylab tartib bo'yicha joy topiladi.
      const pages = [...data.pages];
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i]!;
        const isLast = i === pages.length - 1;
        const items = insertSorted(page.items, card, isLast ? page.nextCursor !== null : true);
        if (items) {
          pages[i] = { ...page, items };
          qc.setQueryData<StageData>(key, { ...data, pages });
          break;
        }
      }
      continue;
    }
    if (has) {
      qc.setQueryData<StageData>(key, {
        ...data,
        pages: data.pages.map((p) => ({
          ...p,
          items: p.items.filter((c) => c.dealId !== dealId),
        })),
      });
    }
  }
  return result;
}

export type CacheSnapshot = Array<[QueryKey, unknown]>;

/** F.5.5 `onMutate`: doska va ustun keshlarining nusxasi (rollback uchun). */
export function snapshotBoard(qc: QueryClient, s: Segment): CacheSnapshot {
  return [
    ...qc.getQueriesData({ queryKey: dealKeys.boards(s) }),
    ...qc.getQueriesData({ queryKey: dealKeys.stages(s) }),
  ];
}

export function restoreBoard(qc: QueryClient, snapshot: CacheSnapshot): void {
  for (const [key, data] of snapshot) qc.setQueryData(key, data);
}

/** `cancelQueries` — optimistic yozuvni eski javob bosib ketmasin (F.5.5, 1-qadam). */
export async function cancelBoard(qc: QueryClient, s: Segment): Promise<void> {
  await Promise.all([
    qc.cancelQueries({ queryKey: dealKeys.boards(s) }),
    qc.cancelQueries({ queryKey: dealKeys.stages(s) }),
  ]);
}

/** Doska va ochilgan ustunlarni serverdan qayta olish (faollari darhol, F.5.2.1). */
export function invalidateBoard(qc: QueryClient, s: Segment): Promise<void> {
  return Promise.all([
    qc.invalidateQueries({ queryKey: dealKeys.boards(s) }),
    qc.invalidateQueries({ queryKey: dealKeys.stages(s) }),
  ]).then(() => undefined);
}

/** Sahifalarni tekislash; takroriy `dealId` (socket tufayli joy almashgan) — birinchisi qoladi (F.5.4). */
export function flattenCards(pages: readonly DealCardPage[] | undefined): DealCard[] {
  if (!pages) return [];
  const seen = new Set<string>();
  const out: DealCard[] = [];
  for (const p of pages) {
    for (const c of p.items) {
      if (seen.has(c.dealId)) continue;
      seen.add(c.dealId);
      out.push(c);
    }
  }
  return out;
}
