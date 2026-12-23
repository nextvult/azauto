import { TASK_COLUMNS, type TaskColumn } from '@azauto/shared';
import { uuid } from '@/lib/uuid';
import type { TaskBoard, TaskBoardColumn, TaskCardData, TaskCounts, TaskDetail } from '../types';

// Test fabrikalari (F.15.0.3): backend DTO'siga aynan mos (`taskView`, `board.service`).

/** Sobit «hozir»: kompaniya zonasi `Asia/Tashkent` (UTC+5), 2026-12-14 14:12 mahalliy. */
export const NOW = '2026-12-14T09:12:00.000Z';
/** Ertangi kun boshi: 2026-12-15 00:00 Toshkent = 2026-12-14T19:00Z. */
export const TOMORROW = '2026-12-14T19:00:00.000Z';

let n = 0;

export function makeTaskCard(over: Partial<TaskCardData> = {}): TaskCardData {
  n += 1;
  return {
    id: uuid(),
    type: 'FOLLOW_UP',
    text: `Vazifa ${n}`,
    autoLines: [],
    hasPreparedMessage: false,
    dueAt: '2026-12-14T10:00:00.000Z',
    isOverdue: false,
    status: 'OPEN',
    origin: 'MANUAL',
    autoKind: null,
    actions: [],
    closeOnlyByCall: false,
    isRecontact: false,
    client: { id: uuid(), number: 100 + n, name: `Mijoz ${n}` },
    dealId: null,
    result: null,
    resultComment: null,
    completedAt: null,
    cancelledAt: null,
    closeReason: null,
    createdAt: '2026-12-10T08:00:00.000Z',
    version: 0,
    ...over,
  };
}

export function makeTaskDetail(over: Partial<TaskDetail> = {}): TaskDetail {
  return { ...makeTaskCard(), preparedMessage: null, segment: 'RETAIL', ...over };
}

export function makeColumn(
  items: TaskCardData[] = [],
  over: Partial<TaskBoardColumn> = {},
): TaskBoardColumn {
  return { items, count: items.length, nextCursor: null, ...over };
}

export function makeBoard(
  cols: Partial<Record<TaskColumn, TaskBoardColumn>> = {},
  over: Partial<TaskBoard> = {},
): TaskBoard {
  const columns = Object.fromEntries(
    TASK_COLUMNS.map((c) => [c, cols[c] ?? makeColumn()]),
  ) as Record<TaskColumn, TaskBoardColumn>;
  return { columns, now: NOW, tomorrowStartsAt: TOMORROW, ...over };
}

export function makeCounts(over: Partial<TaskCounts> = {}): TaskCounts {
  return { overdue: 0, today: 0, upcoming: 0, auto: 0, recontact: 0, done: 0, ...over };
}
