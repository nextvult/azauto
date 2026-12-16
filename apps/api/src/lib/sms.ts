import { integrationsMode } from '../config/env.js';
import type { Tx } from './prisma.js';

/**
 * SMS registri (S.2.10). Interfeys `lib/`da, amalga oshirish (Eskiz va sandbox transporti, pul
 * himoyasi limitlari `sms.limits`) 9-modulda (`registerSmsService`). Ulanmagan holatda
 * `isConnected → false`, `sendAutomated → SKIPPED NOT_CONNECTED` (S.1.3).
 */
export type SmsKind =
  | 'FORM_LEAD'
  | 'ORDER_DELIVERED'
  | 'PAD_REMINDER'
  | 'TG_NOT_FOUND_LINK'
  | 'SHOP_OTP'
  | 'TEST';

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

export interface SmsSendInput {
  refId: string;
  clientId?: string;
  phone?: string;
  text: string;
  purpose?: string;
  authorType?: 'AUTO' | 'AI';
}

export interface SmsSendResult {
  status: 'QUEUED' | 'SKIPPED';
  reason?: SmsSkipReason;
  dispatchId?: string;
  messageId?: string;
}

export interface SmsService {
  isConnected(): Promise<boolean>;
  sendAutomated(kind: SmsKind, input: SmsSendInput, opts?: { tx?: Tx }): Promise<SmsSendResult>;
}

const notConnected: SmsService = {
  isConnected: () => Promise.resolve(false),
  sendAutomated: () => Promise.resolve({ status: 'SKIPPED', reason: 'NOT_CONNECTED' }),
};

let service: SmsService = notConnected;

export function registerSmsService(s: SmsService | null): void {
  service = s ?? notConnected;
}

export const sms: SmsService = {
  isConnected: () => (integrationsMode() === 'off' ? Promise.resolve(false) : service.isConnected()),
  sendAutomated: (kind, input, opts) =>
    integrationsMode() === 'off'
      ? Promise.resolve({ status: 'SKIPPED', reason: 'NOT_CONNECTED' })
      : service.sendAutomated(kind, input, opts),
};
