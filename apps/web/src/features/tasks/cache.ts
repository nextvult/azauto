import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import type { Segment } from '@azauto/shared';
import { TASK_COLUMNS } from '@azauto/shared';
import { columnOf } from './due';
import { taskKeys } from './keys';
import type { TaskBoard, TaskCardData, TaskColumnPage } from './types';

// F.5.5: optimistic yangilanish uchun sof funksiyalar (testlanadi) va snapshot/rollback.

const byDue = (a: TaskCardData, b: TaskCardData) =>
  a.dueAt === b.dueAt ? (a.id < b.id ? -1 : 1) : a.dueAt < b.dueAt ? -1 : 1;

/** Vazifani doskadan olib tashlaydi; ustun `count` i 1 ga kamayadi. Topilmasa o'zgarishsiz. */
export function removeFromBoard(board: TaskBoard, taskId: string): TaskBoard {
  let changed = false;
  const columns = { ...board.columns };
  for (const col of TASK_COLUMNS) {
    const c = board.columns[col];
    if (!c.items.some((t) => t.id === taskId)) continue;
    changed = true;
    columns[col] = {
      ...c,
      items: c.items.filter((t) => t.id !== taskId),
      count: Math.max(0, c.count - 1),
    };
  }
  return changed ? { ...board, columns } : board;
}

/**
 * Muddatni ko'chiradi: eski ustundan olib, yangi ustunga (tartib bo'yicha) qo'yadi. Yangi ustun
 * to'liq yuklanmagan bo'lsa va vazifa yuklangan qismdan keyin tushsa — faqat `count` oshadi.
 * Kartochka doskada bo'lmasa (boshqa filtr) o'zgarishsiz: `settled` da baribir qayta olinadi.
 */
export function moveInBoard(board: TaskBoard, taskId: string, dueAt: string): TaskBoard {
  const card = TASK_COLUMNS.flatMap((c) => board.columns[c].items).find((t) => t.id === taskId);
  if (!card) return board;
  const moved: TaskCardData = {
    ...card,
    dueAt,
    isOverdue: new Date(dueAt).getTime() < new Date(board.now).getTime(),
  };
  const target = columnOf(dueAt, board);
  const without = removeFromBoard(board, taskId);
  const col = without.columns[target];
  const last = col.items.at(-1);
  const fits = col.nextCursor === null || !last || byDue(moved, last) <= 0;
  const items = fits ? [...col.items, moved].sort(byDue) : col.items;
  return {
    ...without,
    columns: { ...without.columns, [target]: { ...col, items, count: col.count + 1 } },
  };
}

/** Ustun sahifalari (ochilgan ustun): vazifani hamma sahifadan olib tashlaydi. */
export function removeFromPages(
  data: InfiniteData<TaskColumnPage>,
  taskId: string,
): InfiniteData<TaskColumnPage> {
  if (!data.pages.some((p) => p.items.some((t) => t.id === taskId))) return data;
  return {
    ...data,
    pages: data.pages.map((p) => ({ ...p, items: p.items.filter((t) => t.id !== taskId) })),
  };
}

export type Snapshot = Array<[QueryKey, unknown]>;

/** Doska va ochilgan ustun query'larini to'xtatib, rollback uchun nusxasini oladi. */
export async function snapshotTaskLists(qc: QueryClient, segment: Segment): Promise<Snapshot> {
  const prefixes = [taskKeys.boards(segment), taskKeys.columns(segment)];
  await Promise.all(prefixes.map((queryKey) => qc.cancelQueries({ queryKey })));
  return prefixes.flatMap((queryKey) => qc.getQueriesData({ queryKey }));
}

export function restoreSnapshot(qc: QueryClient, snap: Snapshot | undefined): void {
  for (const [key, data] of snap ?? []) qc.setQueryData(key, data);
}

/** `fn(board)` ni segmentning hamma doska query'lariga qo'llaydi. */
export function updateBoards(
  qc: QueryClient,
  segment: Segment,
  fn: (b: TaskBoard) => TaskBoard,
): void {
  qc.setQueriesData<TaskBoard>({ queryKey: taskKeys.boards(segment) }, (b) => (b ? fn(b) : b));
}

export function updateColumns(
  qc: QueryClient,
  segment: Segment,
  fn: (d: InfiniteData<TaskColumnPage>) => InfiniteData<TaskColumnPage>,
): void {
  qc.setQueriesData<InfiniteData<TaskColumnPage>>({ queryKey: taskKeys.columns(segment) }, (d) =>
    d ? fn(d) : d,
  );
}
