import type { Permission } from '@azauto/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { Outlet, type RouteObject } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { RouteGuards } from '@/app/guards/RouteGuards';
import type { RouteHandle } from '@/app/router';
import { makeAdmin, makeUser, server, setViewportWidth } from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';
import { settingsChildRoutes, settingsLayoutRoute } from './routes';
import {
  filterSections,
  groupSections,
  searchSections,
  SETTINGS_SECTIONS,
  type SettingsSection,
} from './sections';
import { createSettingsBackend } from './test-utils';

/** Shell'dagidek: `RouteGuards` + `<Outlet/>` ichida sozlamalar marshrutlari. */
const tree: RouteObject[] = [
  {
    path: '/',
    element: (
      <RouteGuards>
        <Outlet />
      </RouteGuards>
    ),
    // Voronka sahifasi boshqa feature'da — bu yerda o'rinbosar (maket: birinchi bo'lim).
    children: [
      settingsLayoutRoute([
        ...settingsChildRoutes,
        {
          path: 'pipeline',
          element: <p>Voronka sahifasi</p>,
          handle: { permission: 'settings.manage' },
        },
      ]),
    ],
  },
];

function renderAt(route: string, permissions?: Permission[]) {
  const backend = createSettingsBackend();
  server.use(...backend.handlers);
  const user = permissions ? makeUser({ permissions }) : makeAdmin();
  return renderRoutes(tree, { route, user });
}

describe("sections.ts — bo'limlar jadvali", () => {
  const all = new Set<Permission>([
    'settings.manage',
    'users.manage',
    'audit.read',
    'interventions.read',
    'templates.manage',
    'monitor.read',
    'backup.read',
    'automation.manage',
    'automation.read',
    'integrations.manage',
    'telephony.devices.manage',
    'coach.readAll',
  ]);

  it("ruxsat bo'yicha filtrlanadi; desktopOnly telefonda yashiriladi", () => {
    expect(filterSections(SETTINGS_SECTIONS, { permissions: all, isMobile: false })).toHaveLength(
      SETTINGS_SECTIONS.length,
    );
    expect(
      filterSections(SETTINGS_SECTIONS, {
        permissions: new Set(['audit.read']),
        isMobile: false,
      }).map((s) => s.path),
    ).toEqual(['/settings/audit']);
    const mobileOnly: SettingsSection = {
      ...SETTINGS_SECTIONS[0]!,
      path: '/settings/x',
      desktopOnly: true,
    };
    expect(filterSections([mobileOnly], { permissions: all, isMobile: true })).toEqual([]);
    expect(filterSections([mobileOnly], { permissions: all, isMobile: false })).toHaveLength(1);
  });

  it("qidiruv nom va tavsif bo'yicha, guruhlar manba tartibida", () => {
    const tr = (k: string) => ({ a: 'Kompaniya', b: 'Logotip va nom' })[k] ?? k;
    const list: SettingsSection[] = [
      { ...SETTINGS_SECTIONS[0]!, titleKey: 'a', descriptionKey: 'b' },
      { ...SETTINGS_SECTIONS[3]!, titleKey: 'c', descriptionKey: 'd' },
    ];
    expect(searchSections(list, '  LOGO ', tr)).toHaveLength(1);
    expect(searchSections(list, '', tr)).toHaveLength(2);
    // Maket ichki menyusi: Savdo → Jamoa va mijozlar → Kanallar va AI → Tizim
    expect(groupSections(SETTINGS_SECTIONS).map((g) => g.group)).toEqual([
      'sales',
      'clientsTeam',
      'channelsAi',
      'system',
    ]);
  });

  it("har bo'lim ruxsati o'z marshruti `handle` i bilan bir xil", () => {
    const own = settingsChildRoutes.filter((r) => r.path);
    for (const r of own) {
      const section = SETTINGS_SECTIONS.find((s) => s.path === `/settings/${r.path}`);
      expect(section?.permission).toEqual((r.handle as RouteHandle).permission);
    }
    const index = settingsChildRoutes.find((r) => r.index)!.handle as RouteHandle;
    // Kamida bitta bo'limga ruxsat (bo'limlar ruxsatlari birlashmasi).
    expect(index.anyOf).toEqual([
      'settings.manage',
      'users.manage',
      'audit.read',
      'interventions.read',
      'templates.manage',
      'monitor.read',
      'backup.read',
      'automation.manage',
      'automation.read',
      'integrations.manage',
      'telephony.devices.manage',
      'coach.readAll',
    ]);
    expect(index.nav).toMatchObject({ group: 'manage', order: 120 });
  });
});

describe("F.8.1 /settings — kompyuterda (maket: chap bo'limlar + birinchi bo'lim)", () => {
  it("birinchi ruxsatli bo'limga `replace`; chap menyu bor, «Orqaga» yo'q", async () => {
    const { router } = renderAt('/settings');
    expect(await screen.findByText('Voronka sahifasi')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings/pipeline');
    expect(router.state.historyAction).toBe('REPLACE');
    const nav = screen.getByRole('navigation', { name: "Sozlamalar bo'limlari" });
    expect(within(nav).getByRole('link', { name: 'Voronka bosqichlari' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Qidiruv chap menyuda saqlanadi
    expect(within(nav).getByLabelText('Sozlama qidirish')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Orqaga' })).not.toBeInTheDocument();
    // Chap menyu guruhlari landmark emas (axe `landmark-unique`)
    expect(within(nav).getByRole('group', { name: 'Savdo' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Savdo' })).not.toBeInTheDocument();
  });

  it("faqat `audit.read` — o'sha yagona bo'lim ochiladi", async () => {
    const { router } = renderAt('/settings', ['settings.read', 'audit.read']);
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/audit'));
  });
});

describe("F.8.1 /settings — telefonda ro'yxat sahifasi", () => {
  beforeEach(() => setViewportWidth(390));

  it("admin: hamma bo'lim guruhlar bilan, sarlavhasiz", async () => {
    renderAt('/settings');
    expect(await screen.findByRole('searchbox')).toBeInTheDocument();
    const system = screen.getByRole('group', { name: 'Tizim' });
    expect(
      within(system)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual([
      'Kompaniya',
      'Xavfsizlik',
      "Ro'yxatlar",
      'Audit jurnali',
      'Tizim holati',
      // «Ma'lumot va tiklash» — faqat kompyuterda (manba 01: 4.7), bu yerda telefon kengligi.
      'Kelishilgan qoidalar',
      'Avtomatika',
    ]);
    const team = screen.getByRole('group', { name: 'Jamoa va mijozlar' });
    expect(within(team).getByRole('link', { name: 'Xodimlar va loginlar' })).toHaveAttribute(
      'href',
      '/settings/users',
    );
    // Manba 4: «Aralashuvlar jurnali» — «Jamoa va mijozlar»da; texnik audit — «Tizim»da.
    expect(within(team).getByRole('link', { name: 'Aralashuvlar jurnali' })).toHaveAttribute(
      'href',
      '/settings/interventions',
    );
    // 5-modul: davomat zonasi va oylik stavkalari — «Jamoa va mijozlar»da.
    expect(within(team).getByRole('link', { name: "Davomat (do'kon IP/GPS)" })).toHaveAttribute(
      'href',
      '/settings/attendance',
    );
    expect(within(team).getByRole('link', { name: 'Oylik stavkalari' })).toHaveAttribute(
      'href',
      '/settings/payroll',
    );
    expect(within(system).getByRole('link', { name: 'Audit jurnali' })).toHaveAttribute(
      'href',
      '/settings/audit',
    );
    // Ichki sahifada emas: orqaga yo'q, ro'yxatning o'zi yagona bo'limlar navigatsiyasi.
    expect(screen.queryByRole('link', { name: 'Orqaga' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('navigation', { name: "Sozlamalar bo'limlari" })).toHaveLength(1);
  });

  it("qidiruv ro'yxatni filtrlaydi; topilmasa bo'sh holat", async () => {
    const { user } = renderAt('/settings');
    const search = await screen.findByLabelText('Sozlama qidirish');
    await user.type(search, 'URINISH');
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Xavfsizlik']);
    await user.clear(search);
    await user.type(search, 'yo‘q-bunday');
    expect(screen.getByText('Hech narsa topilmadi')).toBeInTheDocument();
  });

  it("ruxsatsiz bo'lim ko'rinmaydi (faqat `audit.read`)", async () => {
    renderAt('/settings', ['settings.read', 'audit.read']);
    await screen.findByRole('searchbox');
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Audit jurnali']);
  });

  it('faqat `interventions.read` — faqat «Aralashuvlar jurnali»', async () => {
    renderAt('/settings', ['interventions.read']);
    await screen.findByRole('searchbox');
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Aralashuvlar jurnali']);
  });

  it("faqat `settings.read` (hech bir bo'limga ruxsat yo'q) — «Ruxsat yo'q»", async () => {
    renderAt('/settings', ['settings.read']);
    expect(
      await screen.findByText("Ruxsat yo'q", { selector: 'h1, h2, p, div' }),
    ).toBeInTheDocument();
  });

  it("F.7.3: `settings.*` yo'q xodim — «Ruxsat yo'q»", async () => {
    renderAt('/settings', ['users.readBasic']);
    expect(
      await screen.findByText("Ruxsat yo'q", { selector: 'h1, h2, p, div' }),
    ).toBeInTheDocument();
  });

  it('F.8.1: ichki sahifa `settings.manage` talab qiladi', async () => {
    renderAt('/settings/company', ['settings.read']);
    expect(
      await screen.findByText("Ruxsat yo'q", { selector: 'h1, h2, p, div' }),
    ).toBeInTheDocument();
  });
});

describe('SettingsLayout — ichki sahifa', () => {
  it("telefonda: orqaga, bo'lim nomi, ichki navigatsiya; boshqa bo'limga o'tish", async () => {
    setViewportWidth(390);
    const { user, router } = renderAt('/settings/company');
    expect(await screen.findByRole('link', { name: 'Orqaga' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Kompaniya nomi')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: "Sozlamalar bo'limlari" });
    await user.click(within(nav).getByRole('link', { name: 'Xavfsizlik' }));
    expect(await screen.findByLabelText('Sessiya muddati (kun)')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/settings/security');
    expect(await screen.findByLabelText('Sessiya muddati (kun)')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Orqaga' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'));
    // Izoh matni ichki bo'limda ham bor (layout sarlavhasi), shuning uchun u o'tish tugaganini
    // bildirmaydi: `router.state` darhol, DOM esa `startTransition` bilan keyinroq almashadi.
    // O'tish tugashini — «Orqaga» havolasi yo'qolishini — kutamiz.
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Orqaga' })).not.toBeInTheDocument(),
    );
  });

  it("E-09: qidiruvda Enter birinchi natijani ochadi; ↓/↑ natijalar bo'ylab yuradi", async () => {
    const { user, router } = renderAt('/settings/company');
    const nav = await screen.findByRole('navigation', { name: "Sozlamalar bo'limlari" });
    const search = within(nav).getByLabelText('Sozlama qidirish');
    await user.type(search, 'xavf');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/security'));

    await user.clear(search);
    await user.keyboard('{ArrowDown}');
    const links = within(nav).getAllByRole('link');
    expect(links[0]).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(links[1]).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(search).toHaveFocus();
  });

  it("F.1.5: bo'lim ichida sarlavha izohi va yo'riqnoma yo'q", async () => {
    renderAt('/settings/company');
    await screen.findByRole('searchbox');
    expect(screen.queryByText(/Chapdan bo'limni tanlang/)).not.toBeInTheDocument();
    expect(screen.queryByText(/«Saqlash»ni bosing/)).not.toBeInTheDocument();
  });

  it("Ro'yxatlar sahifasi ham layout ichida ochiladi", async () => {
    renderAt('/settings/lists');
    expect(await screen.findByRole('list', { name: 'Viloyatlar' })).toBeInTheDocument();
  });
});
