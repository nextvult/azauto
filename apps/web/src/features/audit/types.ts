/** `GET /audit` yozuvi (apps/api/src/modules/audit/audit.service.ts, `AuditLog` modeli). */
export type AuditEntry = {
  id: string;
  /** Tizim yoki kirmagan foydalanuvchi (masalan `auth.login_failed`) uchun `null`. */
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  /** Faqat o'zgargan maydonlar; maxfiylari `[o'zgardi]` bilan niqoblangan. */
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  requestId: string | null;
  createdAt: string;
};

/**
 * Backend `writeAudit` chaqiradigan HAMMA harakat kodlari (apps/api/src/modules/**). Har biri uchun
 * `audit.json` da `actions.<kod>` tarjimasi bor (testda tekshiriladi). Yangi modul yangi kod qo'shsa,
 * shu yerga va ikkala tilga qo'shiladi; qo'shilmagan kod ham xom holda ko'rsatiladi.
 */
export const KNOWN_ACTIONS = [
  'auth.login',
  'auth.login_failed',
  'auth.logout',
  'auth.password_changed',
  'session.revoked',
  'user.create',
  'user.update',
  'user.password_reset',
  'user.delete',
  'setting.update',
  'setting.reset',
  'pipeline.update',
  'distribution.update',
  'customFields.update',
  'leadSource.create',
  'leadSource.update',
  'leadSource.delete',
  'channelAccount.create',
  'channelAccount.update',
  'channelAccount.delete',
  'task.bulk_create',
] as const;

/** Backend `entityType` qiymatlari (`audit.json` da `entities.<tur>`). */
export const KNOWN_ENTITY_TYPES = [
  'User',
  'Session',
  'Setting',
  'PipelineStage',
  'DistributionConfig',
  'CustomFieldDefinition',
  'LeadSource',
  'ChannelAccount',
  'Task',
] as const;

export function isKnownAction(code: string): boolean {
  return (KNOWN_ACTIONS as readonly string[]).includes(code);
}

export function isKnownEntityType(type: string): boolean {
  return (KNOWN_ENTITY_TYPES as readonly string[]).includes(type);
}
