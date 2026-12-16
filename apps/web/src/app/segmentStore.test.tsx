import { useQuery } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { api } from '@/api/client';
import { pipelineKeys } from '@/api/keys';
import { keepRouteOnNextSegmentSwitch } from '@/app/guards/keepRoute';
import { Shell } from '@/app/layout/Shell';
import { getCurrentSegment, useSegment } from '@/app/segmentStore';
import { storage } from '@/lib/storage';
import {
  API,
  createSettingsHandlers,
  http,
  HttpResponse,
  makeAdmin,
  makeCompanySettings,
  makeUser,
  server,
} from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';

/** Segmentga bog'liq sinov so'rovi: key ichida segment (F.5.2), sarlavha apiClient'dan (F.9.3). */
function Probe(): ReactNode {
  const segment = useSegment();
  const { data } = useQuery({
    queryKey: pipelineKeys.all(segment),
    queryFn: ({ signal }) => api.get<{ segment: string }>('/probe', { signal }),
  });
  return <p>natija: {data?.segment ?? '…'}</p>;
}

function setup(o: Parameters<typeof renderRoutes>[1]) {
  const headers: Array<string | null> = [];
  let publicSettingsCalls = 0;
  server.use(
    http.get(`${API}/probe`, ({ request }) => {
      const h = request.headers.get('X-Segment');
      headers.push(h);
      return HttpResponse.json({ segment: h ?? 'yoq' });
    }),
    http.get(`${API}/settings/public`, () => {
      publicSettingsCalls++;
      return HttpResponse.json(makeCompanySettings());
    }),
  );
  const r = renderRoutes(
    [
      {
        element: <Shell />,
        children: [{ path: 'probe', element: <Probe />, handle: { title: 'nav:deals' } }],
      },
    ],
    { route: '/probe', ...o },
  );
  return { ...r, headers, publicSettingsCalls: () => publicSettingsCalls };
}

async function openUserMenu(user: ReturnType<typeof setup>['user'], name: string) {
  await user.click(await screen.findByRole('button', { name }));
}

describe('T12: segment', () => {
  it('T12: admin almashtirganda yangi key bilan so`rov, X-Segment o`zgaradi, eski kesh saqlanadi', async () => {
    const admin = makeAdmin({ name: 'Admin Bek' });
    const { user, queryClient, socket, headers, publicSettingsCalls } = setup({ user: admin });

    expect(await screen.findByText('natija: RETAIL')).toBeInTheDocument();
    expect(headers).toEqual(['RETAIL']);
    await waitFor(() => expect(socket.connected).toBe(true));
    await waitFor(() => expect(publicSettingsCalls()).toBe(1));

    await openUserMenu(user, 'Admin Bek');
    const group = screen.getByRole('group', { name: 'Savdo turi' });
    expect(within(group).getByRole('button', { name: 'Dona' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(group).getByRole('button', { name: 'Optom' }));

    expect(await screen.findByText('natija: WHOLESALE')).toBeInTheDocument();
    expect(headers).toEqual(['RETAIL', 'WHOLESALE']);
    expect(getCurrentSegment()).toBe('WHOLESALE');
    // Eski segment keshi tegilmagan (qaytib kelsa darhol ko'rinadi, F.9.5.2).
    expect(queryClient.getQueryData(pipelineKeys.all('RETAIL'))).toEqual({ segment: 'RETAIL' });
    // F.9.5.4 / F.16.3: socket xonasi.
    expect(socket.emitted).toContainEqual(['segment.set', { segment: 'WHOLESALE' }]);
    // F.9.2: tanlov brauzerda eslab qolinadi.
    expect(storage.get('segment')).toBe('WHOLESALE');
    // `/settings/public` segment bo'yicha javob beradi — qayta olinadi.
    await waitFor(() => expect(publicSettingsCalls()).toBe(2));
    // Menyu pastida joriy bo'lim (F.9.5.5).
    expect(screen.getByText(/Joriy bo'lim/).parentElement).toHaveTextContent('Optom');

    // Qaytib kelganda eski kesh darhol, yangi so'rov staleTime'dan keyin (bu yerda 0 → fon so'rovi).
    await user.click(within(group).getByRole('button', { name: 'Dona' }));
    expect(screen.getByText('natija: RETAIL')).toBeInTheDocument();
  });

  it("T12: operatorda almashtirgich yo'q va X-Segment yuborilmaydi", async () => {
    const { user, headers } = setup({ user: makeUser({ name: 'Operator Ali' }) });
    expect(await screen.findByText('natija: yoq')).toBeInTheDocument();
    expect(headers).toEqual([null]);
    expect(getCurrentSegment()).toBeUndefined();
    await openUserMenu(user, 'Operator Ali');
    expect(screen.queryByRole('group', { name: 'Savdo turi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Optom' })).not.toBeInTheDocument();
  });

  it("T12: company.segments da WHOLESALE o'chiq — almashtirgich yo'q, doim RETAIL", async () => {
    storage.set('segment', 'WHOLESALE');
    server.use(...createSettingsHandlers(makeCompanySettings({ 'company.segments': ['RETAIL'] })));
    const admin = makeAdmin({ name: 'Admin Vali' });
    const r = renderRoutes([{ element: <Shell />, children: [{ path: 'x', element: <p>x</p> }] }], {
      route: '/x',
      user: admin,
      segment: 'WHOLESALE',
    });
    await screen.findByText('Test kompaniya');
    await waitFor(() => expect(getCurrentSegment()).toBe('RETAIL'));
    await r.user.click(screen.getByRole('button', { name: 'Admin Vali' }));
    expect(screen.queryByRole('group', { name: 'Savdo turi' })).not.toBeInTheDocument();
  });

  it('F.9.5.3: segment almashsa `:id` sahifa `listPath` ga qaytadi', async () => {
    const admin = makeAdmin({ name: 'Admin Sora' });
    const { user, router } = renderRoutes(
      [
        {
          element: <Shell />,
          children: [
            { path: 'items', element: <p>ro'yxat</p> },
            { path: 'items/:id', element: <p>karta</p>, handle: { listPath: '/items' } },
          ],
        },
      ],
      { route: '/items/42', user: admin },
    );
    expect(await screen.findByText('karta')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Admin Sora' }));
    await user.click(screen.getByRole('button', { name: 'Optom' }));
    expect(await screen.findByText("ro'yxat")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/items');
  });

  it("F.9.5.3 poygasi: ro'yxatga qaytguncha `:id` sahifa YANGI segment bilan chizilmaydi (so'rov ketmaydi)", async () => {
    const seen: string[] = [];
    function Card(): ReactNode {
      const segment = useSegment();
      seen.push(segment);
      return <p>karta {segment}</p>;
    }
    let releaseList!: () => void;
    const listReady = new Promise<void>((r) => (releaseList = r));
    const admin = makeAdmin({ name: 'Admin Poyga' });
    const { user, router } = renderRoutes(
      [
        {
          element: <Shell />,
          children: [
            {
              path: 'items',
              // Sekin chunk: yo'naltirish shu yuklanguncha tugamaydi.
              lazy: async () => {
                await listReady;
                return { Component: () => <p>ro'yxat</p> };
              },
            },
            { path: 'items/:id', element: <Card />, handle: { listPath: '/items' } },
          ],
        },
      ],
      { route: '/items/42', user: admin },
    );
    expect(await screen.findByText('karta RETAIL')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Admin Poyga' }));
    await user.click(screen.getByRole('button', { name: 'Optom' }));
    await waitFor(() => expect(screen.queryByText(/^karta/)).not.toBeInTheDocument());
    releaseList();
    expect(await screen.findByText("ro'yxat")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/items');
    expect(seen).not.toContain('WHOLESALE');
  });

  it('«shu sahifada qolish» istisnosi (keepRoute): karta yangi segmentda qoladi', async () => {
    function Card(): ReactNode {
      return <p>karta {useSegment()}</p>;
    }
    const admin = makeAdmin({ name: 'Admin Qol' });
    const { user, router } = renderRoutes(
      [
        {
          element: <Shell />,
          children: [
            { path: 'items', element: <p>ro'yxat</p> },
            { path: 'items/:id', element: <Card />, handle: { listPath: '/items' } },
          ],
        },
      ],
      { route: '/items/42', user: admin },
    );
    expect(await screen.findByText('karta RETAIL')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Admin Qol' }));
    keepRouteOnNextSegmentSwitch();
    await user.click(screen.getByRole('button', { name: 'Optom' }));
    expect(await screen.findByText('karta WHOLESALE')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/items/42');
  });
});
