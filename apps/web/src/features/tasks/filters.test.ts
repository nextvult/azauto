import { describe, expect, it } from 'vitest';
import { parseState, serializeState, toFilters } from './filters';

const UUID = '0193a2b4-5c6d-7e8f-9a0b-1c2d3e4f5a6b';

describe('F.8.5 filters: URL holati', () => {
  it("T13: URL'dan o'qiladi, noto'g'ri qiymatlar tashlanadi", () => {
    expect(parseState(new URLSearchParams(`view=done&only=AUTO&owner=${UUID}&q=ali`))).toEqual({
      view: 'done',
      only: 'AUTO',
      owner: UUID,
      q: 'ali',
    });
    expect(parseState(new URLSearchParams('view=x&only=BOSHQA&owner=123'))).toEqual({
      view: 'board',
      q: '',
    });
  });

  it("T14: yoziladi va qayta o'qiladi; standart qiymatlar yozilmaydi", () => {
    const s = { view: 'board', only: 'RECONTACT', owner: UUID, q: 'x' } as const;
    expect(parseState(serializeState(s))).toEqual(s);
    expect(serializeState({ view: 'board', q: '' }).toString()).toBe('');
  });

  it("T15: backend filtri: owner faqat tasks.readAll da, q faqat tayyor bo'lsa, `only` faqat doskada", () => {
    const s = { view: 'board', only: 'AUTO', owner: UUID, q: 'ali' } as const;
    expect(toFilters(s, { term: 'ali', canPickOwner: true })).toEqual({
      ownerId: UUID,
      q: 'ali',
      only: 'AUTO',
    });
    expect(toFilters(s, { term: undefined, canPickOwner: false })).toEqual({ only: 'AUTO' });
    expect(toFilters({ ...s, view: 'done' }, { term: undefined, canPickOwner: false })).toEqual({});
  });
});
