import type { Segment } from '@azauto/shared';

// F.5.2: `GET /settings` (hamma kalitlar + metama'lumot). `settingsKeys.all` (`['settings']`)
// prefiksi ostida — saqlashdan keyin `settingsKeys.all` ni bekor qilish shu keshni ham,
// `settings.public` ni ham yangilaydi. Backend javobi joriy segment bo'yicha (segmentli kalitlar),
// shuning uchun segment key ichida (F.9.5).
export const settingsPageKeys = {
  all: ['settings', 'list'] as const,
  list: (segment: Segment) => ['settings', 'list', segment] as const,
};

// 7-modul (tz/09): tizim holati (7.7), zaxira (7.8), import/eksport (7.9), chop etish (7.10).
// Hammasi GLOBAL (segmentdan mustaqil, faqat admin).
export const systemKeys = {
  all: ['system'] as const,
  status: ['system', 'status'] as const,
  summary: ['system', 'status', 'summary'] as const,
  cleanup: ['system', 'cleanup'] as const,
};
export const backupKeys = {
  all: ['backups'] as const,
  status: ['backups', 'status'] as const,
  list: ['backups', 'list'] as const,
};
export const dataKeys = {
  all: ['data'] as const,
  entities: ['data', 'entities'] as const,
  jobs: ['data', 'jobs'] as const,
};
export const printKeys = {
  job: (id: string) => ['print', 'job', id] as const,
};
