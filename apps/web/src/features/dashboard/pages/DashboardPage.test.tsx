import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  API,
  createDashboardHandlers,
  createPipelineHandlers,
  defaultStages,
  http,
  HttpResponse,
  makeAdmin,
  makeUser,
  server,
} from '@/test';
import { renderApp } from '@/test/renderWithProviders';

const USER_ID = '0190a000-0000-7000-8000-0000000000c1';

describe('/ — Ish stoli (tz/09 7.5)', () => {
  it('operator: o`z bloklari; jamoa jadvali va tizim holati yo`q', async () => {
    server.use(
      ...createDashboardHandlers({
        tasks: { overdue: 2, today: 5, upcoming: 1 },
        orders: { count: 3, sumUzs: '1500000.00' },
      }),
    );
    renderApp({ route: '/', user: makeUser() });
    expect(await screen.findByText("Muddati o'tgan vazifalar")).toBeInTheDocument();
    expect(screen.getByText('Bugungi buyurtmalar')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ish stoli');
    expect(screen.queryByRole('region', { name: 'Jamoa holati' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tizim holati' })).not.toBeInTheDocument();
  });

  it('admin: tizim holati kartochkasi, havolalar va jamoa jadvali (kechikkan → vazifalar)', async () => {
    const stage = defaultStages('RETAIL')[0]!;
    server.use(
      // Birinchi mos handler ishlaydi — jamoa javobi standart bo'sh javobdan oldin.
      http.get(`${API}/dashboard/team`, () =>
        HttpResponse.json({
          date: '2026-12-23',
          items: [
            {
              userId: USER_ID,
              name: 'Zafar',
              role: 'OPERATOR',
              attendance: { state: 'AT_WORK', firstAt: '2026-12-23T04:00:00.000Z', lateMinutes: 0 },
              replies: 12,
              calls: 3,
              openDeals: 9,
              overdueTasks: 2,
              salesCount: 1,
              salesSumUzs: '500000.00',
            },
          ],
        }),
      ),
      ...createPipelineHandlers({ RETAIL: [stage], WHOLESALE: [] }),
      ...createDashboardHandlers({
        view: 'ADMIN',
        deals: {
          byStage: [{ stageId: stage.id, count: 4 }],
          needsReplyCount: 1,
          unsortedCount: 2,
          newToday: 3,
          wonToday: 1,
        },
        system: {
          overall: 'WARN',
          crit: 0,
          warn: 1,
          stale: false,
          top: [
            {
              key: 'backup.enabled',
              subject: '',
              group: 'backup',
              status: 'WARN',
              code: 'BACKUP_DISABLED',
              params: null,
              since: '2026-12-23T09:00:00.000Z',
              checkedAt: '2026-12-23T10:00:00.000Z',
              ignorable: false,
              ignored: false,
            },
          ],
        },
        links: ['CONVERSATION_ANALYSIS', 'RECEIPT_SEARCH', 'SYSTEM_STATUS'],
      }),
    );
    const { user, router } = renderApp({ route: '/', user: makeAdmin() });
    const system = await screen.findByRole('region', { name: 'Tizim holati' });
    expect(within(system).getByText("Zaxira o'chirilgan")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chekni topish' })).toHaveAttribute(
      'href',
      '/payments',
    );
    // «Suhbatlar tahlili» sahifasi hali yo'q (9-modul) — havola chizilmaydi.
    expect(screen.queryByRole('link', { name: 'Suhbatlar tahlili' })).not.toBeInTheDocument();
    const open = screen.getByRole('region', { name: 'Ochiq murojaatlar' });
    expect(within(open).getByText(stage.nameUz)).toBeInTheDocument();
    const team = await screen.findByRole('region', { name: 'Jamoa holati' });
    expect(await within(team).findByText('Zafar')).toBeInTheDocument();
    expect(within(team).getByText('Ishda')).toBeInTheDocument();
    await user.click(within(team).getByRole('link', { name: '2' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/tasks'));
    expect(router.state.location.search).toBe(`?owner=${USER_ID}`);
  });

  it('blok xatosi faqat o`sha joyda (qolganlari ishlaydi)', async () => {
    server.use(...createDashboardHandlers({ orders: { error: { code: 'INTERNAL' } } }));
    renderApp({ route: '/', user: makeUser() });
    expect(await screen.findByText("Muddati o'tgan vazifalar")).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
