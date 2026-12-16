import type { Segment } from '@azauto/shared';
import { integrationsMode } from '../config/env.js';
import type { ServiceActor } from './actor.js';

/**
 * AI registri (S.2.10). Interfeys `lib/`da, amalga oshirish 9-modulda (`registerAiProvider`).
 * Ulanmagan yoki `INTEGRATIONS_MODE=off` → `getAiProvider()` `null` (S.1.3: xato tashlanmaydi).
 * Vazifa turlarining kirish/chiqish sxemalari 9-modul bilan birga `packages/shared`ga yoziladi;
 * hozircha umumiy `Record` (6-modul faqat `EXTRACT_CLIENT_INFO` natijasini o'qiydi).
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

/** `EXTRACT_CLIENT_INFO` natijasi (6.6.13). AI taxmin qilmaydi: bilmagan maydon bo'sh. */
export interface ExtractedClientInfo {
  name?: string | null;
  phone?: string | null;
  region?: string | null;
  vehicle?: { model: string; year?: number | null; fuel?: string | null } | null;
}

export interface AiProvider {
  isEnabled(task: AiTask): Promise<boolean>;
  run(
    task: AiTask,
    input: Record<string, unknown>,
    ctx: {
      actor: ServiceActor;
      clientId?: string;
      segment?: Segment;
      priority?: 'INTERACTIVE' | 'BACKGROUND';
    },
  ): Promise<{ data: Record<string, unknown>; usageId: string; model: string }>;
}

let provider: AiProvider | null = null;

export function registerAiProvider(p: AiProvider | null): void {
  provider = p;
}

export function getAiProvider(): AiProvider | null {
  if (integrationsMode() === 'off') return null;
  return provider;
}
