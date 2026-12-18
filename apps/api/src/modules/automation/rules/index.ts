import { registerRule, type RuleDefinition } from '../engine/registry.js';
import { rule as ai_stage_advance } from './ai_stage_advance.rule.js';
import { rule as silence_15min } from './silence_15min.rule.js';
import { rule as follow_up_chain } from './follow_up_chain.rule.js';
import { rule as stale_lead_close } from './stale_lead_close.rule.js';
import { rule as awaiting_reply_task } from './awaiting_reply_task.rule.js';
import { rule as awaiting_reply_owner_alert } from './awaiting_reply_owner_alert.rule.js';
import { rule as awaiting_reply_digest } from './awaiting_reply_digest.rule.js';
import { rule as overdue_task_alert } from './overdue_task_alert.rule.js';
import { rule as form_signal } from './form_signal.rule.js';
import { rule as form_sms } from './form_sms.rule.js';
import { rule as missed_call } from './missed_call.rule.js';
import { rule as phone_given } from './phone_given.rule.js';
import { rule as ai_extract } from './ai_extract.rule.js';
import { rule as stage_auto_message } from './stage_auto_message.rule.js';
import { rule as night_autoreply } from './night_autoreply.rule.js';
import { rule as reminder_sms } from './reminder_sms.rule.js';
import { rule as order_delivered_sms } from './order_delivered_sms.rule.js';
import { rule as attendance_staff_not_started } from './attendance_staff_not_started.rule.js';
import { rule as daily_summary } from './daily_summary.rule.js';
import { rule as morning_plan } from './morning_plan.rule.js';
import { rule as team_digest } from './team_digest.rule.js';
import { rule as housekeeping } from './housekeeping.rule.js';
import { rule as state_reconcile } from './state_reconcile.rule.js';

/** 6-modulning o'z qoidalari (6.6). Har qoida alohida faylda. */
export const BUILTIN_RULES = [
  ai_stage_advance,
  silence_15min,
  follow_up_chain,
  stale_lead_close,
  awaiting_reply_task,
  awaiting_reply_owner_alert,
  awaiting_reply_digest,
  overdue_task_alert,
  form_signal,
  form_sms,
  missed_call,
  phone_given,
  ai_extract,
  stage_auto_message,
  night_autoreply,
  reminder_sms,
  order_delivered_sms,
  attendance_staff_not_started,
  daily_summary,
  morning_plan,
  team_digest,
  housekeeping,
  state_reconcile,
] as RuleDefinition<unknown>[];

let registered = false;

export function registerBuiltinRules(): void {
  if (registered) return;
  registered = true;
  for (const r of BUILTIN_RULES) registerRule(r);
}
