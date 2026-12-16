import type { PayEmployee, SalaryCalc } from './types';

// Oylik formulasi (maket 17 izohi): Jami = Oklad + Sotuvdan ulush + Foydadan ulush − Kam ishlangan
// − (Javob + Vazifa + Qo'lda jarimalar). Usta/kuryer: ishlar − qo'lda jarimalar. Hammasi $ da,
// so'm = $ × kurs. Har qism sentgacha yaxlitlanadi (maketdagi raqamlar shunday chiqadi).

export const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (xs: readonly { usd: number }[]) => round2(xs.reduce((a, x) => a + x.usd, 0));

export function okladUsd(c: SalaryCalc, rate: number) {
  return round2(c.okladSom / rate);
}
export function profitShare(c: SalaryCalc) {
  return round2((c.profitUsd * c.profitPct) / 100);
}
export const replySum = (c: SalaryCalc) => sum(c.reply);
export const taskSum = (c: SalaryCalc) => sum(c.tasks);
export const manualSum = (e: PayEmployee) => sum(e.calc.manual);

/** Ish haqi qismi: oklad (operator, menejer) yoki bajarilgan ishlar (usta, kuryer). */
export function baseUsd(e: PayEmployee, rate: number) {
  const c = e.calc;
  if (c.kind === 'salary') return okladUsd(c, rate);
  return c.kind === 'master' ? c.worksUsd : c.deliveriesUsd;
}

export function totalUsd(e: PayEmployee, rate: number) {
  const c = e.calc;
  if (c.kind !== 'salary') return round2(baseUsd(e, rate) - manualSum(e));
  return round2(
    okladUsd(c, rate) +
      c.salesUsd +
      profitShare(c) -
      c.underUsd -
      (replySum(c) + taskSum(c) + manualSum(e)),
  );
}

export const toSom = (usd: number, rate: number) => Math.round(usd * rate);

/**
 * Fond so'mda — qatorlardagi so'm summalarining yig'indisi (har qator alohida yaxlitlanadi):
 * jami qator ustundagi raqamlar bilan aynan mos bo'lsin.
 */
export function fundSom(employees: readonly PayEmployee[], rate: number): number {
  return employees.reduce((a, e) => a + toSom(totalUsd(e, rate), rate), 0);
}

export type PayTotals = {
  fund: number;
  oklad: number;
  works: number;
  sales: number;
  profit: number;
  under: number;
  reply: number;
  task: number;
  manual: number;
  deductions: number;
  count: number;
  byRole: Record<PayEmployee['role'], number>;
};

export function payTotals(list: readonly PayEmployee[], rate: number): PayTotals {
  const t: PayTotals = {
    fund: 0,
    oklad: 0,
    works: 0,
    sales: 0,
    profit: 0,
    under: 0,
    reply: 0,
    task: 0,
    manual: 0,
    deductions: 0,
    count: list.length,
    byRole: { operator: 0, wholesale: 0, master: 0, courier: 0 },
  };
  for (const e of list) {
    const c = e.calc;
    t.byRole[e.role] += 1;
    t.fund += totalUsd(e, rate);
    t.manual += manualSum(e);
    if (c.kind === 'salary') {
      t.oklad += okladUsd(c, rate);
      t.sales += c.salesUsd;
      t.profit += profitShare(c);
      t.under += c.underUsd;
      t.reply += replySum(c);
      t.task += taskSum(c);
    } else t.works += baseUsd(e, rate);
  }
  for (const k of [
    'fund',
    'oklad',
    'works',
    'sales',
    'profit',
    'under',
    'reply',
    'task',
    'manual',
  ] as const)
    t[k] = round2(t[k]);
  t.deductions = round2(t.under + t.reply + t.task + t.manual);
  return t;
}
