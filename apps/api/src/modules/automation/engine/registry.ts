import type {
  FiringAction,
  FiringReason,
  RuleGroup,
  RuleMechanism,
  Segment,
  StageRole,
} from '@azauto/shared';
import type { DomainEventName, DomainEvents } from '../../../lib/domainEvents.js';
import type { Tx } from '../../../lib/prisma.js';

/**
 * Qoidalar registri (6.4.12, S.2.11). 6-modul qoidalari `rules/*.rule.ts` da; boshqa modullar
 * (9: `coach_daily`) o'z fon ishini `registerRule` bilan qo'shadi — panel, jurnal va qulflar umumiy.
 */

export interface RuleState {
  key: string;
  enabled: boolean;
  enabledAt: Date | null;
  dryRun: boolean;
  lastSuccessAt: Date | null;
  suspendedUntil: Date | null;
}

/** Harakat tavsifi (6.4.6). `dedupeKey` — aynan qaysi hodisa (6.4.5). */
export interface FireSpec {
  dedupeKey: string;
  action: FiringAction;
  clientId?: string | null;
  dealId?: string | null;
  taskId?: string | null;
  step?: number | null;
  data?: Record<string, unknown>;
  recipientIds?: string[];
  /** Oldindan ko'rish uchun qisqa izoh. */
  detail?: string;
}

/** Shart qulf ichida qayta tekshiriladi: `skip` — qat'iy rad (yoziladi), `retryAt` — vaqtinchalik. */
export type GuardResult = { skip: FiringReason } | { retryAt: Date } | null | undefined;

export interface ActionResult {
  status?: 'DONE' | 'SKIPPED' | 'FAILED' | 'BUFFERED';
  reason?: FiringReason | null;
  taskId?: string | null;
  messageId?: string | null;
  dealId?: string | null;
  recipientIds?: string[];
  data?: Record<string, unknown>;
}

export type FireOutcome =
  | {
      status: 'DONE' | 'SKIPPED' | 'FAILED' | 'BUFFERED' | 'DRY_RUN';
      firingId: string;
      reason?: string | null;
    }
  | { status: 'ALREADY_DONE'; firingId: null }
  | { status: 'DEFERRED'; firingId: null; retryAt: Date }
  | { status: 'PREVIEW'; firingId: null };

export interface PreviewItem {
  clientId: string | null;
  dealId?: string | null;
  action: string;
  step?: number | null;
  detail?: string;
}

export interface RuleContext<P = unknown> {
  key: string;
  now: Date;
  tz: string;
  params: P;
  rule: RuleState;
  /** Rejali o'tish ichida bo'lsa. */
  runId: string | null;
  preview: boolean;
  fire(
    spec: FireSpec,
    action: (tx: Tx, firingId: string) => Promise<ActionResult | void>,
    guard?: (tx: Tx) => Promise<GuardResult>,
  ): Promise<FireOutcome>;
  /** Qat'iy rad: `SKIPPED` firing yoziladi (takrorlanmaydi). */
  skip(spec: FireSpec, reason: FiringReason): Promise<FireOutcome>;
  /** Kechiktirilgan job (6.4.3): `jobId = {ruleKey}.{dedupeKey}`. */
  schedule(dedupeKey: string, at: Date, data?: Record<string, unknown>): Promise<void>;
  /** SWEEP sanog'i (6.3.2): `RuleRun.scanned` / `skipReasons`. */
  count(kind: 'scanned' | 'affected' | 'failed', n?: number): void;
  countSkip(reason: string, n?: number): void;
}

export interface RuleJobData {
  ruleKey: string;
  dedupeKey: string;
  data: Record<string, unknown>;
  /** Birlashtiriladigan job (`scheduleRuleJob(…, { coalesce: true })`). */
  coalesce?: boolean;
}

/** Job natijasi: `rescheduleAt` — oyna tashqarisi, job o'sha vaqtga suriladi (6.4.3-4). */
export type JobOutcome = { rescheduleAt: Date } | void;

export interface RuleDefinition<P = unknown> {
  key: string;
  group: RuleGroup;
  segments: Segment[];
  mechanism: RuleMechanism;
  defaultEnabled: boolean;
  canDisable?: boolean;
  requires?: Array<'AI' | 'SMS' | 'MESSAGING_CHANNEL' | 'TELEGRAM_BOT'>;
  /** Kerakli bosqich rollari (panelda `STAGE_ROLE_MISSING`). */
  stageRoles?: Array<{ segment: Segment; role: StageRole }>;
  loadParams?(): Promise<P>;
  /** Rejali o'tish: `every` (ms) yoki `cron` (kompaniya zonasida). */
  schedule?: { every?: number; cron?: string; trigger?: 'SCHEDULE' | 'RECONCILE' };
  run?(ctx: RuleContext<P>): Promise<void>;
  onJob?(job: RuleJobData, ctx: RuleContext<P>): Promise<JobOutcome>;
  /** Navbat tezligi (6.4.7). */
  limiter?: () => Promise<{ max: number; durationMs: number } | null>;
  /** Qo'lda ishga tushirish mumkinmi (SWEEP/DUE_SCAN/CRON — doim; DELAYED — shu bilan). */
  manualRun?: { unlimited: boolean };
  /**
   * Hodisa ishlovchilari (6.4.12 `listens`): `listen(event, fn)` bilan yoziladi. Tarqatuvchi
   * (`dispatch.ts`) avval proyeksiyani yangilaydi, keyin yoqiq qoidalarniki chaqiriladi.
   */
  listens?: Array<RuleListener<P>>;
  /** Bufer flush (6.5.5). */
  flush?(ctx: RuleContext<P>): Promise<void>;
}

export interface RuleListener<P = unknown> {
  event: DomainEventName;
  on(e: never, ctx: RuleContext<P>): Promise<void>;
}

/** Turli hodisa uchun turlangan ishlovchi. */
export function listen<E extends DomainEventName, P = unknown>(
  event: E,
  on: (e: DomainEvents[E], ctx: RuleContext<P>) => Promise<void>,
): RuleListener<P> {
  return { event, on: on };
}

const rules = new Map<string, RuleDefinition<unknown>>();
const listeners = new Set<(def: RuleDefinition<unknown>) => void>();

/** `registerRule` (S.2.11). Takroriy kalit — dasturchi xatosi. */
export function registerRule<P>(def: RuleDefinition<P>): () => void {
  if (!/^[a-z][a-z0-9_]{1,59}$/.test(def.key)) {
    throw new Error(`registerRule: kalit snake_case bo'lishi kerak (${def.key})`);
  }
  if (rules.has(def.key)) throw new Error(`registerRule: "${def.key}" allaqachon bor`);
  const entry = def as RuleDefinition<unknown>;
  rules.set(def.key, entry);
  for (const l of listeners) l(entry);
  return () => {
    if (rules.get(def.key) === entry) rules.delete(def.key);
  };
}

export function getRule(key: string): RuleDefinition<unknown> | undefined {
  return rules.get(key);
}

export function listRules(): RuleDefinition<unknown>[] {
  return [...rules.values()];
}

/** Ichki: registrga qo'shilgan qoidaga tinglovchi (rejalovchi yangi qoidani ulaydi). */
export function onRuleRegistered(fn: (def: RuleDefinition<unknown>) => void): void {
  listeners.add(fn);
}
