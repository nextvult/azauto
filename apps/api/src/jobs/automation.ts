import type { Worker } from 'bullmq';
import { startAutomationEngine } from '../modules/automation/engine/bootstrap.js';

/** 6-modul fon ishlari (6.4.3): har qoidaga `auto.{ruleKey}` navbati va rejalar. */
export async function startAutomationWorkers(): Promise<Worker[]> {
  return startAutomationEngine();
}
