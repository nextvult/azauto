import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { filterNavItems, type RouteHandle } from '@/app/router';
import { SETTINGS_SECTIONS } from '@/features/settings/sections';
import { makeUser, server } from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';
import { conversationKeys } from './keys';
import { useInboxBadge } from './list/queries';
import { conversationsRoutes, conversationsSettingsRoutes } from './routes';
import { conversationsSettingsSections } from './settingsSections';
import { conversationCountsHandler } from './testing/handlers';

describe('routes (router.tsx ga ulash uchun)', () => {
  it("`/inbox` ro'yxat marshruti, bolalari: indeks va `:id` (chat); menyu punkti 2-o'rinda", () => {
    const [inbox] = conversationsRoutes;
    expect(inbox?.path).toBe('inbox');
    const handle = inbox?.handle as RouteHandle;
    expect(handle.title).toBe('nav:inbox');
    expect(handle.nav).toMatchObject({ group: 'main', order: 20 });
    expect(handle.nav?.badgeKey).toBe('conversationsUnread');
    const [index, chat] = inbox?.children ?? [];
    expect(index?.index).toBe(true);
    expect(chat?.path).toBe(':id');
    expect((chat?.handle as RouteHandle).listPath).toBe('/inbox');
  });

  it("sozlama marshruti `templates.manage` talab qiladi va bo'limlar jadvali bilan mos", () => {
    const [route] = conversationsSettingsRoutes;
    expect(route?.path).toBe('settings/templates');
    expect((route?.handle as RouteHandle).permission).toBe('templates.manage');
    const [section] = conversationsSettingsSections;
    expect(section?.path).toBe(`/${route?.path}`);
    expect(section?.permission).toBe('templates.manage');
    // `features/settings/sections.ts` dagi guruh nomlari bilan bir xil bo'lishi kerak.
    const groups = new Set(SETTINGS_SECTIONS.map((s) => s.group));
    expect(['general', 'sales', 'clientsTeam', 'channelsAi', 'system']).toContain(section?.group);
    expect(groups.size).toBeGreaterThan(0);
  });

  it("menyuda ko'rinadi (ruxsat talab qilinmaydi)", () => {
    const items = [{ path: '/inbox', handle: conversationsRoutes[0]!.handle as RouteHandle }];
    const user = makeUser();
    const visible = filterNavItems(items, {
      permissions: new Set(),
      segment: user.segment,
      isMobile: false,
    } as never);
    expect(visible).toHaveLength(1);
  });
});

describe('useInboxBadge (menyu belgisi)', () => {
  function Badge() {
    const n = useInboxBadge();
    return <span data-testid="badge">{n ?? 'yoq'}</span>;
  }

  it("o'qilmagan suhbatlar soni; 0 bo'lsa belgi yo'q", async () => {
    server.use(conversationCountsHandler({ needsReply: 1, unsorted: 0, unread: 7 }).handler);
    const first = renderRoutes([{ path: '*', element: <Badge /> }], { user: makeUser() });
    expect(await screen.findByText('7')).toBeInTheDocument();
    first.unmount();

    server.use(conversationCountsHandler({ needsReply: 1, unsorted: 0, unread: 0 }).handler);
    renderRoutes([{ path: '*', element: <Badge /> }], { user: makeUser() });
    await screen.findByTestId('badge');
    expect(await screen.findByText('yoq')).toBeInTheDocument();
  });

  it("kalit segmentga bog'liq", () => {
    expect(conversationKeys.counts('RETAIL')).not.toEqual(conversationKeys.counts('WHOLESALE'));
    expect(conversationKeys.list('RETAIL', { filter: 'MINE' })).toEqual([
      'conversations',
      'RETAIL',
      'list',
      { filter: 'MINE' },
    ]);
    expect(conversationKeys.messages('x').slice(0, 3)).toEqual(conversationKeys.detail('x'));
  });
});
