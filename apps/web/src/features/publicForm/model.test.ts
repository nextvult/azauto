import { describe, expect, it } from 'vitest';
import {
  buildBody,
  cleanValue,
  detectFormLocale,
  fieldErrorsFromDetails,
  initialValues,
  isPhoneLike,
  isValidSlug,
  parsePublicForm,
  validate,
  type PublicFormField,
} from './model';

const NAME: PublicFormField = { key: 'name', label: 'Ism', type: 'TEXT', required: true };
const PHONE: PublicFormField = { key: 'phone', label: 'Tel', type: 'PHONE', required: false };

describe('publicForm model', () => {
  it('til: brauzer tillari tartibida uz/ru, boshqasi — uz', () => {
    expect(detectFormLocale(['ru-RU', 'en'])).toBe('ru');
    expect(detectFormLocale(['en-US', 'uz-Latn'])).toBe('uz');
    expect(detectFormLocale(['en-US'])).toBe('uz');
    expect(detectFormLocale([])).toBe('uz');
  });

  it('slug: backend slugParams bilan bir xil', () => {
    expect(isValidSlug('abcde12345')).toBe(true);
    expect(isValidSlug('ABCDE12345')).toBe(false);
    expect(isValidSlug('abc')).toBe(false);
    expect(isValidSlug(undefined)).toBe(false);
  });

  it('telefon: 9–15 raqam; faqat +998 — bo‘sh', () => {
    expect(isPhoneLike('90 123 45 67')).toBe(true);
    expect(isPhoneLike('12345678')).toBe(false);
    expect(isPhoneLike('1'.repeat(16))).toBe(false);
    expect(cleanValue(PHONE, ' +998 ')).toBe('');
    expect(cleanValue(PHONE, '+998 90')).toBe('+998 90');
    expect(initialValues([NAME, PHONE])).toEqual({ name: '', phone: '+998 ' });
  });

  it('validate + buildBody', () => {
    expect(validate([NAME, PHONE], { name: ' ', phone: '+998 1' })).toEqual({
      name: 'REQUIRED',
      phone: 'PHONE_INVALID',
    });
    expect(validate([NAME, PHONE], { name: 'A', phone: '+998 ' })).toEqual({});
    expect(buildBody([NAME, PHONE], { name: ' A ', phone: '+998 ' }, '')).toEqual({
      name: 'A',
      phone: '',
      website: '',
    });
  });

  it('server details → maydon kodlari', () => {
    expect(fieldErrorsFromDetails({ fields: { a: ['REQUIRED'], b: ['X'], c: 'y' } })).toEqual({
      a: 'REQUIRED',
      b: 'INVALID',
      c: 'INVALID',
    });
    expect(fieldErrorsFromDetails(undefined)).toEqual({});
    expect(fieldErrorsFromDetails({})).toEqual({});
  });

  it('javob shakli tekshiruvi', () => {
    expect(parsePublicForm(null)).toBeNull();
    expect(parsePublicForm({ title: 'T', buttonText: 'B', fields: [{ key: 1 }] })).toBeNull();
    expect(
      parsePublicForm({ title: 'T', buttonText: 'B', fields: [], logoUrl: '', companyName: null }),
    ).toEqual({
      title: 'T',
      description: '',
      buttonText: 'B',
      fields: [],
      logoUrl: null,
      companyName: null,
    });
    // Xavfli sxemali logotip `<img src>` ga berilmaydi.
    expect(
      parsePublicForm({ title: 'T', buttonText: 'B', fields: [], logoUrl: 'javascript:alert(1)' })
        ?.logoUrl,
    ).toBeNull();
  });
});
