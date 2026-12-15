import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { conversationKeys } from '../keys';
import { makeConversation, makeMessage } from '../testing/factories';
import type { Conversation, InboxFilters } from '../types';
import {
  applyConversationRemoved,
  applyConversationUpdate,
  applyMessageCreated,
  compareConversations,
  findRow,
  flattenConversations,
  matchesFilters,
  mergeRow,
  removeRow,
  upsertRow,
  withLastMessage,
  type ConversationPages,
  type Viewer,
} from './cache';

const ME = 'user-me';
const operator: Viewer = { userId: ME, canReadAll: false };
const admin: Viewer = { userId: ME, canReadAll: true };

function pages(...lists: Array<Conversation[]>): ConversationPages {
  return {
    pageParams: lists.map((_, i) => (i === 0 ? undefined : `c${i}`)),
    pages: lists.map((items, i) => ({
      items,
      nextCursor: i < lists.length - 1 ? `c${i + 1}` : null,
    })),
  };
}

const ids = (d: ConversationPages) => d.pages.flatMap((p) => p.items.map((r) => r.clientId));

describe('compareConversations', () => {
  it("javob kutayotganlar tepada, keyin eng yangisi, so'ng clientId", () => {
    const waiting = makeConversation({ needsReply: true });
    const fresh = makeConversation();
    const old = makeConversation({
      lastMessage: { ...fresh.lastMessage, at: '2020-01-01T00:00:00.000Z' },
    });
    const sorted = [old, fresh, waiting].sort(compareConversations);
    expect(sorted.map((r) => r.clientId)).toEqual([waiting.clientId, fresh.clientId, old.clientId]);
  });
});

describe('matchesFilters', () => {
  it('ALL: operator faqat o`zi yoki mas`ulsizni ko`radi, admin hammasini', () => {
    const other = makeConversation({ ownerId: 'someone' });
    expect(matchesFilters(other, {}, operator)).toBe(false);
    expect(matchesFilters(other, {}, admin)).toBe(true);
    expect(matchesFilters(makeConversation({ ownerId: ME }), {}, operator)).toBe(true);
    expect(matchesFilters(makeConversation({ ownerId: null }), {}, operator)).toBe(true);
  });

  it.each<[InboxFilters, Partial<Conversation>, boolean]>([
    [{ filter: 'MINE' }, { ownerId: ME }, true],
    [{ filter: 'MINE' }, { ownerId: null }, false],
    [{ filter: 'NEEDS_REPLY' }, { needsReply: true }, true],
    [{ filter: 'NEEDS_REPLY' }, { needsReply: false }, false],
    [{ filter: 'UNSORTED' }, { activeDealStatus: 'UNSORTED', ownerId: null }, true],
    [{ filter: 'UNSORTED' }, { activeDealStatus: 'UNSORTED', ownerId: ME }, false],
    [{ filter: 'STARRED' }, { starred: true }, true],
    [{ filter: 'STARRED' }, { starred: false }, false],
    [{ channel: 'INSTAGRAM' }, { channels: ['TELEGRAM'] }, false],
    [{ channel: 'TELEGRAM' }, { channels: ['TELEGRAM', 'SMS'] }, true],
  ])('%j · %j → %s', (filters, over, expected) => {
    expect(matchesFilters(makeConversation(over), filters, admin)).toBe(expected);
  });

  it("admin `ownerId` filtri (`none` — mas'ulsiz)", () => {
    const owned = makeConversation({ ownerId: 'x' });
    expect(matchesFilters(owned, { ownerId: 'none' }, admin)).toBe(false);
    expect(matchesFilters(owned, { ownerId: 'x' }, admin)).toBe(true);
    expect(matchesFilters(owned, { ownerId: 'y' }, admin)).toBe(false);
  });

  it("qidiruv va noma'lum ★ — `null` (keshdan aniqlab bo'lmaydi)", () => {
    expect(matchesFilters(makeConversation(), { q: 'ali' }, admin)).toBeNull();
    const { starred: _s, ...noStar } = makeConversation();
    expect(matchesFilters(noStar, { filter: 'STARRED' }, admin)).toBeNull();
  });
});

describe('upsertRow / removeRow', () => {
  it("yangi qator tartib bo'yicha joyiga qo'yiladi (birinchi sahifa tepasiga)", () => {
    const a = makeConversation();
    const b = makeConversation();
    const data = pages([b, a]);
    const fresh = makeConversation({ needsReply: true });
    expect(ids(upsertRow(data, fresh))).toEqual([fresh.clientId, b.clientId, a.clientId]);
  });

  it("mavjud qator eski joyidan olinib tepaga ko'chadi (takror yo'q)", () => {
    const [a, b, c] = [makeConversation(), makeConversation(), makeConversation()] as [
      Conversation,
      Conversation,
      Conversation,
    ];
    const data = pages([c, b], [a]);
    const bumped = { ...a, lastMessage: { ...a.lastMessage, at: '2030-01-01T00:00:00.000Z' } };
    expect(ids(upsertRow(data, bumped))).toEqual([a.clientId, c.clientId, b.clientId]);
  });

  it("yuklanmagan qismga tegishli qator tashlanadi, so'nggi sahifada esa oxiriga qo'shiladi", () => {
    const hi = makeConversation({ needsReply: true });
    const lo = makeConversation();
    const old = makeConversation({
      lastMessage: { ...lo.lastMessage, at: '2000-01-01T00:00:00.000Z' },
    });
    const more: ConversationPages = {
      pageParams: [undefined],
      pages: [{ items: [hi, lo], nextCursor: 'next' }],
    };
    expect(ids(upsertRow(more, old))).toEqual([hi.clientId, lo.clientId]);
    const last = pages([hi, lo]);
    expect(ids(upsertRow(last, old))).toEqual([hi.clientId, lo.clientId, old.clientId]);
  });

  it('removeRow: yo`q qator bo`lsa o`sha obyekt qaytadi', () => {
    const data = pages([makeConversation()]);
    expect(removeRow(data, 'yoq')).toBe(data);
    const row = data.pages[0]!.items[0]!;
    expect(ids(removeRow(data, row.clientId))).toEqual([]);
  });
});

describe('mergeRow', () => {
  it('payloadda yo`q `starred` va `presence` keshdagidan saqlanadi, `previousOwnerId` tashlanadi', () => {
    const existing = makeConversation({
      starred: true,
      presence: {
        viewers: [{ userId: 'u', name: 'Vali', expiresAt: '2030-01-01T00:00:00.000Z' }],
        typers: [],
      },
    });
    const { starred: _s, presence: _p, ...payload } = existing;
    const merged = mergeRow(existing, { ...payload, previousOwnerId: 'old' } as Conversation);
    expect(merged.starred).toBe(true);
    expect(merged.presence?.viewers).toHaveLength(1);
    expect('previousOwnerId' in merged).toBe(false);
  });
});

describe('applyConversationUpdate (kesh)', () => {
  function setup(filters: InboxFilters, data: ConversationPages) {
    const qc = new QueryClient();
    qc.setQueryData(conversationKeys.list('RETAIL', filters), data);
    return qc;
  }
  const read = (qc: QueryClient, filters: InboxFilters) =>
    qc.getQueryData<ConversationPages>(conversationKeys.list('RETAIL', filters))!;

  it("MINE ro'yxati: mas'ul o'zgarsa qator ketadi; NEEDS_REPLY: belgi tushsa ketadi", () => {
    const row = makeConversation({ ownerId: ME, needsReply: true });
    const qc = new QueryClient();
    qc.setQueryData(conversationKeys.list('RETAIL', { filter: 'MINE' }), pages([row]));
    qc.setQueryData(conversationKeys.list('RETAIL', { filter: 'NEEDS_REPLY' }), pages([row]));
    applyConversationUpdate(
      qc,
      'RETAIL',
      { ...row, ownerId: 'other', needsReply: false },
      operator,
    );
    expect(ids(read(qc, { filter: 'MINE' }))).toEqual([]);
    expect(ids(read(qc, { filter: 'NEEDS_REPLY' }))).toEqual([]);
  });

  it("qidiruv ro'yxati aniqlanmaydi: chaqiruvchiga qaytariladi, kesh o'zgarmaydi", () => {
    const row = makeConversation();
    const data = pages([row]);
    const qc = setup({ q: 'ali' }, data);
    const res = applyConversationUpdate(qc, 'RETAIL', { ...row, unreadCount: 5 }, operator);
    expect(res.unknown).toEqual([conversationKeys.list('RETAIL', { q: 'ali' })]);
    expect(read(qc, { q: 'ali' })).toBe(data);
  });

  it('boshqa segment keshiga tegilmaydi', () => {
    const row = makeConversation();
    const qc = new QueryClient();
    qc.setQueryData(conversationKeys.list('WHOLESALE', {}), pages([row]));
    applyConversationUpdate(qc, 'RETAIL', { ...row, unreadCount: 9 }, operator);
    const other = qc.getQueryData<ConversationPages>(conversationKeys.list('WHOLESALE', {}))!;
    expect(other.pages[0]!.items[0]!.unreadCount).toBe(0);
  });
});

describe('withLastMessage / applyMessageCreated', () => {
  it('IN xabar: oxirgi xabar va kiruvchi maydonlar yangilanadi', () => {
    const row = makeConversation();
    const msg = makeMessage({
      clientId: row.clientId,
      text: 'Narxi qancha?',
      occurredAt: '2031-01-01T00:00:00.000Z',
    });
    const next = withLastMessage(row, msg)!;
    expect(next.lastMessage).toMatchObject({
      id: msg.id,
      preview: 'Narxi qancha?',
      direction: 'IN',
      at: msg.occurredAt,
    });
    expect(next.lastInboundPreview).toBe('Narxi qancha?');
  });

  it("INTERNAL (ichki izoh) va eski xabar oxirgi xabarni o'zgartirmaydi", () => {
    const row = makeConversation();
    expect(withLastMessage(row, makeMessage({ direction: 'INTERNAL', type: 'NOTE' }))).toBeNull();
    expect(
      withLastMessage(row, makeMessage({ occurredAt: '1999-01-01T00:00:00.000Z' })),
    ).toBeNull();
  });

  it("keshdagi qator tepaga ko'chadi; keshda yo'q qator qo'shilmaydi", () => {
    const [a, b] = [makeConversation(), makeConversation()] as [Conversation, Conversation];
    const qc = new QueryClient();
    qc.setQueryData(conversationKeys.list('RETAIL', {}), pages([b, a]));
    applyMessageCreated(
      qc,
      'RETAIL',
      makeMessage({ clientId: a.clientId, occurredAt: '2031-01-01T00:00:00.000Z' }),
      operator,
    );
    applyMessageCreated(
      qc,
      'RETAIL',
      makeMessage({ clientId: 'yoq', occurredAt: '2031-01-01T00:00:00.000Z' }),
      operator,
    );
    expect(ids(qc.getQueryData<ConversationPages>(conversationKeys.list('RETAIL', {}))!)).toEqual([
      a.clientId,
      b.clientId,
    ]);
  });
});

describe('applyConversationRemoved', () => {
  it("qator hamma segment ro'yxatlaridan olib tashlanadi", () => {
    const row = makeConversation();
    const keep = makeConversation();
    const qc = new QueryClient();
    qc.setQueryData(conversationKeys.list('RETAIL', {}), pages([row, keep]));
    qc.setQueryData(conversationKeys.list('WHOLESALE', { filter: 'MINE' }), pages([row]));
    applyConversationRemoved(qc, row.clientId);
    expect(ids(qc.getQueryData<ConversationPages>(conversationKeys.list('RETAIL', {}))!)).toEqual([
      keep.clientId,
    ]);
    expect(
      ids(
        qc.getQueryData<ConversationPages>(conversationKeys.list('WHOLESALE', { filter: 'MINE' }))!,
      ),
    ).toEqual([]);
  });
});

describe('flattenConversations / findRow', () => {
  it('takroriy clientId birinchisi qoladi', () => {
    const a = makeConversation();
    const data = pages([a], [{ ...a, unreadCount: 7 }]);
    expect(flattenConversations(data)).toHaveLength(1);
    expect(flattenConversations(data)[0]!.unreadCount).toBe(0);
    expect(findRow(data, a.clientId)).toBe(a);
    expect(flattenConversations(undefined)).toEqual([]);
  });
});
