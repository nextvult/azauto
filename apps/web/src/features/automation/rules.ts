import type { AutomationRuleRow } from '@azauto/shared';

/** 6.8: qo'lda ishga tushirish — rejali qoidalar va `awaiting_reply_task` (`manualRun`). */
export function isRunnable(row: Pick<AutomationRuleRow, 'key' | 'mechanism'>): boolean {
  return row.mechanism !== 'EVENT' && row.mechanism !== 'DELAYED'
    ? true
    : row.key === 'awaiting_reply_task';
}
