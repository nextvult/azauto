import type { Permission } from '@azauto/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Shell } from '@/app/layout/Shell';
import { API, apiError, apiErrorOf, http, HttpResponse, makeUser, server } from '@/test';
import { renderRoutes, renderWithProviders } from '@/test/renderWithProviders';
import { pipelineRoutes } from '../routes';
import { makeDistribution, makeMember } from '../testing/factories';
import { createDistributionServer } from '../testing/handlers';
import DistributionPage from './DistributionPage';

const ROUTE = '/settings/distribution';

function data() {
  const ali = makeMember({ name: 'Alibek Karimov' });
  const dil = makeMember({ name: 'Dilya Saidova', onShiftNow: false });
  const off = makeMember({ name: 'Botir Aliyev', receivesLeads: false });
  return {
    ali,
    dil,
    off,
    RETAIL: makeDistribution({
      segment: 'RETAIL',
      mode: 'ROUND_ROBIN',
      lastAssignedUserId: ali.userId,
      members: [ali, dil, off],
    }),
    WHOLESALE: makeDistribution({
      segment: 'WHOLESALE',
      mode: 'FIRST_REPLY',
      members: [makeMember({ name: 'Optom Menejer' })],
    }),
  };
}

function setup(opts: { permissions?: string[]; putError?: () => Response | null } = {}) {
  const d = data();
  const s = createDistributionServer(
    { RETAIL: d.RETAIL, WHOLESALE: d.WHOLESALE },
    { putError: opts.putError ?? (() => null) },
  );
  server.use(...s.handlers);
  const view = renderWithProviders(<DistributionPage />, {
    route: ROUTE,
    permissions: (opts.permissions ?? ['settings.manage']) as Permission[],
  });
  return { ...view, s, d };
}

describe('DistributionPage', () => {
  it("rejim, xodimlar, holatlar va oxirgi biriktirilgan xodim ko'rinadi", async () => {
    setup();
    expect(
      await screen.findByText('Alibek Karimov', { selector: '.distribution-member__name' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Navbat bilan/ })).toBeChecked();
    expect(screen.getByText('Oxirgi biriktirilgan xodim: Alibek Karimov')).toBeInTheDocument();
    expect(screen.getByText('Hozir smenada')).toBeInTheDocument();
    expect(screen.getByText('Hozir smenada emas')).toBeInTheDocument();
    expect(screen.getByText('Taqsimotdan chiqarilgan')).toBeInTheDocument();
    expect(screen.getByLabelText('Botir Aliyev murojaat oladi')).not.toBeChecked();
    expect(screen.getByLabelText('Alibek Karimov murojaat oladi')).toBeChecked();
  });

  it('tumbler darhol saqlanadi: PUT tanasi faqat userId va receivesLeads (aynan sxema)', async () => {
    const { user, s, d } = setup();
    await screen.findByText('Alibek Karimov', { selector: '.distribution-member__name' });
    await user.click(screen.getByLabelText('Botir Aliyev murojaat oladi'));
    // optimistik: darhol yangilanadi
    expect(screen.getByLabelText('Botir Aliyev murojaat oladi')).toBeChecked();
    await waitFor(() => expect(s.calls).toHaveLength(1));
    expect(s.calls[0]).toEqual({
      segment: 'RETAIL',
      body: {
        mode: 'ROUND_ROBIN',
        members: [
          { userId: d.ali.userId, receivesLeads: true },
          { userId: d.dil.userId, receivesLeads: true },
          { userId: d.off.userId, receivesLeads: true },
        ],
      },
    });
    await waitFor(() => expect(s.state.RETAIL.version).toBe(1));
    expect(screen.getByLabelText('Botir Aliyev murojaat oladi')).toBeChecked();
  });

  it('rejim almashtirilsa darhol saqlanadi', async () => {
    const { user, s, d } = setup();
    await screen.findByText('Alibek Karimov', { selector: '.distribution-member__name' });
    await user.click(screen.getByRole('radio', { name: /Kim birinchi javob bersa/ }));
    await waitFor(() => expect(s.calls).toHaveLength(1));
    expect(s.calls[0]!.body).toMatchObject({ mode: 'FIRST_REPLY' });
    expect((s.calls[0]!.body as { members: unknown[] }).members).toHaveLength(
      d.RETAIL.members.length,
    );
    expect(await screen.findByText(/Bu rejimda ro'yxat ishlatilmaydi/)).toBeInTheDocument();
    // Darhol saqlash tasdig'i (maket «Darhol saqlanadi»)
    expect(await screen.findByText('Taqsimlash saqlandi')).toBeInTheDocument();
  });

  it("ketma-ket tumblerlar yig'iladi: oxirgi PUT hamma o'zgarishni oladi", async () => {
    const { user, s, d } = setup();
    await screen.findByText('Alibek Karimov', { selector: '.distribution-member__name' });
    await user.click(screen.getByLabelText('Alibek Karimov murojaat oladi'));
    await user.click(screen.getByLabelText('Dilya Saidova murojaat oladi'));
    await waitFor(() => expect(s.calls).toHaveLength(2));
    const last = s.calls[1]!.body as { members: Array<{ userId: string; receivesLeads: boolean }> };
    expect(last.members.find((m) => m.userId === d.ali.userId)?.receivesLeads).toBe(false);
    expect(last.members.find((m) => m.userId === d.dil.userId)?.receivesLeads).toBe(false);
    await waitFor(() =>
      expect(screen.getByLabelText('Alibek Karimov murojaat oladi')).not.toBeChecked(),
    );
  });

  it('saqlash xatosi: toast va holat serverdagiga qaytadi', async () => {
    const { user } = setup({ putError: () => apiError(500, 'INTERNAL') });
    await screen.findByText('Alibek Karimov', { selector: '.distribution-member__name' });
    await user.click(screen.getByLabelText('Botir Aliyev murojaat oladi'));
    await waitFor(() =>
      expect(screen.getByLabelText('Botir Aliyev murojaat oladi')).not.toBeChecked(),
    );
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
  });

  it("segment almashtirgichi: Optom so'raladi va PUT ham Optom segmenti bilan", async () => {
    const d = data();
    const s = createDistributionServer({ RETAIL: d.RETAIL, WHOLESALE: d.WHOLESALE });
    server.use(...s.handlers);
    const { user } = renderWithProviders(<DistributionPage />, {
      route: ROUTE,
      permissions: ['settings.manage', 'segment.switch'],
    });
    await screen.findByText('Alibek Karimov', { selector: '.distribution-member__name' });
    await user.click(screen.getByRole('tab', { name: 'Optom' }));
    expect(
      await screen.findByText('Optom Menejer', { selector: '.distribution-member__name' }),
    ).toBeInTheDocument();
    expect(s.gets).toContain('WHOLESALE');
    expect(screen.getByRole('radio', { name: /Kim birinchi javob bersa/ })).toBeChecked();
    await user.click(screen.getByLabelText('Optom Menejer murojaat oladi'));
    await waitFor(() => expect(s.calls).toHaveLength(1));
    expect(s.calls[0]!.segment).toBe('WHOLESALE');
  });

  it("almashtirish huquqi yo'q xodimda almashtirgich yo'q", async () => {
    setup();
    await screen.findByText('Alibek Karimov', { selector: '.distribution-member__name' });
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it("xodim yo'q: bo'sh holat va xodimlar sahifasiga havola (users.manage bo'lsa)", async () => {
    const s = createDistributionServer({
      RETAIL: makeDistribution({ members: [] }),
      WHOLESALE: makeDistribution({ segment: 'WHOLESALE' }),
    });
    server.use(...s.handlers);
    renderWithProviders(<DistributionPage />, {
      route: ROUTE,
      permissions: ['settings.manage', 'users.manage'],
    });
    expect(await screen.findByText(/murojaat oladigan xodim yo'q/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xodimlar va loginlar' })).toHaveAttribute(
      'href',
      '/settings/users',
    );
  });

  it('yuklash xatosi: ErrorState va qayta urinish', async () => {
    let fail = true;
    const d = data();
    server.use(
      http.get(`${API}/distribution`, () =>
        fail ? apiErrorOf('INTERNAL') : HttpResponse.json(d.RETAIL),
      ),
    );
    const { user } = renderWithProviders(<DistributionPage />, {
      route: ROUTE,
      permissions: ['settings.manage'],
    });
    await screen.findByRole('alert');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(
      await screen.findByText('Alibek Karimov', { selector: '.distribution-member__name' }),
    ).toBeInTheDocument();
  });

  it("settings.manage yo'q xodim sahifani ocholmaydi (403)", async () => {
    const d = data();
    const s = createDistributionServer({ RETAIL: d.RETAIL, WHOLESALE: d.WHOLESALE });
    server.use(...s.handlers);
    renderRoutes([{ element: <Shell />, children: pipelineRoutes }], {
      route: ROUTE,
      user: makeUser(),
      permissions: [],
    });
    expect(
      await screen.findByText("Ruxsat yo'q", { selector: 'h1, h2, p, div' }),
    ).toBeInTheDocument();
    expect(s.gets).toHaveLength(0);
  });

  it('settings.manage bor xodim marshrut orqali ochadi', async () => {
    const d = data();
    const s = createDistributionServer({ RETAIL: d.RETAIL, WHOLESALE: d.WHOLESALE });
    server.use(...s.handlers);
    renderRoutes([{ element: <Shell />, children: pipelineRoutes }], {
      route: ROUTE,
      user: makeUser(),
      permissions: ['settings.manage'],
    });
    const list = await screen.findByRole('list', { name: '2. Xodimlar va smena' });
    expect(within(list).getByText('Alibek Karimov')).toBeInTheDocument();
  });
});
