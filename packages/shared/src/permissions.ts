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
  // 4-modul (4.20, S.5.2)
  'orders.create',
  'orders.deliver',
  'orders.readAll',
  'orders.wholesalePayments',
  'products.read',
  'products.manage',
  'products.costPrice',
  'invoices.create',
  'invoices.readAll',
  'receipts.manage',
  'priceLists.create',
  'priceLists.upload',
  'postal.calculate',
  'payroll.readAll',
  'payroll.manage',
  'attendance.self',
  'attendance.manage',
  'analytics.read',
  // --- 5-modul (5.20, S.5.2) ---
  'payroll.readOwn',
  'schedule.read',
  'schedule.manage',
  // --- 7-modul (7.14, S.5.2) ---
  'analytics.manage',
  'dashboard.read',
  'dashboard.team',
  'search.global',
  'monitor.read',
  'monitor.manage',
  'backup.read',
  'backup.run',
  'backup.download',
  // --- 8-modul --- (8.13, S.5.2)
  'deliveries.read',
  'deliveries.create',
  'deliveries.cancel',
  'deliveries.manage',
  'deliveries.seeFee',
  'couriers.cash',
  'masterWorks.read',
  'masterWorks.manage',
  'services.read',
  'catalog.read',
  'catalog.write',
  'catalog.delete',
  'catalog.import',
  'catalog.ai',
  'shop.orders',
  'shop.manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ADMIN: Permission[] = PERMISSIONS.filter((p) => p !== 'attendance.self');

const STAFF: Permission[] = [
  'users.readBasic',
  'settings.readPublic',
  'clients.merge',
  'orders.create',
  'products.read',
  'invoices.create',
  'receipts.manage',
  'priceLists.create',
  'attendance.self',
  'ai.use',
  'stt.transcribe',
  // --- 5-modul (5.20) ---
  'payroll.readOwn',
  'schedule.read',
  // --- 7-modul ---
  'dashboard.read',
  'search.global',
  // --- 8-modul --- (8.13): kuryer va usta sahifasi, katalog, do'kon buyurtmalari.
  'deliveries.read',
  'deliveries.create',
  'deliveries.cancel',
  'services.read',
  'catalog.read',
  'catalog.write',
  'catalog.ai',
  'shop.orders',
];

export const ROLE_PERMISSIONS: Readonly<Record<Role, ReadonlySet<Permission>>> = {
  ADMIN: new Set(ADMIN),
  // S.5.2: segment almashtirish yo'nalishi rolga qarab (1.14.5). 4.20: pochta hisobi faqat
  // dona rejimida; optom menejer segmentdagi hamma buyurtmani ko'radi va nasiyaga to'lov qo'shadi.
  OPERATOR: new Set([...STAFF, 'clients.moveToWholesale', 'postal.calculate']),
  WHOLESALE_MANAGER: new Set([
    ...STAFF,
    'clients.moveToRetail',
    'orders.readAll',
    'orders.wholesalePayments',
  ]),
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

// --- 8-modul --- Bot ruxsatlari (S.5.3, 8.2.3). CRM yo'llarida ishlatilmaydi: bot actor'ining
// ruxsatlari `ROLE_PERMISSIONS[role] ∪ BOT_PERMISSIONS[role]`, servis ichida tekshiriladi.
// `courier.self`/`master.self` CRM `PERMISSIONS` ro'yxatiga kirmaydi (adminga berilmasin).
export const BOT_ONLY_PERMISSIONS = ['courier.self', 'master.self'] as const;
export type BotOnlyPermission = (typeof BOT_ONLY_PERMISSIONS)[number];
export type BotPermission = Permission | BotOnlyPermission;

export const BOT_PERMISSIONS: Readonly<Record<Role, ReadonlySet<BotPermission>>> = {
  ADMIN: new Set(),
  OPERATOR: new Set(),
  WHOLESALE_MANAGER: new Set(),
  COURIER: new Set<BotPermission>(['courier.self', 'attendance.self']),
  MASTER: new Set<BotPermission>(['master.self', 'attendance.self']),
};

/** Bot actor'ining to'liq ruxsatlari (S.2.1). */
export function botPermissionsOf(role: Role): ReadonlySet<BotPermission> {
  return new Set<BotPermission>([...ROLE_PERMISSIONS[role], ...BOT_PERMISSIONS[role]]);
}
