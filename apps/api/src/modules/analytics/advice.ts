import type { AdviceKind, SettingValue } from '@azauto/shared';

/**
 * 7.3.9 «Xulosa va maslahat»: toza funksiya, tashqi chaqiruvsiz. Kirish — tayyor hisoblangan
 * bo'limlar, chiqish — `{ code, severity, params }` ro'yxati (`WARN` oldin, keyin `INFO`).
 */

export type AdviceSeverity = 'WARN' | 'INFO';

export interface Advice {
  code:
    | 'SOURCE_COMPARE'
    | 'FOLLOW_UP_HEAVY'
    | 'UNSORTED_WAITING'
    | 'LOST_TOP_REASON'
    | 'SLOW_FIRST_RESPONSE';
  severity: AdviceSeverity;
  params: Record<string, unknown>;
}

export interface AdviceInput {
  totalDeals: number;
  funnel: Array<{
    kind: string;
    stageId: string | null;
    count: number;
    role?: string | null;
    isDeleted?: boolean;
  }>;
  sources: Array<{ key: string; deals: number; conversionPct: number | null }>;
  employees: Array<{
    userId: string | null;
    firstResponse: { medianSec: number; cases: number } | null;
  }>;
  lostReasons: Array<{ code: string; count: number; sharePct: number | null }>;
  /** Jonli: hozir «Yangi kelganlar»da mas'ulsiz murojaatlar (davrdan mustaqil). */
  unsortedNow: number;
  settings: SettingValue<'analytics.advice'>;
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 10000) / 100 : null);

export function buildAdvice(i: AdviceInput): Advice[] {
  const s = i.settings;
  const out: Advice[] = [];

  // SOURCE_COMPARE: yetarli murojaati bor kamida 2 manba.
  const threshold = Math.max(s.minDeals, Math.ceil((i.totalDeals * s.minSharePct) / 100));
  const eligible = i.sources.filter((r) => r.deals >= threshold && r.conversionPct !== null);
  if (eligible.length >= 2) {
    let best = eligible[0]!;
    let worst = eligible[0]!;
    for (const r of eligible) {
      if (r.conversionPct! > best.conversionPct!) best = r;
      if (r.conversionPct! < worst.conversionPct!) worst = r;
    }
    if (worst.conversionPct! < best.conversionPct!) {
      out.push({
        code: 'SOURCE_COMPARE',
        severity: 'INFO',
        params: {
          best: { key: best.key, pct: best.conversionPct },
          worst: { key: worst.key, deals: worst.deals, pct: worst.conversionPct },
        },
      });
    }
  }

  // FOLLOW_UP_HEAVY: bosqich roli bo'yicha (nomi bo'yicha emas).
  const fu = i.funnel.find((f) => f.kind === 'STAGE' && f.role === 'FOLLOW_UP' && !f.isDeleted);
  if (fu && i.totalDeals > 0) {
    const share = pct(fu.count, i.totalDeals)!;
    if (share > s.followUpSharePct) {
      out.push({
        code: 'FOLLOW_UP_HEAVY',
        severity: 'WARN',
        params: { count: fu.count, sharePct: share, stageId: fu.stageId },
      });
    }
  }

  if (i.unsortedNow > 0) {
    out.push({ code: 'UNSORTED_WAITING', severity: 'WARN', params: { count: i.unsortedNow } });
  }

  const lostTotal = i.lostReasons.reduce((a, r) => a + r.count, 0);
  if (lostTotal >= s.lostMinCount && i.lostReasons.length) {
    const top = i.lostReasons.reduce((a, r) => (r.count > a.count ? r : a));
    // `Object.hasOwn`: sabab kodi `constructor` kabi bo'lsa prototipdan qiymat olinmaydi.
    const kind: AdviceKind = Object.hasOwn(s.lostReasonKinds, top.code)
      ? s.lostReasonKinds[top.code]!
      : 'GENERIC';
    out.push({
      code: 'LOST_TOP_REASON',
      severity: 'WARN',
      params: { code: top.code, pct: pct(top.count, lostTotal), kind },
    });
  }

  const slow = i.employees
    .filter(
      (e) =>
        e.userId &&
        e.firstResponse &&
        e.firstResponse.cases >= s.slowMinCases &&
        e.firstResponse.medianSec > s.slowMedianMinutes * 60,
    )
    .map((e) => ({
      userId: e.userId!,
      medianMin: Math.round((e.firstResponse!.medianSec / 60) * 10) / 10,
    }));
  if (slow.length) {
    out.push({
      code: 'SLOW_FIRST_RESPONSE',
      severity: 'WARN',
      params: { users: slow, targetMin: s.targetFirstResponseMinutes },
    });
  }

  return [...out.filter((a) => a.severity === 'WARN'), ...out.filter((a) => a.severity === 'INFO')];
}
