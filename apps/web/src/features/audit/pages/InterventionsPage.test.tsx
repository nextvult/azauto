import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Shell } from '@/app/layout/Shell';
import { formatDate } from '@/lib/format';
import { uuid } from '@/lib/uuid';
import {
  API,
  apiErrorOf,
  createSettingsHandlers,
  http,
  HttpResponse,
  makeCompanySettings,
  makeUser,
  server,
  triggerIntersection,
} from '@/test';
import { renderRoutes, renderWithProviders } from '@/test/renderWithProviders';
import type { InterventionEntry } from '../interventions';
import { auditRoutes } from '../routes';
import { makeIntervention } from '../testUtils';
import InterventionsPage from './InterventionsPage';

const ROUTE = '/settings/interventions';
const PERMS = ['interventions.read', 'users.readBasic'] as const;

const ALIBEK = { id: uuid(), name: 'Alibek Karimov', isActive: true };
const DILYA = { id: uuid(), name: 'Dilya Saidova', isActive: true };

type Page = { items: InterventionEntry[]; nextCursor: string | null };

function mockInterventions(handler: (url: URL) => Page) {
  const seen: URL[] = [];
  server.use(
    http.get(`${API}/interventions`, ({ request }) => {
      const url = new URL(request.url);
      seen.push(url);
      return HttpResponse.json(handler(url));
    }),
    http.get(`${API}/users`, () => HttpResponse.json({ items: [ALIBEK, DILYA], nextCursor: null })),
  );
  return seen;
}

function setup(route = ROUTE, permissions: readonly string[] = PERMS) {
  return renderWithProviders(<InterventionsPage />, {
    route,
    path: ROUTE,
    permissions: [...permissions] as never,
  });
}

const rowOf = async (text: string) =>
  (await screen.findByText(text, { selector: 'td, td *' })).closest('tr')!;

describe('InterventionsPage (Aralashuvlar jurnali, TZ 2.8.7)', () => {
  it("qator: vaqt kompaniya zonasida, xodim, harakat, mijoz havolasi, mas'ul, sabab+izoh, matn va xabarlar soni", async () => {
    server.use(
      createSettingsHandlers(makeCompanySettings({ 'company.timezone': 'Asia/Tokyo' }))[0]!,
    );
    const entry = makeIntervention({
      createdAt: '2026-12-01T20:30:00.000Z',
      user: { id: ALIBEK.id, name: 'Alibek Karimov' },
      owner: { id: DILYA.id, name: 'Dilya Saidova' },
      client: { id: 'c-1', name: 'Jasur Toshmatov', number: 282 },
      reasonCode: 'OTHER',
      comment: 'Mijoz shoshilyapti',
      firstText: 'Assalomu alaykum',
      messageCount: 3,
    });
    const seen = mockInterventions(() => ({ items: [entry], nextCursor: null }));
    setup();

    const row = await rowOf('Assalomu alaykum');
    expect(within(row).getByText('Alibek Karimov')).toBeInTheDocument();
    expect(within(row).getByText('Dilya Saidova')).toBeInTheDocument();
    expect(within(row).getByText('Yozdi')).toBeInTheDocument();
    expect(
      within(row).getByRole('link', { name: '«Jasur Toshmatov» mijoz kartasini ochish' }),
    ).toHaveAttribute('href', '/clients/c-1');
    expect(within(row).getByText('№ 282')).toBeInTheDocument();
    expect(within(row).getByText('Boshqa sabab')).toBeInTheDocument();
    expect(within(row).getByText('Mijoz shoshilyapti')).toBeInTheDocument();
    expect(within(row).getByText('Shu kuni 3 ta xabar')).toBeInTheDocument();
    const expected = formatDate(entry.createdAt, {
      locale: 'uz',
      timeZone: 'Asia/Tokyo',
      style: 'datetime',
    });
    expect(expected).toContain('05:30');
    expect(within(row).getByText(expected)).toBeInTheDocument();
    expect(seen[0]!.searchParams.get('limit')).toBe('50');
  });

  it("qo'ng'iroq davomiyligi, berilmagan sabab, noma'lum sabab kodi va boshqa bo'lim mijozi", async () => {
    mockInterventions(() => ({
      items: [
        makeIntervention({
          kind: 'CALL',
          reasonCode: null,
          firstText: null,
          messageCount: 0,
          callDurationSec: 125,
          client: { id: 'c-2', name: 'Qo‘ng‘iroqchi', number: 5 },
        }),
        makeIntervention({
          reasonCode: 'FUTURE_CODE',
          firstText: 'Boshqa bo‘lim xabari',
          client: { id: 'c-3', name: null, number: null },
        }),
      ],
      nextCursor: null,
    }));
    setup();

    const call = await rowOf("Qo'ng'iroq: 2:05");
    expect(within(call).getByText("Qo'ng'iroq")).toBeInTheDocument();
    expect(within(call).getByText('Sabab hali berilmagan')).toBeInTheDocument();

    const other = await rowOf('Boshqa bo‘lim xabari');
    expect(within(other).getByText('FUTURE_CODE')).toBeInTheDocument();
    expect(within(other).getByText("Boshqa bo'lim yoki o'chirilgan mijoz")).toBeInTheDocument();
    expect(within(other).queryByRole('link')).not.toBeInTheDocument();
  });

  it("URL'dagi filtrlar so'rovga tushadi (sana kompaniya zonasida); noto'g'rilari tashlanadi", async () => {
    const seen = mockInterventions(() => ({ items: [makeIntervention()], nextCursor: null }));
    setup(`${ROUTE}?userId=${ALIBEK.id}&ownerId=bad&kind=CALL&from=2026-12-03&to=2026-13-40`);
    await rowOf('Salom, buyurtmangiz tayyor');
    const q = seen.at(-1)!.searchParams;
    expect(q.get('userId')).toBe(ALIBEK.id);
    expect(q.has('ownerId')).toBe(false);
    expect(q.get('kind')).toBe('CALL');
    expect(q.get('from')).toBe('2026-12-02T19:00:00.000Z');
    expect(q.has('to')).toBe(false);
    expect(await screen.findByLabelText('Xodim')).toHaveValue(ALIBEK.id);
    expect(screen.getByLabelText('Harakat')).toHaveValue('CALL');
  });

  it("filtr o'zgarsa URL va so'rov yangilanadi; tozalash hammasini olib tashlaydi", async () => {
    const seen = mockInterventions(() => ({ items: [makeIntervention()], nextCursor: null }));
    const { user, router } = setup();
    await rowOf('Salom, buyurtmangiz tayyor');
    await waitFor(() => expect(screen.getByLabelText("Mas'ul")).toBeEnabled());
    await user.selectOptions(screen.getByLabelText("Mas'ul"), DILYA.id);
    await waitFor(() => expect(router.state.location.search).toContain(`ownerId=${DILYA.id}`));
    await waitFor(() => expect(seen.at(-1)!.searchParams.get('ownerId')).toBe(DILYA.id));
    await user.type(screen.getByLabelText('Sanagacha'), '2026-12-05');
    await waitFor(() => expect(router.state.location.search).toContain('to=2026-12-05'));
    await waitFor(() =>
      expect(seen.at(-1)!.searchParams.get('to')).toBe('2026-12-05T18:59:59.999Z'),
    );
    await user.click(screen.getByRole('button', { name: 'Filtrlarni tozalash' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    // Filtrsiz ro'yxat keshda (staleTime): qayta so'rov shart emas, tanlovlar bo'shaydi.
    expect(screen.getByLabelText("Mas'ul")).toHaveValue('');
    expect(screen.getByLabelText('Sanagacha')).toHaveValue('');
  });

  it('keyingi sahifa nextCursor bilan olinadi (tugma va sentinel)', async () => {
    const first = makeIntervention({ firstText: 'Birinchi' });
    const second = makeIntervention({ firstText: 'Ikkinchi' });
    const third = makeIntervention({ firstText: 'Uchinchi' });
    const seen = mockInterventions((url) => {
      const cursor = url.searchParams.get('cursor');
      if (!cursor) return { items: [first], nextCursor: 'cur-1' };
      if (cursor === 'cur-1') return { items: [second], nextCursor: 'cur-2' };
      return { items: [third], nextCursor: null };
    });
    const { user } = setup();
    await rowOf('Birinchi');
    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await rowOf('Ikkinchi');
    triggerIntersection(screen.getByRole('button', { name: 'Yana yuklash' }).parentElement!, true);
    await rowOf('Uchinchi');
    expect(seen.map((u) => u.searchParams.get('cursor'))).toEqual([null, 'cur-1', 'cur-2']);
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
  });

  it("bo'sh holat; filtr bilan bo'sh bo'lsa tozalash tugmasi", async () => {
    mockInterventions(() => ({ items: [], nextCursor: null }));
    const { unmount } = setup();
    expect(await screen.findByText("Hozircha aralashuv yo'q")).toBeInTheDocument();
    unmount();
    setup(`${ROUTE}?kind=MESSAGE`);
    expect(await screen.findByText("Bu filtrlar bo'yicha yozuv topilmadi")).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Filtrlarni tozalash' }).length).toBeGreaterThan(
      0,
    );
  });

  it('server xatosi: xato holati va qayta urinish', async () => {
    let fail = true;
    server.use(
      http.get(`${API}/interventions`, () =>
        fail
          ? apiErrorOf('INTERNAL')
          : HttpResponse.json({
              items: [makeIntervention({ firstText: 'Tiklandi' })],
              nextCursor: null,
            }),
      ),
      http.get(`${API}/users`, () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    const { user } = setup();
    const retry = await screen.findByRole('button', { name: /Qayta urinish/ });
    fail = false;
    await user.click(retry);
    await rowOf('Tiklandi');
  });

  it("`interventions.read` yo'q xodim sahifani ocholmaydi (403), so'rov ketmaydi", async () => {
    let calls = 0;
    server.use(
      http.get(`${API}/interventions`, () => {
        calls += 1;
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );
    renderRoutes([{ element: <Shell />, children: auditRoutes }], {
      route: ROUTE,
      user: makeUser(),
      permissions: ['audit.read'],
    });
    expect(
      await screen.findByText("Ruxsat yo'q", { selector: 'h1, h2, p, div' }),
    ).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('`interventions.read` bor xodim marshrut orqali sahifani ochadi', async () => {
    mockInterventions(() => ({
      items: [makeIntervention({ firstText: 'Marshrut' })],
      nextCursor: null,
    }));
    renderRoutes([{ element: <Shell />, children: auditRoutes }], {
      route: ROUTE,
      user: makeUser(),
      permissions: ['interventions.read'],
    });
    await rowOf('Marshrut');
    // `users.*` ruxsati yo'q: xodim/mas'ul filtrlari ko'rinmaydi.
    expect(screen.queryByLabelText('Xodim')).not.toBeInTheDocument();
  });
});
