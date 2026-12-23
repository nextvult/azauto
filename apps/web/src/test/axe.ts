/**
 * Kirish imkoniyati tekshiruvi (F.15, B5): `axe-core` jsdom'da. Faqat `critical`/`serious`
 * buzilishlar xato hisoblanadi. jsdom rang va joylashuvni hisoblamaydi, shuning uchun
 * `color-contrast` bu yerda o'chiq — kontrast haqiqiy brauzerda (Playwright + axe) tekshiriladi.
 */
import axe from 'axe-core';

const BLOCKING = new Set(['critical', 'serious']);

export type A11yViolation = { id: string; impact: string; help: string; targets: string[] };

export async function findA11yViolations(
  root: Element = document.body,
  options: { disable?: string[] } = {},
): Promise<A11yViolation[]> {
  const rules: Record<string, { enabled: boolean }> = { 'color-contrast': { enabled: false } };
  for (const id of options.disable ?? []) rules[id] = { enabled: false };
  const result = await axe.run(root, { rules, resultTypes: ['violations'] });
  return result.violations
    .filter((v) => BLOCKING.has(v.impact ?? ''))
    .map((v) => ({
      id: v.id,
      impact: v.impact ?? '',
      help: v.help,
      targets: v.nodes.map((n) => n.target.join(' ')),
    }));
}

/** Xato xabarida qoida va elementlar ko'rinadi (`expect(...).toEqual([])` o'rniga). */
export function formatA11y(violations: A11yViolation[]): string {
  return violations
    .map((v) => `${v.impact} ${v.id}: ${v.help}\n  ${v.targets.join('\n  ')}`)
    .join('\n');
}
