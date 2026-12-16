import { describe, expect, it } from 'vitest';
import {
  canAccessCrm,
  ERROR_CODES,
  loginField,
  normalizeLogin,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  ROLES,
  SETTINGS_REGISTRY,
  userCreateBody,
} from './index.js';

describe('ruxsatlar (0.3)', () => {
  it("0.3.1 jadvali: admin hammasi (attendance.self'dan tashqari), operator va optom menejer bir xil", () => {
    expect(ROLE_PERMISSIONS.ADMIN.size).toBe(PERMISSIONS.length - 1);
    expect(ROLE_PERMISSIONS.ADMIN.has('attendance.self')).toBe(false);
    expect([...ROLE_PERMISSIONS.OPERATOR].sort()).toEqual(
      [
        // S.5.2 (2-modul): AI tugmalari va ovoz→matn hamma CRM rollarida.
        'ai.use',
        'stt.transcribe',
        'attendance.self',
        'clients.merge',
        'clients.moveToWholesale',
        'orders.create',
        // 4-modul (4.20)
        'products.read',
        'invoices.create',
        'receipts.manage',
        'priceLists.create',
        'postal.calculate',
        'settings.readPublic',
        'users.readBasic',
        // --- 5-modul --- (5.20)
        'payroll.readOwn',
        'schedule.read',
        // 7-modul (7.14)
        'dashboard.read',
        'search.global',
        // 8-modul (8.13)
        'deliveries.read',
        'deliveries.create',
        'deliveries.cancel',
        'services.read',
        'catalog.read',
        'catalog.write',
        'catalog.ai',
        'shop.orders',
      ].sort(),
    );
    // S.5.2 (1-modul): segment almashtirish yo'nalishi rolga qarab farq qiladi; 4.20: optom
    // menejer pochta hisobini ko'rmaydi, lekin hamma optom buyurtmani va nasiyaga to'lovni boshqaradi.
    expect([...ROLE_PERMISSIONS.WHOLESALE_MANAGER].sort()).toEqual(
      [...ROLE_PERMISSIONS.OPERATOR]
        .filter((p) => p !== 'clients.moveToWholesale' && p !== 'postal.calculate')
        .concat('clients.moveToRetail', 'orders.readAll', 'orders.wholesalePayments')
        .sort(),
    );
  });

  it("MASTER va COURIER — bo'sh to'plam, CRM'ga kirmaydi", () => {
    expect(ROLE_PERMISSIONS.MASTER.size).toBe(0);
    expect(ROLE_PERMISSIONS.COURIER.size).toBe(0);
    expect(ROLES.filter(canAccessCrm)).toEqual(['ADMIN', 'OPERATOR', 'WHOLESALE_MANAGER']);
  });
});

describe('login qoidasi (0.5.2)', () => {
  it("trim → kichik harf → bo'shliqlar bittaga; regex", () => {
    expect(normalizeLogin(' Ali  Valiyev ')).toBe('ali valiyev');
    expect(loginField.parse('  ALI\t\tVALI ')).toBe('ali vali');
    expect(loginField.safeParse('ab').success).toBe(false);
    expect(loginField.safeParse('a'.repeat(33)).success).toBe(false);
    expect(loginField.safeParse('ali@vali').success).toBe(false);
    expect(loginField.safeParse('a.b_c-d 1').success).toBe(true);
  });

  it('xodim yaratish sxemasi: parol 8–128, telefon E.164', () => {
    const base = { login: 'user', password: 'password', name: ' Ali ', role: 'OPERATOR' };
    expect(userCreateBody.parse(base).name).toBe('Ali');
    expect(userCreateBody.safeParse({ ...base, password: 'x'.repeat(7) }).success).toBe(false);
    expect(userCreateBody.safeParse({ ...base, password: 'x'.repeat(129) }).success).toBe(false);
    expect(userCreateBody.safeParse({ ...base, phone: '+998901234567' }).success).toBe(true);
    expect(userCreateBody.safeParse({ ...base, phone: '998901234567' }).success).toBe(false);
  });
});

describe('sozlamalar registri (0.7.3)', () => {
  it("standart qiymatlar o'z sxemasiga mos", () => {
    for (const [key, def] of Object.entries(SETTINGS_REGISTRY)) {
      expect(def.schema.safeParse(def.default).success, key).toBe(true);
    }
  });

  it('0-modul kalitlari va standartlari', () => {
    expect(SETTINGS_REGISTRY['company.timezone'].default).toBe('Asia/Tashkent');
    expect(SETTINGS_REGISTRY['security.loginRateLimit'].default).toEqual({
      maxAttempts: 8,
      windowMinutes: 15,
    });
    expect(SETTINGS_REGISTRY['security.sessionDays'].default).toBe(14);
    expect(SETTINGS_REGISTRY['security.loginRateLimit'].public).toBe(false);
  });
});

describe('xato kodlari (0.11)', () => {
  it("0.11 ro'yxatidagi hamma kod bor", () => {
    const required = [
      'AUTH_INVALID_CREDENTIALS',
      'AUTH_TOO_MANY_ATTEMPTS',
      'AUTH_TOKEN_INVALID',
      'AUTH_TOKEN_EXPIRED',
      'AUTH_SESSION_REVOKED',
      'AUTH_SESSION_REPLACED',
      'AUTH_PASSWORDS_MISMATCH',
      'AUTH_CURRENT_PASSWORD_WRONG',
      'USER_LOGIN_TAKEN',
      'USER_EXTENSION_TAKEN',
      'USER_SELF_PROTECTION',
      'USER_LAST_ADMIN',
      'USER_ROLE_NOT_ALLOWED',
      'SETTING_UNKNOWN',
      'VALIDATION_ERROR',
      'FORBIDDEN',
      'NOT_FOUND',
      'CONFLICT',
      'RATE_LIMITED',
      'INTERNAL',
    ];
    for (const code of required) expect(ERROR_CODES).toHaveProperty(code);
  });
});
