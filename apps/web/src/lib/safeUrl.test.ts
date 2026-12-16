import { describe, expect, it } from 'vitest';
import { safeImageUrl } from './safeUrl';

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
