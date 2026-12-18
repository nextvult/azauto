import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { i18n } from '@/i18n';
import { makeAdmin } from '@/test';
import { renderRoutes, renderWithProviders, type RenderOptions } from '@/test/renderWithProviders';
import { payTotals, totalUsd } from './calc';
import { PAYROLL_DEMO } from './demo';
import { usd } from './format';
import ClosedMonthsPage from './pages/ClosedMonthsPage';
import MyPayPage from './pages/MyPayPage';
import PayrollAttendancePage from './pages/PayrollAttendancePage';
import PayrollPage from './pages/PayrollPage';

const tp = (k: string, o: Record<string, unknown> = {}) => i18n.t(`payroll:${k}`, o);
const esc = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const renderPage = (o: RenderOptions = {}) =>
  renderWithProviders(<PayrollPage />, { route: '/payroll', user: makeAdmin(), ...o });

describe('/payroll — Oylik va davomat (maket 17, namuna)', () => {
  it('hisob formulasi maketdagi raqamlarni beradi', () => {
    const tot = payTotals(PAYROLL_DEMO.employees, PAYROLL_DEMO.rate);
    expect(tot.fund).toBe(2984.37);
    expect(tot.deductions).toBe(49.35);
    const dil = PAYROLL_DEMO.employees.find((e) => e.id === 'dilnoza')!;
    expect(totalUsd(dil, PAYROLL_DEMO.rate)).toBe(509.39);
  });

  it("oylik jadvali: qator bosilsa hisob o'ng panelda (?xodim=), jarima jamini o'zgartiradi", async () => {
    const { user, router } = renderRoutes([{ path: '/payroll', element: <PayrollPage /> }], {
      route: '/payroll',
      user: makeAdmin(),
    });
    const table = await screen.findByRole('table', { name: tp('table.title') });
    // Sarlavha + har xodim + jami qatori.
    expect(within(table).getAllByRole('row')).toHaveLength(PAYROLL_DEMO.employees.length + 2);
    // Panel boshida yopiq: sahifa bir ekranga sig'adi.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(within(table).getByRole('button', { name: /Sardor Aliyev/ }));
    const drawer = screen.getByRole('dialog', { name: /Sardor Aliyev/ });
    expect(router.state.location.search).toBe('?xodim=sardor');

    await user.click(within(drawer).getByRole('button', { name: tp('detail.fine') }));
    const dlg = screen.getByRole('dialog', {
      name: tp('action.fine.title', { name: 'Sardor Aliyev' }),
    });
    await user.click(within(dlg).getByRole('button', { name: tp('action.fine.submit') }));
    expect(within(dlg).getByText(tp('action.required'))).toBeInTheDocument();
    await user.type(
      within(dlg).getByLabelText(new RegExp(`^${tp('action.fine.reason')}`)),
      'Kechikish',
    );
    const sum = within(dlg).getByLabelText(new RegExp(`^${esc(tp('action.sumUsd'))}`));
    // `1e3` va juda katta summa qabul qilinmaydi (G-14).
    await user.type(sum, '1e3');
    await user.click(within(dlg).getByRole('button', { name: tp('action.fine.submit') }));
    expect(within(dlg).getByText(tp('action.positive'))).toBeInTheDocument();
    await user.clear(sum);
    await user.type(sum, '99999999999');
    await user.click(within(dlg).getByRole('button', { name: tp('action.fine.submit') }));
    expect(within(dlg).getByText(tp('action.tooLarge', { max: '100 000' }))).toBeInTheDocument();
    await user.clear(sum);
    await user.type(sum, '10');
    await user.click(within(dlg).getByRole('button', { name: tp('action.fine.submit') }));
    expect(
      screen.queryByRole('dialog', { name: tp('action.fine.title', { name: 'Sardor Aliyev' }) }),
    ).not.toBeInTheDocument();
    expect(within(table).getByText(usd(670.04 - 10))).toBeInTheDocument();

    // Esc — panel yopiladi, URL'dan `xodim` olinadi (ochilish tarixga yozilgan: orqaga qaytadi).
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('');
  });

  it("?xodim= namunada yo'q xodim (Xodimlar sahifasidan) — tushuntirish banneri, panel yo'q", async () => {
    renderRoutes([{ path: '/payroll', element: <PayrollPage /> }], {
      route: '/payroll?xodim=haqiqiy-uuid',
      user: makeAdmin(),
    });
    expect(await screen.findByText(tp('notInDemo'))).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('?xodim= bilan ochilgan havola panelni darhol ochadi; yopish URL ni almashtiradi', async () => {
    const { user, router } = renderRoutes([{ path: '/payroll', element: <PayrollPage /> }], {
      route: '/payroll?xodim=dilnoza',
      user: makeAdmin(),
    });
    const drawer = await screen.findByRole('dialog', { name: /Dilnoza Yusupova/ });
    await user.click(within(drawer).getByRole('button', { name: i18n.t('common:close') }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('');
  });

  it("davomat (/payroll/attendance): chip filtri va qo'lda belgilash oynasi", async () => {
    const { user } = renderWithProviders(<PayrollAttendancePage />, {
      route: '/payroll/attendance',
      user: makeAdmin(),
    });
    const grid = await screen.findByRole('table', {
      name: new RegExp(tp('att.title', { month: '' }).trim().replace('·', '').trim()),
    });
    expect(within(grid).getByText('Sardor Aliyev')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `${tp('att.groups.operator')} 4` }));
    expect(within(grid).queryByText('Sardor Aliyev')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: tp('att.mark') }));
    expect(screen.getByRole('dialog', { name: tp('mark.title') })).toBeInTheDocument();
  });

  it("qo'lda belgilash: «Kechikdi» kechikishsiz qabul qilinmaydi; jami ustunlar yangilanadi; manfiy vaqt yo'q", async () => {
    const { user } = renderWithProviders(<PayrollAttendancePage />, {
      route: '/payroll/attendance',
      user: makeAdmin(),
    });
    const grid = await screen.findByRole('table', {
      name: new RegExp(tp('att.title', { month: '' }).trim().replace('·', '').trim()),
    });
    const nodiraRow = () => within(grid).getByText('Nodira Qodirova').closest('tr')!;
    const hoursBefore = nodiraRow().textContent;
    await user.click(screen.getByRole('button', { name: tp('att.mark') }));
    const dlg = screen.getByRole('dialog', { name: tp('mark.title') });
    await user.selectOptions(
      within(dlg).getByLabelText(new RegExp(`^${tp('mark.employee')}`)),
      'nodira',
    );
    await user.selectOptions(within(dlg).getByLabelText(new RegExp(`^${tp('mark.day')}`)), '10');
    await user.selectOptions(within(dlg).getByLabelText(new RegExp(`^${tp('mark.kind')}`)), 'kech');
    const out = within(dlg).getByLabelText(new RegExp(`^${tp('mark.out')}`));
    await user.clear(out);
    await user.type(out, '09:30');
    await user.type(within(dlg).getByLabelText(new RegExp(`^${tp('mark.note')}`)), 'sinov');
    await user.click(within(dlg).getByRole('button', { name: tp('save') }));
    expect(within(dlg).getByText(tp('mark.notLate', { time: '09:10' }))).toBeInTheDocument();
    await user.selectOptions(within(dlg).getByLabelText(new RegExp(`^${tp('mark.kind')}`)), 'ok');
    await user.click(within(dlg).getByRole('button', { name: tp('save') }));
    expect(screen.queryByRole('dialog', { name: tp('mark.title') })).not.toBeInTheDocument();
    expect(nodiraRow().textContent).not.toBe(hoursBefore);
    expect(nodiraRow().textContent).not.toMatch(/-\d/);
  });

  it("oyna o'zgargan bo'lsa «Bekor qilish» tasdiq so'raydi", async () => {
    const { user } = renderWithProviders(<PayrollAttendancePage />, {
      route: '/payroll/attendance',
      user: makeAdmin(),
    });
    await user.click(await screen.findByRole('button', { name: tp('att.mark') }));
    const dlg = screen.getByRole('dialog', { name: tp('mark.title') });
    await user.click(within(dlg).getByRole('button', { name: tp('cancel') }));
    expect(screen.queryByRole('dialog', { name: tp('mark.title') })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: tp('att.mark') }));
    const dlg2 = screen.getByRole('dialog', { name: tp('mark.title') });
    await user.type(within(dlg2).getByLabelText(new RegExp(`^${tp('mark.note')}`)), 'x');
    await user.click(within(dlg2).getByRole('button', { name: tp('cancel') }));
    expect(screen.getByText(i18n.t('common:discard.title'))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: i18n.t('common:discard.keep') }));
    expect(screen.getByRole('dialog', { name: tp('mark.title') })).toBeInTheDocument();
  });

  it("sahifa tablari — havolalar; oylik sahifasida yopilgan oylar yo'q, ular /payroll/closed da", async () => {
    renderPage();
    await screen.findByRole('table', { name: tp('table.title') });
    const nav = screen.getByRole('navigation', { name: tp('page.sections') });
    expect(within(nav).getByRole('link', { name: tp('tabs.payroll') })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: tp('tabs.closed') })).toHaveAttribute(
      'href',
      '/payroll/closed',
    );
    expect(screen.queryByRole('table', { name: tp('closed.title') })).not.toBeInTheDocument();
  });

  it("yopilgan oylar (/payroll/closed): jadval va «Ochish» oynasi, oy tanlash yo'q", async () => {
    const { user } = renderWithProviders(<ClosedMonthsPage />, {
      route: '/payroll/closed',
      user: makeAdmin(),
    });
    const table = await screen.findByRole('table', { name: tp('closed.title') });
    expect(screen.queryByRole('button', { name: tp('month.prev') })).not.toBeInTheDocument();
    await user.click(within(table).getAllByRole('button', { name: tp('closed.open') })[0]!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it("oddiy xodim: /payroll → /payroll/my, oylik tabi yo'q; oy URL'da, bo'sh oy — bo'sh holat", async () => {
    const { user, router } = renderRoutes(
      [
        { path: '/payroll', element: <PayrollPage /> },
        { path: '/payroll/my', element: <MyPayPage /> },
      ],
      { route: '/payroll', permissions: ['attendance.self'] },
    );
    expect(await screen.findByText(tp('mine.finesTitle'))).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/payroll/my');
    expect(screen.queryByRole('link', { name: tp('tabs.payroll') })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: tp('month.prev') }));
    expect(
      await screen.findByText(tp('month.backTo', { month: 'Dekabr 2026' })),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe('?oy=2026-11');
  });
});
