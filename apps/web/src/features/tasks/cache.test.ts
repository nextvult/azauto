import { describe, expect, it } from 'vitest';
import { moveInBoard, removeFromBoard, removeFromPages } from './cache';
import { makeBoard, makeColumn, makeTaskCard } from './testing/factories';

describe('F.5.5 cache: optimistic yangilanish', () => {
  it("T9: olib tashlash ustun sonini kamaytiradi; topilmasa o'zgarishsiz", () => {
    const a = makeTaskCard();
    const b = makeTaskCard();
    const board = makeBoard({ today: makeColumn([a, b]) });
    const next = removeFromBoard(board, a.id);
    expect(next.columns.today.items.map((t) => t.id)).toEqual([b.id]);
    expect(next.columns.today.count).toBe(1);
    expect(removeFromBoard(board, "yo'q")).toBe(board);
  });

  it("T10: ko'chirish eski ustundan olib yangisiga tartib bilan qo'yadi", () => {
    const a = makeTaskCard({ dueAt: '2026-12-14T10:00:00.000Z' });
    const early = makeTaskCard({ dueAt: '2026-12-15T05:00:00.000Z' });
    const late = makeTaskCard({ dueAt: '2026-12-18T05:00:00.000Z' });
    const board = makeBoard({
      today: makeColumn([a]),
      upcoming: makeColumn([early, late]),
    });
    const next = moveInBoard(board, a.id, '2026-12-16T05:00:00.000Z');
    expect(next.columns.today).toMatchObject({ items: [], count: 0 });
    expect(next.columns.upcoming.items.map((t) => t.id)).toEqual([early.id, a.id, late.id]);
    expect(next.columns.upcoming.count).toBe(3);
    expect(next.columns.upcoming.items[1]).toMatchObject({
      dueAt: '2026-12-16T05:00:00.000Z',
      isOverdue: false,
    });
  });

  it("T11: to'liq yuklanmagan ustunda keyingiga tushsa faqat son oshadi", () => {
    const a = makeTaskCard({ dueAt: '2026-12-14T10:00:00.000Z' });
    const first = makeTaskCard({ dueAt: '2026-12-15T05:00:00.000Z' });
    const board = makeBoard({
      today: makeColumn([a]),
      upcoming: makeColumn([first], { count: 40, nextCursor: 'c' }),
    });
    const next = moveInBoard(board, a.id, '2026-12-30T05:00:00.000Z');
    expect(next.columns.upcoming.items).toHaveLength(1);
    expect(next.columns.upcoming.count).toBe(41);
  });

  it("T12: doskada bo'lmagan vazifa o'zgarishsiz; sahifalardan olib tashlanadi", () => {
    const board = makeBoard();
    expect(moveInBoard(board, 'x', '2026-12-16T05:00:00.000Z')).toBe(board);
    const a = makeTaskCard();
    const data = { pages: [{ items: [a], nextCursor: null }], pageParams: [undefined] };
    expect(removeFromPages(data, a.id).pages[0]!.items).toEqual([]);
    expect(removeFromPages(data, 'x')).toBe(data);
  });
});
