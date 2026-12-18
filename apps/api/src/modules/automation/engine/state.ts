import { type Prisma, prisma, type Db } from '../../../lib/prisma.js';
import { listRules, type RuleDefinition, type RuleState } from './registry.js';

/** Vaqt manbai (6.4.8): testlarda `vi.setSystemTime` bilan almashtiriladi. */
export const clock = { now: (): Date => new Date() };

/**
 * `AutomationRule` qatorlari (6.3.1). Seed: registrdagi standart holat (yoqiq bo'lsa
 * `enabledAt = now`). Bir nechta jarayon bir vaqtda chaqirsa ham `ON CONFLICT DO NOTHING`.
 */
export async function ensureRuleRows(defs: RuleDefinition<unknown>[] = listRules()): Promise<void> {
  if (!defs.length) return;
  const now = clock.now();
  await prisma.$executeRaw`
    INSERT INTO "AutomationRule" (key, enabled, "enabledAt", "updatedAt")
    SELECT k, e, CASE WHEN e THEN ${now}::timestamptz END, ${now}::timestamptz
    FROM unnest(${defs.map((d) => d.key)}::text[], ${defs.map((d) => d.defaultEnabled)}::bool[])
      AS t(k, e)
    ON CONFLICT (key) DO NOTHING`;
}

const stateSelect = {
  key: true,
  enabled: true,
  enabledAt: true,
  dryRun: true,
  lastSuccessAt: true,
  suspendedUntil: true,
} satisfies Prisma.AutomationRuleSelect;

/** Qoida holati; qator bo'lmasa standart bilan yaratiladi. */
export async function getRuleState(
  def: RuleDefinition<unknown>,
  db: Db = prisma,
): Promise<RuleState> {
  const row = await db.automationRule.findUnique({ where: { key: def.key }, select: stateSelect });
  if (row) return { ...row, enabled: row.enabled || def.canDisable === false };
  await ensureRuleRows([def]);
  const created = await db.automationRule.findUniqueOrThrow({
    where: { key: def.key },
    select: stateSelect,
  });
  return { ...created, enabled: created.enabled || def.canDisable === false };
}

/** Hodisa/DELAYED harakatidan keyin panel maydonlari (6.3.2: alohida `RuleRun` yozilmaydi). */
export async function touchRule(
  key: string,
  r: { ok: boolean; affected: number; error?: string | null },
): Promise<void> {
  const now = clock.now();
  await prisma.automationRule.updateMany({
    where: { key },
    data: r.ok
      ? {
          lastRunAt: now,
          lastRunStatus: 'OK',
          lastSuccessAt: now,
          lastAffected: r.affected,
          dependencyFailures: 0,
        }
      : {
          lastRunAt: now,
          lastRunStatus: 'FAILED',
          lastError: r.error ?? null,
          lastErrorAt: now,
        },
  });
}
