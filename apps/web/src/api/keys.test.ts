import { describe, expect, it } from 'vitest';
import {
  auditKeys,
  authKeys,
  cleanParams,
  customFieldKeys,
  pipelineKeys,
  settingsKeys,
  userKeys,
} from './keys';

describe('T13: query key fabrikalari', () => {
  it("T13: segmentga bog'liq key ichida segment bor, segmentlar alohida key beradi", () => {
    expect(pipelineKeys.stages('RETAIL')).toContain('RETAIL');
    expect(pipelineKeys.stages('WHOLESALE')).toContain('WHOLESALE');
    expect(pipelineKeys.stages('RETAIL')).not.toEqual(pipelineKeys.stages('WHOLESALE'));
    expect(pipelineKeys.all('RETAIL')).toContain('RETAIL');
  });

  it('T13: stages key all(segment) prefiksi bilan boshlanadi (keng bekor qilish uchun, F.5.2.1)', () => {
    const all = pipelineKeys.all('RETAIL');
    expect(pipelineKeys.stages('RETAIL').slice(0, all.length)).toEqual([...all]);
  });

  it('T13: birinchi element modul, ikkinchisi tur', () => {
    expect(authKeys.me).toEqual(['auth', 'me']);
    expect(settingsKeys.public).toEqual(['settings', 'public']);
    expect(userKeys.list({})[0]).toBe('users');
    expect(userKeys.list({})[1]).toBe('list');
    expect(auditKeys.list({})).toEqual(['audit', 'list', {}]);
    expect(customFieldKeys.all).toEqual(['custom-fields']);
  });

  it("T13: parametrlardagi undefined maydonlar key'ga tushmaydi", () => {
    expect(userKeys.list({ q: undefined, limit: 20 })).toEqual(userKeys.list({ limit: 20 }));
    expect(auditKeys.list({ actorId: undefined })).toEqual(auditKeys.list({}));
  });

  it('T13: detail va sessions id bilan', () => {
    expect(userKeys.detail('u1')).toEqual(['users', 'detail', 'u1']);
    expect(userKeys.sessions('u1')).toEqual(['users', 'detail', 'u1', 'sessions']);
  });

  it('T13: cleanParams faqat undefined ni olib tashlaydi (null, 0, false, "" qoladi)', () => {
    const src = { a: undefined, b: null, c: 0, d: false, e: '', f: 'x' };
    const out = cleanParams(src);
    expect(out).toEqual({ b: null, c: 0, d: false, e: '', f: 'x' });
    expect('a' in out).toBe(false);
    expect(src.a).toBeUndefined();
  });
});
