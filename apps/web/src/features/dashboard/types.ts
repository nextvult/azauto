import type { TaskType } from '@azauto/shared';

// Ish stoli ishlatadigan backend javoblari (faqat kerakli maydonlar). Shared'da javob sxemalari
// yo'q (docs/frontend-sorovlar.md №1) — DTO'lar: tasks `taskView`/`board.service`, deals `board.service
// card()/block()`, clients `clients.list`.

/** `GET /tasks/board` va `/tasks/done` kartochkasi (tasks `taskView`). */
export type DashTask = {
  id: string;
  type: TaskType;
  text: string | null;
  autoKind: string | null;
  dueAt: string;
  isOverdue: boolean;
  status: 'OPEN' | 'DONE' | 'CANCELLED';
  closeOnlyByCall: boolean;
  client: { id: string; number?: number; name?: string };
  owner?: { id: string; name: string } | null;
  completedAt: string | null;
  version: number;
};

type TaskColumnBlock = { items: DashTask[]; nextCursor: string | null; count: number };

/** `GET /tasks/board` (3.6.1). */
export type DashTaskBoard = {
  columns: { overdue: TaskColumnBlock; today: TaskColumnBlock; upcoming: TaskColumnBlock };
  now: string;
  tomorrowStartsAt: string;
};

/** `GET /tasks/done` sahifasi. */
export type DashTaskPage = { items: DashTask[]; nextCursor: string | null };

/** Doska / navbat kartochkasi (deals `card()`). */
export type DashDealCard = {
  dealId: string;
  clientId: string;
  clientName: string;
  lastInboundText: string | null;
  channel: string | null;
  lastInboundAt: string | null;
  lastActivityAt: string;
};

/** `GET /deals/board` — faqat sonlar va summalar kerak. */
export type DashBoard = {
  stages: Array<{ stageId: string; count: number; sumUzs: string }>;
  unsortedCount: number;
};

export type DashDealPage = { items: DashDealCard[]; nextCursor: string | null };

/** `GET /clients?tab=COMPLAINTS_OPEN` qatori. */
export type DashComplaintClient = {
  id: string;
  name: string;
  text?: string | null;
  lastMessageAt: string | null;
};
export type DashClientPage = { items: DashComplaintClient[]; nextCursor: string | null };

/** `GET /clients/counts` — tablar sonlari. */
export type DashClientCounts = Partial<Record<string, number>>;

/** Mijoz qidiruvi (`GET /clients?q=`) qatori — «Yangi vazifa» oynasi. */
export type DashClientOption = {
  id: string;
  number: number;
  name: string;
  primaryPhone: string | null;
};
