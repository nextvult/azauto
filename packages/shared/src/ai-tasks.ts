import { z } from 'zod';

/**
 * AI vazifalarining chiqish sxemalari (9.12.1, 9-modul). Chiqish **har doim** shu sxema bilan
 * tekshiriladi; JSON sxema Claude'ga `output_config.format` sifatida beriladi.
 */

const s = z.string().max(4000);
const ns = s.nullable();

export const AI_TASK_OUTPUTS = {
  REPLY_SUGGEST: z.object({ text: z.string().min(1).max(2000) }),
  CHAT_SUMMARY: z.object({ wish: s, agreement: s, nextStep: s }),
  EXTRACT_CLIENT_INFO: z.object({
    name: ns,
    phone: ns,
    phones: z.array(z.string().max(50)).max(10),
    region: ns,
    vehicle: z
      .object({
        make: ns,
        model: z.string().min(1).max(200),
        year: z.number().int().nullable(),
        fuel: ns,
      })
      .nullable(),
    partNeeded: ns,
  }),
  RECEIPT_READ: z.object({
    isReceipt: z.boolean(),
    amount: z.number().nullable(),
    currency: ns,
    date: ns,
    from: ns,
    to: ns,
    cardLast4: z.string().max(8).nullable(),
    service: ns,
    success: z.boolean().nullable(),
  }),
  WHOLESALE_LIST_PARSE: z.object({
    lines: z
      .array(
        z.object({
          raw: z.string().max(500),
          catalogNo: z.string().max(100).nullable(),
          vehicle: z.string().max(200).nullable(),
          position: z.string().max(200).nullable(),
          quality: z.string().max(100).nullable(),
          qty: z.number().min(0).max(100_000),
        }),
      )
      .max(200),
  }),
  STAGE_SIGNALS: z.object({ vehicleIdentified: z.boolean(), priceGiven: z.boolean() }),
  TASK_SUGGEST: z.object({ needed: z.boolean(), text: ns, dueAt: ns }),
  CALL_SUMMARY: z.object({ summary: s, vehicle: ns, region: ns }),
  CALL_COACH: z.object({
    score: z.number().int().min(0).max(100),
    summary: s,
    strengths: z.array(z.string().max(500)).max(10),
    mistakes: z.array(z.string().max(500)).max(10),
    advice: s,
  }),
  COACH_DAILY_ADVICE: z.object({ text: z.string().max(4000) }),
  COACH_MORNING_STRATEGY: z.object({ text: z.string().max(4000) }),
  COACH_TIPS: z.object({ text: z.string().max(4000) }),
  COACH_MONTHLY_MISTAKES: z.object({
    items: z
      .array(
        z.object({
          userId: ns,
          mistakes: z
            .array(z.object({ text: z.string().max(500), count: z.number().int().min(0) }))
            .max(10),
        }),
      )
      .max(500),
  }),
} satisfies Record<string, z.ZodType>;

export type AiTaskName = keyof typeof AI_TASK_OUTPUTS;
export type AiTaskOutputOf<T extends AiTaskName> = z.infer<(typeof AI_TASK_OUTPUTS)[T]>;
