import type { Role } from './roles.js';

/**
 * Ruxsat kalitlari (0.3.1). Har yangi modul o'z kalitlarini shu ro'yxatga qo'shadi.
 * Kodda rol nomi bilan solishtirish yo'q — faqat kalit tekshiriladi.
 */
export const PERMISSIONS = [
  'auth.multiDevice',
  'users.read',
  'users.readBasic',
  'users.manage',
  'sessions.manage',
  'settings.read',
  'settings.readPublic',
  'settings.manage',
  'audit.read',
  'segment.switch',
  'clients.readAll',
  'clients.assign',
  'clients.export',
  'clients.trash',
  'clients.merge',
  'clients.history',
  'clients.import',
  'clients.block',
  'clients.moveToWholesale',
  'clients.moveToRetail',
  'deals.reopenSpam',
  'messages.adminNotes',
  'messages.writeOthersNoReason',
  'templates.manage',
  // 2-modul (2.19, S.5.2)
  'interventions.read',
  'channels.simulate',
  // 9-modul kalitlari, lekin 2-modul yo'llarida tekshiriladi (S.5.2): hamma CRM rollarida.
  'ai.use',
  'stt.transcribe',
  // 3-modul (3.24, S.5.2)
  'tasks.bulk',
  'tasks.readAll',
  'notifications.allClients',
  'orders.create',
  'orders.deliver',
  'products.costPrice',
  'payroll.readAll',
  'payroll.manage',
  'attendance.self',
  'attendance.manage',
  'analytics.read',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ADMIN: Permission[] = PERMISSIONS.filter((p) => p !== 'attendance.self');

const STAFF: Permission[] = [
  'users.readBasic',
  'settings.readPublic',
  'clients.merge',
  'orders.create',
  'attendance.self',
  'ai.use',
  'stt.transcribe',
];

export const ROLE_PERMISSIONS: Readonly<Record<Role, ReadonlySet<Permission>>> = {
  ADMIN: new Set(ADMIN),
  // S.5.2: segment almashtirish yo'nalishi rolga qarab (1.14.5).
  OPERATOR: new Set([...STAFF, 'clients.moveToWholesale']),
  WHOLESALE_MANAGER: new Set([...STAFF, 'clients.moveToRetail']),
  // Usta va kuryer CRM'ga kirmaydi (faqat bot, keyin) — bo'sh to'plam (0.3.2).
  MASTER: new Set(),
  COURIER: new Set(),
};

export function permissionsOf(role: Role): ReadonlySet<Permission> {
  return ROLE_PERMISSIONS[role];
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

/** CRM'ga kirish huquqi: ruxsatlar to'plami bo'sh bo'lmagan rol. */
export function canAccessCrm(role: Role): boolean {
  return ROLE_PERMISSIONS[role].size > 0;
}
