import type { FiringReason } from '@azauto/shared';
import type { SmsSkipReason } from '../../../lib/sms.js';
import type { ActionResult } from '../engine/registry.js';
import { isUzMobile } from '../engine/subject.js';

/**
 * SMS qoidalari uchun umumiy (6.6.10, 6.6.16, 6.6.19): mobil raqam tanlash va 9-modul
 * `sms.sendAutomated` natijasini `RuleFiring` sababiga moslashtirish.
 */

/** Mijozning birinchi O'zbekiston mobil raqami; telefon yo'q → `NO_PHONE`, mos emas → `INVALID_PHONE`. */
export function pickMobile(phones: string[]): { phone: string } | { skip: FiringReason } {
  if (!phones.length) return { skip: 'NO_PHONE' };
  const p = phones.find(isUzMobile);
  return p ? { phone: p } : { skip: 'INVALID_PHONE' };
}

/** 6.6.10 jadvali: 9-modul sababi → 6-modul sababi. */
export function smsReason(r: SmsSkipReason | undefined): FiringReason {
  switch (r) {
    case 'NOT_CONNECTED':
      return 'SMS_NOT_CONNECTED';
    case 'ALREADY_SENT':
      return 'ALREADY_SENT_DEAL';
    case 'PHONE_24H':
      return 'PHONE_COOLDOWN';
    case 'DAILY_LIMIT':
      return 'DAILY_LIMIT';
    case 'PER_TICK_LIMIT':
      return 'PER_TICK_LIMIT';
    case 'NO_PHONE':
      return 'NO_PHONE';
    case 'INVALID_PHONE':
      return 'INVALID_PHONE';
    case 'CLIENT_BLOCKED':
      return 'CLIENT_BLOCKED';
    case 'CLIENT_DELETED':
      return 'CLIENT_DELETED';
    default:
      return 'PROVIDER_REJECTED';
  }
}

/** `sms.sendAutomated` natijasi → harakat natijasi (`PROVIDER_ERROR` → `FAILED`). */
export function smsResult(r: {
  status: 'QUEUED' | 'SKIPPED';
  reason?: SmsSkipReason;
  messageId?: string;
  dispatchId?: string;
}): ActionResult {
  if (r.status === 'QUEUED') {
    return {
      ...(r.messageId ? { messageId: r.messageId } : {}),
      data: { ...(r.dispatchId ? { dispatchId: r.dispatchId } : {}) },
    };
  }
  if (r.reason === 'PROVIDER_ERROR') return { status: 'FAILED', reason: 'PROVIDER_REJECTED' };
  return { status: 'SKIPPED', reason: smsReason(r.reason) };
}

/** Shablon o'zgaruvchilari: `{nom}` → qiymat (noma'lum o'zgaruvchi o'zgarmaydi). */
export function fillVars(text: string, vars: Record<string, string>): string {
  return text.replace(/\{([\p{L}\w]+)\}/gu, (m, k: string) => (k in vars ? vars[k]! : m));
}
