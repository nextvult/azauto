import type { AutomationRuleDetail, AutomationRuleRow, RuleFiringView } from '@azauto/shared';

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

/** Backend `ruleRow` shakli (automation.service.ts). */
export function makeRuleRow(over: Partial<AutomationRuleRow> = {}): AutomationRuleRow {
  return {
    key: 'housekeeping',
    group: 'SYSTEM',
    segments: ['RETAIL', 'WHOLESALE'],
    mechanism: 'CRON',
    enabled: true,
    enabledAt: '2026-12-01T05:00:00.000Z',
    dryRun: false,
    canDisable: true,
    version: 3,
    health: 'OK',
    blockedBy: [],
    warnings: [],
    lastRunAt: '2026-12-20T05:00:00.000Z',
    lastRunStatus: 'OK',
    lastSuccessAt: '2026-12-20T05:00:00.000Z',
    lastAffected: 4,
    lastError: null,
    lastErrorAt: null,
    consecutiveFailures: 0,
    suspendedUntil: null,
    suspendReason: null,
    last24h: { done: 7, skipped: 2, failed: 0, dryRun: 0, skipReasons: { NOT_DUE: 2 } },
    queue: { waiting: 0, delayed: 0, active: 0, failed: 0 },
    nextRunAt: null,
    ...over,
  };
}

export function makeFiring(over: Partial<RuleFiringView> = {}): RuleFiringView {
  return {
    id: uuid(),
    ruleKey: 'missed_call',
    dedupeKey: 'x',
    status: 'DONE',
    action: 'TASK',
    reason: null,
    clientId: uuid(),
    dealId: null,
    taskId: null,
    messageId: null,
    recipientIds: [],
    step: null,
    data: null,
    attempts: 1,
    runId: null,
    firedAt: '2026-12-20T06:00:00.000Z',
    updatedAt: '2026-12-20T06:00:00.000Z',
    ...over,
  };
}

export function makeRuleDetail(over: Partial<AutomationRuleDetail> = {}): AutomationRuleDetail {
  return { ...makeRuleRow(), params: {}, runs: [], firings: [], ...over };
}
