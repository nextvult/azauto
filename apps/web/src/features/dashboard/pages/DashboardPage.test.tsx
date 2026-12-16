import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeAdmin, server } from '@/test';
import { renderRoutes, renderWithProviders } from '@/test/renderWithProviders';
import { dashboardHandlers, makeTask, makeTaskBoard, NOW } from '../testing/handlers';
import DashboardPage from './DashboardPage';
import DashboardStatsPage from './DashboardStatsPage';
import DashboardTeamPage from './DashboardTeamPage';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
});
afterEach(() => {
  vi.useRealTimers();
});

function setup(Page = DashboardPage, route = '/dashboard', admin = false) {
  const overdue = makeTask({ text: "Qayta qo'ng'iroq qiling" });
  const today = makeTask({
    text: 'Javob bering',
    isOverdue: false,
    dueAt: '2026-12-15T09:30:00.000Z',
  });
  const { state, handlers } = dashboardHandlers(
    makeTaskBoard({ overdue: [overdue], today: [today], upcoming: [makeTask(), makeTask()] }),
  );
  server.use(...handlers);
  const r = renderWithProviders(<Page />, {
    route,
    path: route,
    ...(admin ? { user: makeAdmin() } : {}),
  });
  return { ...r, state, overdue };
}

describe('DashboardPage', () => {
  it("ko'rsatkichlar, vazifalar va e'tibor bloki haqiqiy ma'lumotdan", async () => {
    setup();
    expect(await screen.findByText("Qayta qo'ng'iroq qiling")).toBeInTheDocument();
    expect(screen.getByText('jami 4 ta olinmagan')).toBeInTheDocument();
    expect(screen.getByText("19,2 mln so'm")).toBeInTheDocument();
    expect(await screen.findByText('@avto_dilshod')).toBeInTheDocument();
    expect(await screen.findByText('Otabek Jalilov')).toBeInTheDocument();
    expect(screen.getByText("Namuna ma'lumot")).toBeInTheDocument();
    expect(document.getElementById('system-status')).not.toBeNull();
    // Jamoa va statistika — alohida sahifalarda; bu yerda faqat havolalar.
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: "Ish stoli bo'limlari" });
    expect(within(tabs).getByRole('link', { name: 'Ish stoli' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(tabs).getByRole('link', { name: 'Jamoa' })).toHaveAttribute(
      'href',
      '/dashboard/team',
    );
    const more = screen.getByRole('navigation', { name: 'Jamoa va statistika sahifalari' });
    expect(within(more).getByRole('link', { name: 'Statistika' })).toHaveAttribute(
      'href',
      '/dashboard/stats',
    );
  });

  it('tablar almashadi: Bugun va Keyingi kunlar', async () => {
    setup();
    await screen.findByText("Qayta qo'ng'iroq qiling");
    fireEvent.click(screen.getByRole('tab', { name: /^Bugun\s*\d/ }));
    expect(await screen.findByText('Javob bering')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Keyingi kunlar/ }));
    expect(screen.getByText('Keyingi kunlar uchun 2 ta vazifa')).toBeInTheDocument();
  });

  it('katakcha vazifani yopadi (POST /tasks/:id/complete)', async () => {
    const { state, overdue } = setup();
    const box = await screen.findByRole('checkbox', { name: /Qayta qo'ng'iroq qiling/ });
    fireEvent.click(box);
    await waitFor(() => expect(state.completed).toEqual([overdue.id]));
  });

  it('Jamoa sahifasi: Hafta segmenti ustun nomini almashtiradi, voronka bor', async () => {
    setup(DashboardTeamPage, '/dashboard/team', true);
    expect(screen.getByRole('heading', { name: /Savdo voronkasi/ })).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Keldi')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Hafta' }));
    expect(within(table).getByText("O'rtacha kelish")).toBeInTheDocument();
  });

  it('Statistika sahifasi: haftalik savdo, kanallar, oxirgi buyurtmalar', () => {
    setup(DashboardStatsPage, '/dashboard/stats');
    for (const h of ['Haftalik savdo', 'Murojaat kanallari', 'Oxirgi buyurtmalar']) {
      expect(screen.getByRole('heading', { name: h })).toBeInTheDocument();
    }
    expect(
      within(screen.getByRole('navigation', { name: "Ish stoli bo'limlari" })).getByRole('link', {
        name: 'Statistika',
      }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('oynalar: Chekni topish summa bo`yicha, Tizim holati', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Chekni topish' }));
    const dlg = await screen.findByRole('dialog', { name: 'Chekni topish' });
    expect(within(dlg).getByText('Rustam Ergashev')).toBeInTheDocument();
    fireEvent.change(within(dlg).getByLabelText("1. Summa (so'm)"), { target: { value: '5' } });
    expect(within(dlg).getByText('Bunday summali chek topilmadi')).toBeInTheDocument();
    fireEvent.click(within(dlg).getAllByRole('button', { name: 'Yopish' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Batafsil' }));
    const sys = await screen.findByRole('dialog', { name: 'Tizim holati' });
    expect(within(sys).getByText('Server diski')).toBeInTheDocument();
  });

  it('«Vazifa» tugmasi yangi vazifa oynasini ochadi, mijozsiz saqlanmaydi', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Vazifa' }));
    const dlg = await screen.findByRole('dialog', { name: 'Yangi vazifa' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Vazifani saqlash' }));
    expect(await within(dlg).findByText('Majburiy maydon')).toBeInTheDocument();
  });
});

describe("Ish stoli bo'limi — tab almashganda qobiq qayta mount bo'lmaydi", () => {
  it('sarlavha DOM tuguni Ish stoli → Jamoa → Statistika orasida saqlanadi', async () => {
    const { handlers } = dashboardHandlers(makeTaskBoard({ overdue: [], today: [] }));
    server.use(...handlers);
    const { user } = renderRoutes(
      [
        { path: '/dashboard', element: <DashboardPage /> },
        { path: '/dashboard/team', element: <DashboardTeamPage /> },
        { path: '/dashboard/stats', element: <DashboardStatsPage /> },
      ],
      { route: '/dashboard', user: makeAdmin() },
    );
    const header = await screen.findByRole('navigation', { name: "Ish stoli bo'limlari" });
    const tabs = within(header);
    await user.click(tabs.getByRole('link', { name: 'Jamoa' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: "Ish stoli bo'limlari" })).toBe(header);
    await user.click(tabs.getByRole('link', { name: 'Statistika' }));
    expect(screen.queryByRole('table', { name: /Jamoa/ })).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: "Ish stoli bo'limlari" })).toBe(header);
  });
});

describe("Ish stoli › Jamoa — rol bo'yicha", () => {
  it("operator (users.read yo'q): «Jamoa holati» jadvali yo'q, voronka butun qatorda", async () => {
    setup(DashboardTeamPage, '/dashboard/team');
    const funnel = await screen.findByRole('heading', { name: /Savdo voronkasi/ });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(funnel.closest('section')).toHaveClass('db-span-12');
  });
});
