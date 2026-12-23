import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errors';
import { setQueryClient } from '@/api/queryClient';
import { attachRegistry, detachRegistry, flushCoalesced } from '@/realtime/registry';
import { createTestQueryClient } from '@/test';
import {
  createSettingsResolver,
  errorAt,
  issueMessage,
  mapServerFieldErrors,
  objectCodec,
  objectListCodec,
  scalarCodec,
  segmentSetCodec,
  serverFieldMessage,
  stringListCodec,
} from './form';
import { settingsPageKeys } from './keys';
import { registerSettingsRealtimeHandlers } from './realtime';

const resolverOpts = { shouldUseNativeValidation: false, fields: {} } as never;

describe('form.ts — kodeklar', () => {
  it("satrlar ro'yxati `{ value }` ko'rinishida va qaytaga", () => {
    const c = stringListCodec('clients.regions');
    expect(c.toForm(['A', 'B'])).toEqual([{ value: 'A' }, { value: 'B' }]);
    expect(c.toValue([{ value: 'A' }])).toEqual(['A']);
    expect(c.toForm(null)).toEqual([]);
    expect(c.fieldPath([2])).toBe('clients.regions.2.value');
    expect(c.fieldPath([])).toBe('clients.regions.root');
  });

  it("segmentlar checkbox obyekti; obyekt va ro'yxat yo'llari", () => {
    const s = segmentSetCodec('company.segments');
    expect(s.toForm(['WHOLESALE'])).toEqual({ RETAIL: false, WHOLESALE: true });
    expect(s.toValue({ RETAIL: true, WHOLESALE: false })).toEqual(['RETAIL']);
    expect(s.fieldPath([0])).toBe('company.segments.root');
    const o = objectCodec('company.workHours');
    expect(o.fieldPath(['end'])).toBe('company.workHours.end');
    expect(o.fieldPath([])).toBe('company.workHours.root');
    expect(o.toForm(null)).toEqual({});
    const l = objectListCodec('deals.lostReasons', { blankToNull: ['nameRu'] });
    expect(l.toForm([{ code: 'A', nameRu: null }])).toEqual([{ code: 'A', nameRu: '' }]);
    expect(l.toValue([{ code: 'A', nameRu: '  ' }])).toEqual([{ code: 'A', nameRu: null }]);
    expect(l.fieldPath([1, 'code'])).toBe('deals.lostReasons.1.code');
    expect(l.fieldPath([1])).toBe('deals.lostReasons.root');
  });

  it("resolver: registr sxemasi bilan; xato bo'lsa qiymat yo'q", async () => {
    const resolve = createSettingsResolver([scalarCodec('security.sessionDays')]);
    const ok = await resolve({ security: { sessionDays: 7 } }, undefined, resolverOpts);
    expect(ok).toEqual({ values: { 'security.sessionDays': 7 }, errors: {} });
    const bad = await resolve({ security: { sessionDays: 0 } }, undefined, resolverOpts);
    expect(bad.values).toEqual({});
    expect(errorAt(bad.errors, 'security.sessionDays')).toBe('Kamida 1');
  });

  it('issueMessage: kod, uzunlik, format, tur', () => {
    expect(issueMessage({ code: 'custom', message: 'DUPLICATE' }, 'x')).toBe('Takrorlanmasin');
    expect(issueMessage({ code: 'custom', message: 'nimadir' }, 'x')).toBe("Qiymat noto'g'ri");
    expect(
      issueMessage({ code: 'too_small', message: '', origin: 'string', minimum: 3 }, 'x'),
    ).toBe('Kamida 3 belgi');
    expect(issueMessage({ code: 'too_big', message: '', origin: 'string', maximum: 9 }, 'x')).toBe(
      "Ko'pi bilan 9 belgi",
    );
    expect(issueMessage({ code: 'too_big', message: '', origin: 'array', maximum: 50 }, 'x')).toBe(
      "Ko'pi bilan 50 ta",
    );
    expect(issueMessage({ code: 'invalid_format', message: '', format: 'url' }, 'x')).toBe(
      "Havola noto'g'ri (https://… ko'rinishida bo'lsin)",
    );
    expect(issueMessage({ code: 'invalid_format', message: '' }, 'a.start')).toBe(
      "Vaqt SS:DD ko'rinishida bo'lsin",
    );
    expect(issueMessage({ code: 'invalid_format', message: '' }, 'a.other')).toBe(
      "Format noto'g'ri",
    );
    expect(issueMessage({ code: 'invalid_type', message: '', expected: 'string' }, 'x')).toBe(
      'Majburiy maydon',
    );
    expect(issueMessage({ code: 'invalid_type', message: '', expected: 'int' }, 'x')).toBe(
      'Butun son kiriting',
    );
    expect(issueMessage({ code: 'invalid_type', message: '', expected: 'number' }, 'x')).toBe(
      'Son kiriting',
    );
    expect(issueMessage({ code: 'invalid_value', message: '' }, 'x')).toBe("Ro'yxatdan tanlang");
    expect(issueMessage({ code: 'unrecognized_keys', message: '' }, 'x')).toBe("Qiymat noto'g'ri");
  });

  it('server xabari: settings kodi, errors kodi yoki umumiy', () => {
    expect(serverFieldMessage('START_BEFORE_END')).toBe(
      "Tugash vaqti boshlanishidan keyin bo'lsin",
    );
    expect(serverFieldMessage('USER_LOGIN_TAKEN')).toBe('Bu login band.');
    expect(serverFieldMessage(42)).toBe("Qiymat noto'g'ri");
  });

  it("mapServerFieldErrors: faqat `items.{i}.value…` yo'llari, boshqa xatolar emas", () => {
    const codecs = [scalarCodec('company.name'), objectCodec('company.workHours')];
    const sink = vi.fn();
    const e = new ApiError({
      status: 400,
      code: 'VALIDATION_ERROR',
      details: {
        fields: {
          'items.1.value.end': ['START_BEFORE_END'],
          'items.0.scope': ['SCOPE_MUST_BE_GLOBAL'],
          'items.5.value': ['X'],
        },
      },
    });
    expect(mapServerFieldErrors(e, ['company.name', 'company.workHours'], codecs, sink)).toBe(true);
    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith('company.workHours.end', {
      type: 'server',
      message: "Tugash vaqti boshlanishidan keyin bo'lsin",
    });
    expect(
      mapServerFieldErrors(new ApiError({ status: 403, code: 'FORBIDDEN' }), [], codecs, sink),
    ).toBe(false);
    expect(
      mapServerFieldErrors(
        new ApiError({ status: 400, code: 'VALIDATION_ERROR', details: { fields: 'x' } }),
        [],
        codecs,
        sink,
      ),
    ).toBe(false);
  });
});

describe('realtime.ts', () => {
  it('F.6.2: `settings.updated` → `GET /settings` keshi bekor', () => {
    const client = createTestQueryClient();
    setQueryClient(client);
    client.setQueryData(settingsPageKeys.list('RETAIL'), { items: [] });
    const off = registerSettingsRealtimeHandlers();
    // Soxta socket: registr tinglovchini shu yerga bog'laydi.
    const listeners = new Map<string, (p: unknown) => void>();
    attachRegistry({
      on: (event: string, fn: (...a: never[]) => void) =>
        listeners.set(event, fn as (p: unknown) => void),
      off: () => undefined,
    });
    listeners.get('settings.updated')!({ keys: ['company.name'] });
    flushCoalesced();
    expect(client.getQueryState(settingsPageKeys.list('RETAIL'))?.isInvalidated).toBe(true);
    off();
    detachRegistry();
  });
});
