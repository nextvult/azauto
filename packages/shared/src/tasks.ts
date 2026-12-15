import { z } from 'zod';

/**
 * 3-modul (Vazifalar) umumiy turlari, avtomatik vazifa turlari va so'rov sxemalari.
 * tz/05-modul-3-vazifalar.md, shartnoma S.3.4, S.4.4.
 */

/** 3.2.2: turlar kodda qotirilgan (3.29, 1-qaror). */
export const TASK_TYPES = [
  'FOLLOW_UP',
  'REPLY',
  'CHECK_AND_REPLY',
  'COMPLAINT',
  'POST_PURCHASE',
  'PRODUCT_ARRIVED',
  'FIND_PRODUCT',
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

/** «Aloqa turi»: bitta murojaatga bitta ochiq aloqa vazifasi (3.7.3). */
export const CONTACT_TASK_TYPES = ['FOLLOW_UP', 'REPLY'] as const satisfies TaskType[];
/** Asosiy vazifa bo'la oladigan turlar (3.11.1). */
export const PRIMARY_TASK_TYPES = [
  'FOLLOW_UP',
  'REPLY',
  'CHECK_AND_REPLY',
] as const satisfies TaskType[];

export function isContactTaskType(t: string): boolean {
  return (CONTACT_TASK_TYPES as readonly string[]).includes(t);
}

export const TASK_STATUSES = ['OPEN', 'DONE', 'CANCELLED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_ORIGINS = ['MANUAL', 'AUTO'] as const;
export type TaskOrigin = (typeof TASK_ORIGINS)[number];

/** 3.8.1: natija oynasi. */
export const TASK_RESULTS = [
  'TALKED',
  'WROTE_WAITING',
  'CALLED_NO_ANSWER',
  'RESOLVED',
  'WILL_CONTACT_LATER',
] as const;
export type TaskResult = (typeof TASK_RESULTS)[number];

/** 3.3.1: tizim yopgan vazifa sababi. */
export const TASK_CLOSE_REASONS = [
  'STAFF_CONTACTED',
  'CALL_TALKED',
  'DEAL_CLOSED',
  'CLIENT_TRASHED',
  'CLIENT_INACTIVE',
  'DUPLICATE',
  'REPLACED',
  'CHAIN_NEXT_STEP',
  'CHAIN_STOPPED',
] as const;
export type TaskCloseReason = (typeof TASK_CLOSE_REASONS)[number];

/** `closeAutoTask` qabul qiladigan sabablar (3.12.5). */
export const AUTO_TASK_CLOSE_REASONS = [
  'REPLACED',
  'DEAL_CLOSED',
  'CHAIN_NEXT_STEP',
  'CHAIN_STOPPED',
] as const satisfies TaskCloseReason[];
export type AutoTaskCloseReason = (typeof AUTO_TASK_CLOSE_REASONS)[number];

/** Doska ustunlari (3.6.2). */
export const TASK_COLUMNS = ['overdue', 'today', 'upcoming'] as const;
export type TaskColumn = (typeof TASK_COLUMNS)[number];

// --- Avtomatik vazifa turlari (3.4, S.4.4) ---

export type AutoTaskCloseOn = 'ANY_CONTACT' | 'CALL_ONLY' | 'NONE';

export interface AutoTaskKindDef {
  /** Qoida kodi, `UPPER_SNAKE` (masalan `AWAITING_REPLY`). */
  code: string;
  /** Qaysi turdagi vazifa bo'ladi. */
  type: TaskType;
  /** «Bir mijozga bitta avtomatik vazifa»da qatnashadimi (3.12.2). */
  slot: boolean;
  closeOn: AutoTaskCloseOn;
  /** Kechiksa jarimaga kiradimi (manba 5.3). */
  penaltyEligible: boolean;
  /** «🔁 Qayta aloqa» filtriga kiradi. */
  recontact: boolean;
  /** 30 kunlik tozalashga kiradi (3.13.2). */
  inactiveCleanup: boolean;
  /** Kartadagi qo'shimcha tugmalar. */
  actions?: Array<'MARK_LOST'>;
}

const auto = (
  code: string,
  o: Partial<Omit<AutoTaskKindDef, 'code'>> & Pick<AutoTaskKindDef, 'closeOn'>,
): AutoTaskKindDef => ({
  code,
  type: 'CHECK_AND_REPLY',
  slot: true,
  penaltyEligible: false,
  recontact: false,
  inactiveCleanup: true,
  ...o,
});

/** 3.4.2 jadvali (kanonik kodlar, S.4.4). */
export const DEFAULT_AUTO_TASK_KINDS: readonly AutoTaskKindDef[] = [
  auto('AWAITING_REPLY', { closeOn: 'ANY_CONTACT' }),
  auto('PHONE_GIVEN', { closeOn: 'CALL_ONLY' }),
  auto('CALL_MISSED', { closeOn: 'CALL_ONLY', penaltyEligible: true }),
  auto('FORM_SIGNAL', { closeOn: 'CALL_ONLY' }),
  auto('SILENCE_1', { closeOn: 'ANY_CONTACT' }),
  auto('SILENCE_2', { closeOn: 'ANY_CONTACT', recontact: true }),
  auto('SILENCE_3', { closeOn: 'ANY_CONTACT', actions: ['MARK_LOST'] }),
  auto('CHAIN_STEP', { closeOn: 'ANY_CONTACT', recontact: true }),
  auto('FOLLOW_UP_AUTO', { type: 'FOLLOW_UP', slot: false, closeOn: 'ANY_CONTACT' }),
  auto('PURCHASE_REMINDER', {
    type: 'POST_PURCHASE',
    slot: false,
    closeOn: 'NONE',
    inactiveCleanup: false,
  }),
];

// --- So'rov sxemalari (3.6, 3.7, 3.8, 3.9) ---

const text = (max: number) =>
  z
    .string()
    .max(max)
    .transform((v) => v.trim() || null);

const boardFilters = z.object({
  ownerId: z.uuid().optional(),
  q: z.string().trim().min(2).max(100).optional(),
  only: z.enum(['AUTO', 'RECONTACT']).optional(),
});

export const taskBoardQuery = boardFilters;
export type TaskBoardQuery = z.infer<typeof taskBoardQuery>;

export const taskColumnQuery = boardFilters.extend({ cursor: z.string().max(200).optional() });
export type TaskColumnQuery = z.infer<typeof taskColumnQuery>;

export const taskDoneQuery = z.object({
  ownerId: z.uuid().optional(),
  q: z.string().trim().min(2).max(100).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type TaskDoneQuery = z.infer<typeof taskDoneQuery>;

export const taskCountsQuery = z.object({
  ownerId: z.uuid().optional(),
  q: z.string().trim().min(2).max(100).optional(),
});
export type TaskCountsQuery = z.infer<typeof taskCountsQuery>;

export const taskCreateBody = z.object({
  clientId: z.uuid(),
  dealId: z.uuid().optional(),
  type: z.enum(TASK_TYPES),
  text: text(2000).optional(),
  dueAt: z.coerce.date(),
  ownerId: z.uuid().optional(),
  sourceMessageId: z.uuid().optional(),
});
export type TaskCreateBody = z.infer<typeof taskCreateBody>;

export const taskPatchBody = z.object({
  type: z.enum(TASK_TYPES).optional(),
  text: text(2000).nullable().optional(),
  dueAt: z.coerce.date().optional(),
  ownerId: z.uuid().optional(),
  version: z.number().int().min(0),
});
export type TaskPatchBody = z.infer<typeof taskPatchBody>;

export const taskCompleteBody = z.object({
  result: z.enum(TASK_RESULTS),
  comment: text(1000).optional(),
  nextDueAt: z.coerce.date().optional(),
  version: z.number().int().min(0),
});
export type TaskCompleteBody = z.infer<typeof taskCompleteBody>;

export const taskBulkBody = z.object({
  clientIds: z
    .array(z.uuid())
    .min(1)
    .max(500)
    .refine((v) => new Set(v).size === v.length, { error: 'DUPLICATE' }),
  text: z.string().trim().min(1).max(2000),
  dueAt: z.coerce.date(),
});
export type TaskBulkBody = z.infer<typeof taskBulkBody>;
