import type { IntegrationKind, Segment } from '@azauto/shared';

// F.5.2: 9-modul keshlari. Ulanishlar segmentga bog'liq emas (GLOBAL). `integration.status`
// socket hodisasi (`admins`) butun `['integrations']` prefiksini bekor qiladi (realtime.ts).
export const integrationsKeys = {
  root: ['integrations'] as const,
  list: (kind: IntegrationKind) => ['integrations', 'list', kind] as const,
  channelAccounts: ['integrations', 'channelAccounts'] as const,
  leadSources: (s: Segment) => ['integrations', 'leadSources', s] as const,
  metaApp: ['integrations', 'metaApp'] as const,
  leadForms: ['integrations', 'leadForms'] as const,
  permissionChecks: ['integrations', 'permissionChecks'] as const,
  smsStatus: ['integrations', 'sms', 'status'] as const,
  smsStats: ['integrations', 'sms', 'stats'] as const,
  aiStatus: ['integrations', 'ai'] as const,
  sttStatus: ['integrations', 'stt'] as const,
  devices: ['integrations', 'devices'] as const,
  apk: ['integrations', 'apk'] as const,
  staff: ['integrations', 'staff'] as const,
  rule: (key: string) => ['integrations', 'rule', key] as const,
  /** Xodimlar boti bog'lanishlari (9.14.1): `telegram.staff_*` hodisalari bekor qiladi. */
  telegramLinks: ['integrations', 'telegramLinks'] as const,
  coachMonthly: (month: string) => ['integrations', 'coach', month] as const,
  callEvaluation: (callId: string) => ['integrations', 'callEvaluation', callId] as const,
  clientPhones: (clientId: string) => ['integrations', 'clientPhones', clientId] as const,
};

/**
 * `GET /settings` — `['settings', …]` prefiksi ostida: `settings.updated` hodisasi va boshqa
 * sahifalarda saqlash (`settingsKeys.all`) shu keshni ham yangilaydi.
 */
export const integrationSettingsKey = ['settings', 'integrations'] as const;
