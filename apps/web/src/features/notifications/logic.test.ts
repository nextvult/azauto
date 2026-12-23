import { describe, expect, it } from 'vitest';
import { i18n } from '@/i18n';
import {
  applyNotificationUpdate,
  applyRead,
  clearUnread,
  decrementUnread,
  prependNotification,
  type NotificationsData,
} from './cache';
import { isPushType, notificationLink, soundForType } from './registry';
import { makeNotification } from './testing/factories';
import { notificationText } from './text';
import type { NotificationItem } from './types';

function data(...pages: NotificationItem[][]): NotificationsData {
  return {
    pages: pages.map((items, i) => ({
      items,
      nextCursor: i < pages.length - 1 ? String(i + 1) : null,
    })),
    pageParams: pages.map((_, i) => (i === 0 ? undefined : String(i))),
  };
}

const ids = (d: NotificationsData | undefined) => d?.pages.flatMap((p) => p.items.map((i) => i.id));

describe('kesh amallari (F.6.2, idempotent)', () => {
  it("prependNotification: boshiga; takror kelsa ikki marta qo'shilmaydi", () => {
    const a = makeNotification();
    const b = makeNotification();
    const d1 = prependNotification(data([a]), b);
    expect(ids(d1)).toEqual([b.id, a.id]);
    expect(ids(prependNotification(d1, b))).toEqual([b.id, a.id]);
    expect(prependNotification(undefined, b)).toBeUndefined();
  });

  it("applyNotificationUpdate: count/lastAt, tepaga, o'qilmagan; topilmasa found=false", () => {
    const a = makeNotification();
    const b = makeNotification({ isRead: true });
    const r = applyNotificationUpdate(data([a], [b]), { id: b.id, count: 4, lastAt: 'x' });
    expect(r.found).toBe(true);
    expect(ids(r.data)).toEqual([b.id, a.id]);
    expect(r.data?.pages[0]?.items[0]).toMatchObject({ count: 4, lastAt: 'x', isRead: false });
    // Takroriy hodisa — o'zgarishsiz.
    const again = applyNotificationUpdate(r.data, { id: b.id, count: 4, lastAt: 'x' });
    expect(again.data).toBe(r.data);
    expect(applyNotificationUpdate(data([a]), { id: "yo'q", count: 1, lastAt: 'y' }).found).toBe(
      false,
    );
  });

  it('applyRead: { ids } va { all: true }', () => {
    const a = makeNotification();
    const b = makeNotification();
    const d = data([a, b]);
    const one = applyRead(d, { ids: [a.id] });
    expect(one?.pages[0]?.items.map((i) => i.isRead)).toEqual([true, false]);
    const all = applyRead(d, { all: true });
    expect(all?.pages[0]?.items.every((i) => i.isRead)).toBe(true);
    // O'zgarish yo'q — o'sha obyekt (keraksiz qayta chizish yo'q).
    expect(applyRead(all, { all: true })).toBe(all);
  });

  it('sanoq: kamayadi, 0 dan pastga tushmaydi; tozalash', () => {
    expect(decrementUnread({ notificationsUnread: 1 }, 3)).toEqual({ notificationsUnread: 0 });
    expect(decrementUnread({ notificationsUnread: 5, tasksOverdue: 2 }, 1)).toEqual({
      notificationsUnread: 4,
      tasksOverdue: 2,
    });
    expect(clearUnread({ notificationsUnread: 9 })).toEqual({ notificationsUnread: 0 });
    expect(decrementUnread(undefined, 1)).toBeUndefined();
  });
});

describe('tur xaritasi (3.16.2, S.4.3)', () => {
  it('ovoz va push', () => {
    expect(soundForType('NEW_MESSAGE')).toBe('message');
    expect(soundForType('MISSED_CALL')).toBe('alert');
    expect(soundForType('FORM_SUBMITTED')).toBe('form');
    expect(soundForType('DEAL_ASSIGNED')).toBeUndefined();
    expect(soundForType('NOMA_LUM')).toBeUndefined();
    expect(isPushType('NEW_MESSAGE')).toBe(true);
    expect(isPushType('NEW_DEAL')).toBe(false);
    expect(isPushType('MONITOR_ALERT')).toBe(true);
  });

  it("havola: chat turlari ?open=chat, mijozsiz — bo'lim, data.url ustun", () => {
    const client = { id: 'c1', name: 'A' };
    const base = { taskId: null, data: {} };
    expect(notificationLink({ ...base, type: 'NEW_MESSAGE', client })).toBe(
      '/clients/c1?open=chat',
    );
    expect(notificationLink({ ...base, type: 'COMPLAINT', client })).toBe('/clients/c1');
    expect(notificationLink({ ...base, type: 'DEAL_ASSIGNED', client: null })).toBe('/clients');
    expect(notificationLink({ ...base, type: 'X', client: null, taskId: 't1' })).toBe('/tasks');
    expect(notificationLink({ ...base, type: 'SHOP_ORDER_CREATED', client: null })).toBe('/orders');
    expect(notificationLink({ ...base, type: 'DATA_JOB_FINISHED', client: null })).toBeNull();
    expect(
      notificationLink({ ...base, type: 'NEW_MESSAGE', client, data: { url: '/inbox/c1' } }),
    ).toBe('/inbox/c1');
    // Tashqi havola e'tiborsiz.
    expect(
      notificationLink({ ...base, type: 'COMPLAINT', client, data: { url: '//evil.example' } }),
    ).toBe('/clients/c1');
    // `/\\evil` — brauzer `//evil` deb o'qiydi (T5: React Router «External navigation» xatosi).
    for (const url of ['/\\evil.example', '/\t/evil.example', 'javascript:alert(1)']) {
      expect(notificationLink({ ...base, type: 'COMPLAINT', client, data: { url } })).toBe(
        '/clients/c1',
      );
    }
  });
});

describe('matn (A.4.10: kod → i18n)', () => {
  const t = i18n.t.bind(i18n);

  it("tur bo'yicha, × n uchun DEAL_ASSIGNED, izoh, noma'lum tur", () => {
    expect(notificationText(t, { type: 'MISSED_CALL', data: {} })).toEqual({
      title: "Javobsiz qo'ng'iroq — qayta telefon qiling",
      body: null,
    });
    expect(notificationText(t, { type: 'DEAL_ASSIGNED', data: { count: 3 } }).title).toBe(
      'Sizga 3 ta mijoz biriktirildi',
    );
    expect(notificationText(t, { type: 'NEW_MESSAGE', data: { isComment: true } }).title).toBe(
      'Yangi izoh',
    );
    expect(notificationText(t, { type: 'BOSHQA', data: {} }).title).toBe('Bildirishnoma');
    const long = 'a'.repeat(300);
    expect(notificationText(t, { type: 'NEW_MESSAGE', data: { text: long } }).body).toHaveLength(
      180,
    );
  });
});
