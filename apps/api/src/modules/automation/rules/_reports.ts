import type { Segment } from '@azauto/shared';
import { logger } from '../../../lib/logger.js';
import { listReportSections, type ReportKey } from '../../../lib/registries.js';
import { isWithin, localDate, type TimeWindow } from '../../../lib/time.js';
import type { RuleContext } from '../engine/registry.js';

/**
 * Kunlik hisobotlar (6.6.17) uchun umumiy: oyna (har 5 daqiqada, kuniga bir marta — dedupe),
 * 7/9-modul bo'limlari registrdan (`registerReportSection`). Bo'lim ro'yxatdan o'tmagan yoki
 * `null` qaytarsa, hisobot shu bo'limsiz ketadi; bo'lim xatosi hisobotni to'xtatmaydi.
 */

export const REPORT_CRON = '*/5 * * * *';

export function inWindow(ctx: RuleContext<unknown>, w: TimeWindow): boolean {
  return isWithin(w, ctx.now, ctx.tz);
}

export const today = (ctx: RuleContext<unknown>) => localDate(ctx.now, ctx.tz);

export async function collectSections(
  report: ReportKey,
  input: { date: string; segment?: Segment; userId?: string },
): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const { sectionKey, provider } of listReportSections(report)) {
    try {
      const v = await provider(input);
      if (v !== null && v !== undefined) out[sectionKey] = v;
    } catch (err) {
      logger.warn({ err, report, sectionKey }, "automation: hisobot bo'limi xato berdi");
    }
  }
  return out;
}

/** Payload JSON'ga mos (Date → ISO, Decimal → satr). */
export function plain<T>(v: T): unknown {
  return JSON.parse(JSON.stringify(v)) as unknown;
}
