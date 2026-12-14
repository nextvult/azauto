import { describe, expect, it } from 'vitest';
import {
  haversineMeters,
  normalizePhone,
  normalizeTelegramUsername,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  SETTINGS_REGISTRY,
  toSearchText,
  vehicleInput,
} from './index.js';

describe('telefon normallashtirish (1.4.2)', () => {
  it("raqam bo'lmagan belgilar olinadi; 9 raqamga +998; kalit — oxirgi 9 raqam", () => {
    expect(normalizePhone('90 123-45-67')).toEqual({
      raw: '90 123-45-67',
      e164: '+998901234567',
      key: '901234567',
    });
    expect(normalizePhone('+998 (90) 123 45 67')?.e164).toBe('+998901234567');
    expect(normalizePhone('+7 912 345 67 89')).toMatchObject({
      e164: '+79123456789',
      key: '123456789',
    });
    expect(normalizePhone('12345678')).toBeNull();
    expect(normalizePhone('1'.repeat(16))).toBeNull();
  });
});

describe('qidiruv matni (1.13.2)', () => {
  it('kichik harf, kirill → lotin, apostrof va belgilar olinadi', () => {
    expect(toSearchText('Али')).toBe(toSearchText('ALI'));
    expect(toSearchText('Шерзод Ғуломов')).toBe('sherzod gulomov');
    expect(toSearchText("G'ulom", 'O‘ktam')).toBe('gulom oktam');
    expect(toSearchText('Хасан', null, undefined, 12)).toBe('xasan 12');
    expect(toSearchText('01 A 123 BC')).toBe('01 a 123 bc');
  });
});

describe('boshqa normallashtirishlar', () => {
  it('telegram username: @, t.me/ olinadi; 4–32 belgi', () => {
    expect(normalizeTelegramUsername('@ali_uz')).toBe('ali_uz');
    expect(normalizeTelegramUsername('https://t.me/ali_uz')).toBe('ali_uz');
    expect(normalizeTelegramUsername('abc')).toBeNull();
    expect(normalizeTelegramUsername('ali uz')).toBeNull();
  });

  it("mashina: VIN 17 belgi katta harf, davlat raqami bo'shliqsiz", () => {
    const v = vehicleInput.parse({
      model: 'Cobalt',
      vin: 'xta21099043576182',
      plateNumber: '01 a 123 bc',
    });
    expect(v).toMatchObject({ vin: 'XTA21099043576182', plateNumber: '01A123BC' });
    expect(vehicleInput.safeParse({ model: 'X', year: 1949 }).success).toBe(false);
  });

  it('Haversine: ~40 m', () => {
    const d = haversineMeters({ lat: 41.3111, lng: 69.2797 }, { lat: 41.31146, lng: 69.2797 });
    expect(d).toBeGreaterThan(35);
    expect(d).toBeLessThan(45);
  });
});

describe('1-modul ruxsatlari va sozlamalari (S.5.2, S.6)', () => {
  it("yangi ruxsatlar rollar bo'yicha", () => {
    for (const p of ['clients.block', 'clients.import', 'deals.reopenSpam'] as const) {
      expect(PERMISSIONS).toContain(p);
      expect(ROLE_PERMISSIONS.ADMIN.has(p)).toBe(true);
      expect(ROLE_PERMISSIONS.OPERATOR.has(p)).toBe(false);
    }
    expect(ROLE_PERMISSIONS.OPERATOR.has('clients.moveToWholesale')).toBe(true);
    expect(ROLE_PERMISSIONS.WHOLESALE_MANAGER.has('clients.moveToRetail')).toBe(true);
    expect(ROLE_PERMISSIONS.WHOLESALE_MANAGER.has('clients.moveToWholesale')).toBe(false);
  });

  it('sozlamalar: standartlar va scope', () => {
    expect(SETTINGS_REGISTRY['leads.unsortedEnabled']).toMatchObject({
      scope: 'SEGMENT',
      default: true,
    });
    expect(SETTINGS_REGISTRY['deals.lostReasons'].default).toHaveLength(9);
    expect(SETTINGS_REGISTRY['clients.regions'].default).toHaveLength(14);
    expect(SETTINGS_REGISTRY['clients.sources'].default).toHaveLength(8);
    expect(
      SETTINGS_REGISTRY['deals.lostReasons'].schema.safeParse([{ code: 'MERGED', nameUz: 'x' }])
        .success,
    ).toBe(false);
  });
});
