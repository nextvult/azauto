import type { Worker } from 'bullmq';
import { domainEvents } from '../../../lib/domainEvents.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { startRuleWorkers, syncRuleSchedules } from './queues.js';
import { getRule, listRules, onRuleRegistered } from './registry.js';
import { ensureRuleRows } from './state.js';

/**
 * Worker jarayonida dvigatelni ishga tushirish (6.4.3-2): `AutomationRule` qatorlari (seed),
 * har qoidaga worker, rejalar. `company.timezone` yoki qoida parametri (`settings.updated`) va
 * qoida yoqilishi (`automation.rule_changed`) o'zgarsa rejalar qayta yoziladi.
 */

async function enabledOf(key: string): Promise<boolean> {
  const def = getRule(key);
  if (def?.canDisable === false) return true;
  const row = await prisma.automationRule.findUnique({
    where: { key },
    select: { enabled: true },
  });
  return !!row?.enabled;
}

export async function syncSchedules(keys?: string[]): Promise<void> {
  await syncRuleSchedules(enabledOf, keys);
}

let hooked = false;

function hookResync(): void {
  if (hooked) return;
  hooked = true;
  domainEvents.on(
    'settings.updated',
    async (p) => {
      if (p.keys.some((k) => k === 'company.timezone' || k.startsWith('automation.'))) {
        await syncSchedules();
      }
    },
    { id: '6.automation.schedules', mode: 'async' },
  );
  domainEvents.on(
    'automation.rule_changed',
    async (p) => {
      await syncSchedules([p.key]);
    },
    { id: '6.automation.rule_changed', mode: 'async' },
  );
}

/** API ham chaqiradi (async tinglovchilar ro'yxati ikkala jarayonda bir xil bo'lishi kerak). */
export function registerSchedulerListeners(): void {
  hookResync();
}

export async function startAutomationEngine(): Promise<Worker[]> {
  hookResync();
  await ensureRuleRows();
  onRuleRegistered((def) => {
    void ensureRuleRows([def])
      .then(() => syncSchedules([def.key]))
      .catch((err: unknown) => logger.error({ err, key: def.key }, 'automation: qoida ulanmadi'));
  });
  const workers = await startRuleWorkers();
  await syncSchedules();
  logger.info({ rules: listRules().length }, 'automation: dvigatel ishga tushdi');
  return workers;
}
