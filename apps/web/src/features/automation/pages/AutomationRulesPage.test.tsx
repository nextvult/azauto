import { automationRulesResponse, type AutomationRuleRow } from '@azauto/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, apiErrorOf, http, HttpResponse, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeFiring, makeRuleDetail, makeRuleRow } from '../testing/factories';
import AutomationRulesPage from './AutomationRulesPage';

const ADMIN = ['automation.read', 'automation.manage', 'settings.manage'] as const;

function setup(rows: AutomationRuleRow[], perms: readonly string[] = ADMIN) {
  const patches: unknown[] = [];
  const body = automationRulesResponse.parse({ items: rows, integrationsMode: 'sandbox' });
  server.use(
    http.get(`${API}/automation/rules`, () => HttpResponse.json(body)),
    http.patch(`${API}/automation/rules/:key`, async ({ request, params }) => {
      const b = (await request.json()) as Record<string, unknown>;
      patches.push({ key: params.key, ...b });
      const row = rows.find((r) => r.key === params.key)!;
      return HttpResponse.json(makeRuleDetail({ ...row, ...b, version: row.version + 1 }));
    }),
  );
  const user = makeUser({ permissions: [...perms] as never });
  return { ...renderWithProviders(<AutomationRulesPage />, { user }), patches };
}

describe('AutomationRulesPage (6.7)', () => {
  it('guruhlar, holat, 24 soat hisoblari va sinov rejimi belgisi', async () => {
    setup([
      makeRuleRow(),
      makeRuleRow({
        key: 'missed_call',
        group: 'LEADS',
        mechanism: 'EVENT',
        health: 'WARN',
        warnings: [{ code: 'QUEUE_BACKLOG', waiting: 120 }],
      }),
    ]);
    expect(await screen.findByRole('heading', { name: 'Lidlar' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Texnik' })).toBeInTheDocument();
    expect(screen.getByText('Ogohlantirish')).toBeInTheDocument();
    expect(screen.getByText(/120/)).toBeInTheDocument();
    expect(screen.getByText(/sinov|Sinov|sandbox/i)).toBeInTheDocument();
  });

  it("yoqish/o'chirish `version` bilan PATCH yuboradi", async () => {
    const { user, patches } = setup([makeRuleRow()]);
    const sw = await screen.findByRole('checkbox', { name: /Jurnalni tozalash/ });
    await user.click(sw);
    await waitFor(() =>
      expect(patches).toEqual([{ key: 'housekeeping', enabled: false, version: 3 }]),
    );
  });

  it("`automation.manage` yo'q — almashtirgich faol emas", async () => {
    setup([makeRuleRow()], ['automation.read']);
    const sw = await screen.findByRole('checkbox', { name: /Jurnalni tozalash/ });
    expect(sw).toBeDisabled();
  });

  it("qator ochilganda — o'tishlar va harakatlar, qo'lda ishga tushirish", async () => {
    let ran = false;
    const { user } = setup([makeRuleRow()]);
    server.use(
      http.get(`${API}/automation/rules/:key`, () =>
        HttpResponse.json(makeRuleDetail({ firings: [makeFiring({ ruleKey: 'housekeeping' })] })),
      ),
      http.post(`${API}/automation/rules/:key/run`, () => {
        ran = true;
        return HttpResponse.json(
          { runId: '00000000-0000-4000-8000-000000000999' },
          { status: 202 },
        );
      }),
    );
    await user.click(await screen.findByRole('button', { name: /batafsil/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Oxirgi harakatlar')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Hozir ishga tushirish' }));
    await waitFor(() => expect(ran).toBe(true));
  });

  it('xato kodi matni (AUTOMATION_RUN_IN_PROGRESS)', async () => {
    const { user } = setup([makeRuleRow()]);
    server.use(
      http.get(`${API}/automation/rules/:key`, () => HttpResponse.json(makeRuleDetail())),
      http.post(`${API}/automation/rules/:key/run`, () => apiErrorOf('AUTOMATION_RUN_IN_PROGRESS')),
    );
    await user.click(await screen.findByRole('button', { name: /batafsil/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'Hozir ishga tushirish' }));
    expect(await screen.findByText('Qoida hozir ishlayapti')).toBeInTheDocument();
  });

  it("ro'yxat xatosi — ErrorState", async () => {
    server.use(http.get(`${API}/automation/rules`, () => apiErrorOf('FORBIDDEN')));
    renderWithProviders(<AutomationRulesPage />, {
      user: makeUser({ permissions: ['automation.read'] }),
    });
    expect(await screen.findByRole('button', { name: /qayta|Qayta/ })).toBeInTheDocument();
  });
});
