import { describe, expect, it } from 'vitest';
import { safeFileUrl, safeImageUrl, safeLinkUrl } from './safeUrl';

describe('safeImageUrl', () => {
  it.each([
    'https://cdn.example.uz/a.png',
    'http://localhost:3000/files/x.jpg',
    'blob:http://localhost:5173/3f1c',
    'data:image/png;base64,iVBORw0KGgo=',
    '/favicon.svg',
  ])('ruxsat: %s', (url) => {
    expect(safeImageUrl(url)).toBe(url);
  });

  it.each([
    "javascript:window.__xss='avatar'",
    'JavaScript:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'vbscript:msgbox(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    '//evil.example/a.png',
    '/\\evil.example/a.png',
    'not a url',
    '',
  ])('rad: %s', (url) => {
    expect(safeImageUrl(url)).toBeNull();
  });

  it("satr bo'lmasa — null", () => {
    expect(safeImageUrl(null)).toBeNull();
    expect(safeImageUrl(undefined)).toBeNull();
    expect(safeImageUrl(42)).toBeNull();
  });
});

describe('safeFileUrl / safeLinkUrl', () => {
  it('safeFileUrl: http(s), blob, nisbiy yo`l; data: va javascript: yo`q', () => {
    expect(safeFileUrl('https://cdn.test/a.pdf')).toBe('https://cdn.test/a.pdf');
    expect(safeFileUrl('blob:http://x/1')).toBe('blob:http://x/1');
    expect(safeFileUrl('/f/a.pdf')).toBe('/f/a.pdf');
    expect(safeFileUrl('data:image/png;base64,AAA')).toBeNull();
    expect(safeFileUrl('javascript:alert(1)')).toBeNull();
  });
  it('safeLinkUrl: http(s), mailto, tel, nisbiy; xavfli sxemalar yo`q', () => {
    expect(safeLinkUrl('https://a.uz/x')).toBe('https://a.uz/x');
    expect(safeLinkUrl('mailto:a@b.uz')).toBe('mailto:a@b.uz');
    expect(safeLinkUrl('tel:+998901234567')).toBe('tel:+998901234567');
    expect(safeLinkUrl('/clients/1')).toBe('/clients/1');
    expect(safeLinkUrl('//evil.test')).toBeNull();
    expect(safeLinkUrl('java\tscript:alert(1)')).toBeNull();
    expect(safeLinkUrl('javascript:alert(1)')).toBeNull();
    expect(safeLinkUrl('data:text/html,x')).toBeNull();
    expect(safeLinkUrl('blob:http://x/1')).toBeNull();
    expect(safeLinkUrl(5)).toBeNull();
  });
});
