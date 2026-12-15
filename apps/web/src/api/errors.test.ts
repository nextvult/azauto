import { act, renderHook } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { i18n } from '@/i18n';
import {
  ApiError,
  errorMessage,
  isApiError,
  isTransientError,
  mapFieldErrors,
  validationErrorFromZod,
} from './errors';

describe('errorMessage (F.4.7)', () => {
  it("kod bo'yicha errors:<KOD> matni", () => {
    const e = new ApiError({ status: 401, code: 'AUTH_INVALID_CREDENTIALS' });
    expect(errorMessage(e)).toBe(i18n.t('errors:AUTH_INVALID_CREDENTIALS'));
  });

  it('details qiymatlari matnga interpolyatsiya qilinadi', () => {
    const e = new ApiError({
      status: 409,
      code: 'DEAL_ALREADY_TAKEN',
      details: { ownerName: 'Vali' },
    });
    expect(errorMessage(e)).toContain('Vali');
  });

  it("429: daqiqa Retry-After'dan hisoblanadi", () => {
    const e = new ApiError({ status: 429, code: 'AUTH_TOO_MANY_ATTEMPTS', retryAfter: 840 });
    expect(errorMessage(e)).toContain('14');
  });

  it("noma'lum kod → errors:UNKNOWN + requestId", () => {
    const e = new ApiError({ status: 418, code: 'SOMETHING_NEW', requestId: 'req-42' });
    const text = errorMessage(e);
    expect(text).toContain(i18n.t('errors:UNKNOWN'));
    expect(text).toContain('req-42');
  });

  it("500 INTERNAL: faqat umumiy matn + requestId, server message ko'rsatilmaydi", () => {
    const e = new ApiError({
      status: 500,
      code: 'INTERNAL',
      message: 'Prisma P2002 unique constraint …',
      requestId: 'req-500',
    });
    const text = errorMessage(e);
    expect(text).toContain(i18n.t('errors:INTERNAL'));
    expect(text).toContain('req-500');
    expect(text).not.toContain('Prisma');
  });

  it("requestId yo'q bo'lsa faqat matn", () => {
    expect(errorMessage(new ApiError({ status: 500, code: 'INTERNAL' }))).toBe(
      i18n.t('errors:INTERNAL'),
    );
  });

  it("ApiError bo'lmagan xato → UNKNOWN", () => {
    expect(errorMessage(new Error('x'))).toBe(i18n.t('errors:UNKNOWN'));
    expect(errorMessage('x')).toBe(i18n.t('errors:UNKNOWN'));
  });

  it('NETWORK va TIMEOUT matnlari', () => {
    expect(errorMessage(new ApiError({ status: 0, code: 'NETWORK' }))).toBe(
      i18n.t('errors:NETWORK'),
    );
    expect(errorMessage(new ApiError({ status: 0, code: 'TIMEOUT' }))).toBe(
      i18n.t('errors:TIMEOUT'),
    );
  });
});

describe('ApiError yordamchilari', () => {
  it('isApiError va isTransientError', () => {
    expect(isApiError(new ApiError({ status: 0, code: 'NETWORK' }))).toBe(true);
    expect(isApiError(new Error('x'))).toBe(false);
    expect(isTransientError(new ApiError({ status: 0, code: 'NETWORK' }))).toBe(true);
    expect(isTransientError(new ApiError({ status: 0, code: 'TIMEOUT' }))).toBe(true);
    expect(isTransientError(new ApiError({ status: 503, code: 'INTERNAL' }))).toBe(true);
    expect(isTransientError(new ApiError({ status: 400, code: 'VALIDATION_ERROR' }))).toBe(false);
    expect(isTransientError(new Error('x'))).toBe(false);
  });

  it("validationErrorFromZod: maydon yo'li nuqtali, ildiz `_`", () => {
    const r = z
      .object({ a: z.string(), items: z.array(z.object({ v: z.number() })) })
      .safeParse({ a: 1, items: [{ v: 'x' }] });
    const e = validationErrorFromZod(r.error!);
    expect(e).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
    expect(Object.keys((e.details as { fields: object }).fields)).toEqual(['a', 'items.0.v']);
    const root = validationErrorFromZod(z.string().safeParse(1).error!);
    expect(Object.keys((root.details as { fields: object }).fields)).toEqual(['_']);
  });
});

describe('T25: mapFieldErrors (F.4.6)', () => {
  type Form = { login: string; items: { value: string }[] };

  it('T25: VALIDATION_ERROR.details.fields forma maydonlariga joylanadi', () => {
    const { result } = renderHook(() => {
      const form = useForm<Form>();
      void form.formState.errors; // formState proxy obunasi
      return form;
    });
    const e = new ApiError({
      status: 400,
      code: 'VALIDATION_ERROR',
      details: { fields: { login: ['LOGIN_FORMAT'], 'items.0.value': ['Too small'], _: ['x'] } },
    });
    let handled = false;
    act(() => {
      handled = mapFieldErrors(e, result.current.setError);
    });
    expect(handled).toBe(true);
    const errors = result.current.formState.errors;
    expect(errors.login?.type).toBe('server');
    expect(errors.login?.message).toBe(
      i18n.exists('errors:LOGIN_FORMAT')
        ? i18n.t('errors:LOGIN_FORMAT')
        : i18n.t('errors:VALIDATION_ERROR'),
    );
    expect(errors.items?.[0]?.value?.message).toBe(i18n.t('errors:VALIDATION_ERROR'));
    expect(errors.root?.server?.message).toBe(i18n.t('errors:VALIDATION_ERROR'));
  });

  it("maydon xabari kod bo'lsa va tarjimasi bor bo'lsa — o'sha matn", () => {
    const setError = vi.fn();
    mapFieldErrors(
      new ApiError({
        status: 400,
        code: 'VALIDATION_ERROR',
        details: { fields: { phone: ['CLIENT_PHONE_INVALID'] } },
      }),
      setError,
    );
    expect(setError).toHaveBeenCalledWith('phone', {
      type: 'server',
      message: i18n.t('errors:CLIENT_PHONE_INVALID'),
    });
  });

  it("VALIDATION_ERROR bo'lmasa yoki fields yo'q bo'lsa false, setError chaqirilmaydi", () => {
    const setError = vi.fn();
    expect(mapFieldErrors(new ApiError({ status: 409, code: 'CONFLICT' }), setError)).toBe(false);
    expect(mapFieldErrors(new ApiError({ status: 400, code: 'VALIDATION_ERROR' }), setError)).toBe(
      false,
    );
    expect(
      mapFieldErrors(
        new ApiError({ status: 400, code: 'VALIDATION_ERROR', details: { fields: [] } }),
        setError,
      ),
    ).toBe(false);
    expect(mapFieldErrors(new Error('x'), setError)).toBe(false);
    expect(
      mapFieldErrors(
        new ApiError({ status: 400, code: 'VALIDATION_ERROR', details: { fields: {} } }),
        setError,
      ),
    ).toBe(false);
    expect(setError).not.toHaveBeenCalled();
  });
});
