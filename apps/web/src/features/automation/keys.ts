import type { Segment } from '@azauto/shared';
import { cleanParams } from '@/api/keys';

// F.5.2: 6-modul kalitlari. Qoidalar paneli va jurnal global (segmentsiz), avtoxabarlar va zanjir
// qadami joriy segment bo'yicha (6.6.14, 6.8).
export type FiringFilters = {
  ruleKey?: string;
  clientId?: string;
  status?: string;
};

export const automationKeys = {
  root: ['automation'] as const,
  rules: ['automation', 'rules'] as const,
  rule: (key: string) => ['automation', 'rules', key] as const,
  firings: (f: FiringFilters) => ['automation', 'firings', cleanParams(f)] as const,
  autoMessages: (s: Segment) => ['automation', s, 'auto-messages'] as const,
  /** Doska kartochkasidagi zanjir qadami (har murojaat alohida, so'rov to'plab yuboriladi). */
  chains: ['automation', 'chains'] as const,
  chain: (s: Segment, dealId: string) => ['automation', 'chains', s, dealId] as const,
  reminderSms: (taskId: string) => ['automation', 'reminder-sms', taskId] as const,
  client: (s: Segment, clientId: string) => ['automation', 'client', s, clientId] as const,
  clients: ['automation', 'client'] as const,
  /**
   * `GET /settings` — Sozlamalar sahifasi bilan bitta kesh (`features/settings` `settingsPageKeys`
   * bilan bir xil kalit): `settings.updated` hodisasi (core) uni `['settings']` prefiksi bilan bekor qiladi.
   */
  categories: ['automation', 'categories'] as const,
  settings: (s: Segment) => ['settings', 'list', s] as const,
};
