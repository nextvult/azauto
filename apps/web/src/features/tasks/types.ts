import type {
  Segment,
  TaskCloseReason,
  TaskColumn,
  TaskOrigin,
  TaskResult,
  TaskStatus,
  TaskType,
} from '@azauto/shared';

// Javob turlari backend DTO'siga aynan mos: `apps/api/src/modules/tasks/core.ts` (`taskView`) va
// `board.service.ts`. `packages/shared` da javob sxemalari yo'q (docs/frontend-sorovlar.md №1), shuning
// uchun vaqtincha shu yerda.

/** `Task.autoLines` elementi (3.12.3): matn KOD ko'rinishida, frontend tarjima qiladi (A.4.10). */
export type TaskAutoLine = {
  kind: string;
  code: string;
  params: Record<string, unknown>;
  at: string;
};

/** Doska kartochkasi va ro'yxatlar elementi (3.6.7). */
export type TaskCardData = {
  id: string;
  type: TaskType;
  text: string | null;
  autoLines: TaskAutoLine[];
  hasPreparedMessage: boolean;
  dueAt: string;
  isOverdue: boolean;
  status: TaskStatus;
  origin: TaskOrigin;
  autoKind: string | null;
  actions: Array<'MARK_LOST'>;
  closeOnlyByCall: boolean;
  isRecontact: boolean;
  /** Ro'yxatda `number` va `name` bor; ko'rinish yig'ilmagan holatda faqat `id`. */
  client: { id: string; number?: number; name?: string };
  dealId: string | null;
  /** Faqat `tasks.readAll` bo'lsa keladi. */
  owner?: { id: string; name: string } | null;
  result: TaskResult | null;
  resultComment: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  closeReason: TaskCloseReason | null;
  createdAt: string;
  version: number;
};

/** `GET /tasks/:id`, `POST/PATCH` javoblaridagi to'liq ko'rinish (`detail = true`). */
export type TaskDetail = TaskCardData & {
  preparedMessage: string | null;
  segment: Segment;
};

export type TaskColumnPage = { items: TaskCardData[]; nextCursor: string | null };
export type TaskBoardColumn = TaskColumnPage & { count: number };

/** `GET /tasks/board` (3.6.1). */
export type TaskBoard = {
  columns: Record<TaskColumn, TaskBoardColumn>;
  now: string;
  tomorrowStartsAt: string;
};

/** `GET /tasks/counts` (3.6.6). */
export type TaskCounts = {
  overdue: number;
  today: number;
  upcoming: number;
  auto: number;
  recontact: number;
  done: number;
};

export type TaskFilters = {
  ownerId?: string | undefined;
  q?: string | undefined;
  only?: 'AUTO' | 'RECONTACT' | undefined;
};

/** `GET /clients/:id/tasks` (3.11.3). */
export type ClientTasks = {
  primaryTask: TaskCardData | null;
  open: TaskCardData[];
  recentDone: TaskCardData[];
};

/** `POST /tasks` javobi (3.7.1): `201` yangi, `200` mavjudi yangilandi. */
export type TaskSaveResult = { task: TaskDetail; action: 'CREATED' | 'UPDATED' };

/** `POST /tasks/:id/complete` javobi (3.8.1). */
export type TaskCompleteResult = { task: TaskDetail; nextTask: TaskDetail | null };

/** `POST /tasks/bulk` javobi (3.9, 34-qaror). */
export type BulkSkipReason = 'NO_OPEN_DEAL' | 'NOT_FOUND' | 'OTHER_SEGMENT' | 'ERROR';
export type TaskBulkResult = {
  created: number;
  updated: number;
  skipped: Array<{ clientId: string; reason: BulkSkipReason }>;
};

/** Savdo doskasi/murojaat DTO'sidagi `primaryTask` (1-modul `dealView`/doska): `id` faqat murojaat DTO'sida. */
export type DealPrimaryTask = { id?: string; dueAt: string; isOverdue: boolean };

/** Egasini tanlash ro'yxati (`GET /users`, `users.readBasic`). */
export type TaskOwnerOption = { id: string; name: string; role: string; isActive: boolean };

/** Mijoz qidiruvi (`GET /clients?q=`) qatori. */
export type ClientOption = {
  id: string;
  number: number;
  name: string;
  primaryPhone: string | null;
};
