import type { Segment } from '@azauto/shared';
import type { ServiceActor } from './actor.js';

/**
 * AI registri (S.2.10, egasi 9-modul). Amalga oshirishni 9-modul `registerAiProvider` bilan
 * qo'yadi; ulanmagan bo'lsa `getAiProvider()` `null` — chaqiruvchi «ulanmagan» natija qaytaradi
 * (S.1.3), xato tashlanmaydi. Bu fayl 8-modulga kerak minimal interfeys (vazifalar ro'yxati
 * va Zod sxemalari 9-modulda `packages/shared/ai-tasks.ts` ga ko'chadi).
 */
export type AiTask =
  | 'REPLY_SUGGEST'
  | 'CHAT_SUMMARY'
  | 'EXTRACT_CLIENT_INFO'
  | 'RECEIPT_READ'
  | 'WHOLESALE_LIST_PARSE'
  | 'CATALOG_IMPORT'
  | 'CAR_NAME_TRANSLATE'
  | 'STAGE_SIGNALS'
  | 'TASK_SUGGEST'
  | 'CALL_SUMMARY'
  | 'CALL_COACH'
  | 'COACH_DAILY_ADVICE'
  | 'COACH_MORNING_STRATEGY'
  | 'COACH_TIPS'
  | 'COACH_MONTHLY_MISTAKES';

/** 8-modul vazifalari kirish/chiqish turlari (qolganlari 9-modulda aniqlanadi). */
export interface AiTaskInput {
  CATALOG_IMPORT: { text?: string; image?: { mime: string; data: Buffer } };
  CAR_NAME_TRANSLATE: { names: string[] };
  [task: string]: unknown;
}
export interface AiTaskOutput {
  CATALOG_IMPORT: unknown;
  CAR_NAME_TRANSLATE: Array<{ original: string; latin: string }>;
  [task: string]: unknown;
}

export type AiActor = ServiceActor | { type: 'USER'; userId: string };

export interface AiProvider {
  isEnabled(task: AiTask): Promise<boolean>;
  run<T extends AiTask>(
    task: T,
    input: T extends keyof AiTaskInput ? AiTaskInput[T] : unknown,
    ctx: {
      actor: AiActor;
      clientId?: string;
      segment?: Segment;
      priority?: 'INTERACTIVE' | 'BACKGROUND';
    },
  ): Promise<{
    data: T extends keyof AiTaskOutput ? AiTaskOutput[T] : unknown;
    usageId: string;
    model: string;
  }>;
}

let provider: AiProvider | null = null;

export function registerAiProvider(p: AiProvider | null): void {
  provider = p;
}

/** Ulanmagan bo'lsa `null` (S.2.10). */
export function getAiProvider(): AiProvider | null {
  return provider;
}
