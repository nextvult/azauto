import type { Tx } from './prisma.js';
// --- 6-modul ---
import { integrationsMode } from '../config/env.js';

/**
 * SMS registri (S.2.10, egasi 9-modul). Standart: `isConnected → false`,
 * `sendAutomated → SKIPPED NOT_CONNECTED`. Pul himoyasi limitlari 9-modul amalga oshirishida.
 */
export type SmsKind =
  'FORM_LEAD' | 'ORDER_DELIVERED' | 'PAD_REMINDER' | 'TG_NOT_FOUND_LINK' | 'SHOP_OTP' | 'TEST';
export type SmsSkipReason =
  | 'NOT_CONNECTED'
  | 'ALREADY_SENT'
  | 'PHONE_24H'
  | 'DAILY_LIMIT'
  | 'PER_TICK_LIMIT'
  | 'NO_PHONE'
  | 'INVALID_PHONE'
  | 'CLIENT_BLOCKED'
  | 'CLIENT_DELETED'
  | 'PROVIDER_ERROR';

export interface SmsService {
  isConnected(): Promise<boolean>;
  sendAutomated(
    kind: SmsKind,
    input: {
      refId: string;
      clientId?: string;
      phone?: string;
      text: string;
      purpose?: string;
      authorType?: 'AUTO' | 'AI';
    },
    opts?: { tx?: Tx },
  ): Promise<{
    status: 'QUEUED' | 'SKIPPED';
    reason?: SmsSkipReason;
    dispatchId?: string;
    messageId?: string;
  }>;
}

const notConnected: SmsService = {
  isConnected: () => Promise.resolve(false),
  sendAutomated: () => Promise.resolve({ status: 'SKIPPED', reason: 'NOT_CONNECTED' }),
};

let impl: SmsService = notConnected;

export function registerSmsService(s: SmsService | null): void {
  impl = s ?? notConnected;
}

export const sms: SmsService = {
  // --- 6-modul --- (6.4.9, S.7): `INTEGRATIONS_MODE=off` → hech narsa chiqmaydi.
  isConnected: () => (integrationsMode() === 'off' ? Promise.resolve(false) : impl.isConnected()),
  sendAutomated: (kind, input, opts) =>
    integrationsMode() === 'off'
      ? Promise.resolve({ status: 'SKIPPED', reason: 'NOT_CONNECTED' })
      : impl.sendAutomated(kind, input, opts),
};
