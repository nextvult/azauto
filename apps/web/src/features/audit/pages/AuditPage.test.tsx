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
import { auditRoutes } from '../routes';
import { makeAuditEntry } from '../testUtils';
import type { AuditEntry } from '../types';
import AuditPage from './AuditPage';

const ROUTE = '/settings/audit';
const PERMS = ['audit.read', 'users.readBasic'] as const;

const ALIBEK = { id: uuid(), name: 'Alibek Karimov', isActive: true };
const DILYA = { id: uuid(), name: 'Dilya Saidova', isActive: true };

type Seen = URL[];

/** Harakat nomi filtr `<option>` laridada ham bor: faqat jadval katagi. */
const cell = (text: string) => screen.findByText(text, { selector: 'td' });

function mockAudit(handler: (url: URL) => { items: AuditEntry[]; nextCursor: string | null }) {
  const seen: Seen = [];
  server.use(
    http.get(`${API}/audit`, ({ request }) => {
      const url = new URL(request.url);
      seen.push(url);
      return HttpResponse.json(handler(url));
    }),
    http.get(`${API}/users`, () => HttpResponse.json({ items: [ALIBEK, DILYA], nextCursor: null })),
  );
  return seen;
}

function setup(route = ROUTE, permissions: readonly string[] = PERMS) {
  return renderWithProviders(<AuditPage />, {
    route,
    path: ROUTE,
    permissions: [...permissions] as never,
  });
}

describe('AuditPage', () => {
  it("ro'yxat chiziladi: vaqt kompaniya zonasida, xodim ismi, harakat va obyekt tarjimasi", async () => {
    server.use(
      createSettingsHandlers(makeCompanySettings({ 'company.timezone': 'Asia/Tokyo' }))[0]!,
    );
    const entry = makeAuditEntry({
      actorId: ALIBEK.id,
      action: 'user.create',
      entityType: 'User',
      entityId: 'u-1',
      createdAt: '2026-12-01T20:30:00.000Z',
    });
    const seen = mockAudit(() => ({ items: [entry], nextCursor: null }));
    setup();

    const row = (await cell("Xodim qo'shdi")).closest('tr')!;
    expect(await within(row).findByText('Alibek Karimov')).toBeInTheDocument();
    expect(within(row).getByText('Xodim')).toBeInTheDocument();
    expect(within(row).getByText('u-1')).toBeInTheDocument();
    const expected = formatDate(entry.createdAt, {
      locale: 'uz',
      timeZone: 'Asia/Tokyo',
      style: 'datetime',
    });
    expect(expected).toContain('05:30');
    expect(within(row).getByText(expected)).toBeInTheDocument();
    expect(seen[0]!.searchParams.get('limit')).toBe('50');
    expect(seen[0]!.searchParams.get('cursor')).toBeNull();
  });

  it('keyingi sahifa nextCursor bilan olinadi (tugma va sentinel)', async () => {
    const first = makeAuditEntry({ action: 'auth.login' });
    const second = makeAuditEntry({ action: 'auth.logout' });
    const third = makeAuditEntry({ action: 'setting.reset' });
    const seen = mockAudit((url) => {
      const cursor = url.searchParams.get('cursor');
      if (!cursor) return { items: [first], nextCursor: 'cur-1' };
      if (cursor === 'cur-1') return { items: [second], nextCursor: 'cur-2' };
      return { items: [third], nextCursor: null };
    });
    const { user } = setup();

    expect(await cell('Tizimga kirdi')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    expect(await cell('Tizimdan chiqdi')).toBeInTheDocument();
    expect(seen[1]!.searchParams.get('cursor')).toBe('cur-1');

    // pastga yetganda avtomatik
    triggerIntersection(screen.getByRole('button', { name: 'Yana yuklash' }).parentElement!, true);
    expect(await cell('Sozlamani standart qiymatga qaytardi')).toBeInTheDocument();
    expect(seen[2]!.searchParams.get('cursor')).toBe('cur-2');
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
  });

  it("filtr o'zgarsa so'rov yangi parametr bilan boshidan ketadi va URL yangilanadi", async () => {
    const seen = mockAudit((url) =>
      url.searchParams.get('action')
        ? { items: [makeAuditEntry({ action: 'user.delete' })], nextCursor: null }
        : { items: [makeAuditEntry({ action: 'auth.login' })], nextCursor: 'cur-1' },
    );
    const { user, router } = setup();
    await cell('Tizimga kirdi');

    await user.selectOptions(screen.getByLabelText('Harakat'), 'user.delete');
    expect(await cell("Xodimni o'chirdi")).toBeInTheDocument();
    const last = seen.at(-1)!;
    expect(last.searchParams.get('action')).toBe('user.delete');
    expect(last.searchParams.get('cursor')).toBeNull();
    expect(router.state.location.search).toBe('?action=user.delete');

    // xodim filtri
    await user.selectOptions(screen.getByLabelText('Xodim'), DILYA.id);
    await waitFor(() => expect(seen.at(-1)!.searchParams.get('actorId')).toBe(DILYA.id));
    expect(router.state.location.search).toContain(`actorId=${DILYA.id}`);
  });

  it("URL'dagi filtr boshlang'ich holatga tushadi (sana kompaniya zonasida)", async () => {
    const seen = mockAudit(() => ({ items: [makeAuditEntry()], nextCursor: null }));
    setup(
      `${ROUTE}?actorId=${ALIBEK.id}&action=setting.update&entityType=Setting&entityId=company&from=2026-12-01&to=2026-12-02`,
    );
    await screen.findByText("Sozlamani o'zgartirdi", { selector: 'td' });

    const p = seen[0]!.searchParams;
    expect(p.get('actorId')).toBe(ALIBEK.id);
    expect(p.get('action')).toBe('setting.update');
    expect(p.get('entityType')).toBe('Setting');
    expect(p.get('entityId')).toBe('company');
    expect(p.get('from')).toBe('2026-11-30T19:00:00.000Z'); // Asia/Tashkent (standart zona)
    expect(p.get('to')).toBe('2026-12-02T18:59:59.999Z');
    expect(screen.getByLabelText('Harakat')).toHaveValue('setting.update');
    expect(screen.getByLabelText('Obyekt turi')).toHaveValue('Setting');
    expect(screen.getByLabelText('Obyekt ID')).toHaveValue('company');
    expect(screen.getByLabelText('Sanadan')).toHaveValue('2026-12-01');
    expect(screen.getByLabelText('Sanagacha')).toHaveValue('2026-12-02');
    await waitFor(() => expect(screen.getByLabelText('Xodim')).toHaveValue(ALIBEK.id));
  });

  it("obyekt ID kiritilganda biroz kutib URL va so'rov yangilanadi; tozalash hammasini olib tashlaydi", async () => {
    const seen = mockAudit(() => ({ items: [makeAuditEntry()], nextCursor: null }));
    const { user, router } = setup();
    await screen.findByText("Sozlamani o'zgartirdi", { selector: 'td' });

    await user.type(screen.getByLabelText('Obyekt ID'), 'abc');
    await waitFor(() => expect(router.state.location.search).toBe('?entityId=abc'));
    await waitFor(() => expect(seen.at(-1)!.searchParams.get('entityId')).toBe('abc'));

    await user.click(screen.getByRole('button', { name: 'Filtrlarni tozalash' }));
    expect(router.state.location.search).toBe('');
    expect(screen.getByLabelText('Obyekt ID')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Filtrlarni tozalash' })).not.toBeInTheDocument();
  });

  it("bo'sh holat; filtr bilan bo'sh bo'lsa tozalash tugmasi", async () => {
    mockAudit(() => ({ items: [], nextCursor: null }));
    const { unmount } = setup();
    expect(await screen.findByText("Jurnal hozircha bo'sh")).toBeInTheDocument();
    unmount();

    setup(`${ROUTE}?action=user.create`);
    expect(await screen.findByText("Bu filtrlar bo'yicha yozuv topilmadi")).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Filtrlarni tozalash' })).toHaveLength(2);
  });

  it('server 403 va 500 xatosi: xato holati va qayta urinish', async () => {
    let fail = true;
    server.use(
      http.get(`${API}/audit`, () =>
        fail
          ? apiErrorOf('FORBIDDEN')
          : HttpResponse.json({
              items: [makeAuditEntry({ action: 'auth.login' })],
              nextCursor: null,
            }),
      ),
      http.get(`${API}/users`, () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    const { user } = setup();
    const alert = await screen.findByRole('alert');
    expect(alert).toBeInTheDocument();
    fail = false;
    await user.click(within(alert).getByRole('button', { name: 'Qayta urinish' }));
    expect(await cell('Tizimga kirdi')).toBeInTheDocument();
  });

  it("yuklanayotganda jadval skeleti ko'rinadi (spinner emas)", async () => {
    server.use(
      http.get(`${API}/audit`, async () => {
        await new Promise((r) => setTimeout(r, 50));
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
      http.get(`${API}/users`, () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    setup();
    const skeleton = await screen.findByRole('status', { name: 'Jurnal yuklanmoqda…' });
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(await screen.findByText("Jurnal hozircha bo'sh")).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Jurnal yuklanmoqda…' })).not.toBeInTheDocument();
  });

  it("noma'lum harakat/obyekt kodi xom ko'rsatiladi, actorId yo'q xodim va tizim yozuvi", async () => {
    mockAudit(() => ({
      items: [
        makeAuditEntry({ action: 'deal.merge_future', entityType: 'Deal', actorId: uuid() }),
        makeAuditEntry({ action: 'auth.login_failed', entityType: 'User', actorId: null }),
      ],
      nextCursor: null,
    }));
    setup();
    expect(await screen.findByText('deal.merge_future')).toBeInTheDocument();
    expect(screen.getByText('Deal')).toBeInTheDocument();
    expect(screen.getByText("Noma'lum xodim")).toBeInTheDocument();
    expect(screen.getByText('Tizim yoki kirmagan foydalanuvchi')).toBeInTheDocument();
    expect(
      screen.getByText('Kirish urinishi muvaffaqiyatsiz', { selector: 'td' }),
    ).toBeInTheDocument();
  });

  it("tafsilot ochiladi: eski → yangi qiymat, IP va so'rov raqami", async () => {
    mockAudit(() => ({
      items: [
        makeAuditEntry({
          action: 'user.update',
          entityType: 'User',
          before: { name: 'Eski ism', isActive: true, passwordHash: "[o'zgardi]" },
          after: { name: 'Yangi ism', isActive: false, passwordHash: "[o'zgardi]" },
          ip: '10.0.0.5',
          requestId: 'req-77',
        }),
        makeAuditEntry({ action: 'auth.logout', entityType: 'Session' }),
      ],
      nextCursor: null,
    }));
    const { user } = setup();
    await cell("Xodim ma'lumotini o'zgartirdi");

    // tafsilot yo'q yozuvda tugma ham yo'q
    expect(screen.getAllByRole('button', { name: /Tafsilotni ko'rsatish/ })).toHaveLength(1);
    expect(screen.queryByText('Eski ism')).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: "Tafsilotni ko'rsatish: Xodim ma'lumotini o'zgartirdi" }),
    );
    const table = await screen.findByRole('table', { name: "O'zgargan qiymatlar" });
    expect(within(table).getByText('Eski qiymat')).toBeInTheDocument();
    expect(within(table).getByText('Yangi qiymat')).toBeInTheDocument();
    expect(within(table).getByText('Eski ism')).toBeInTheDocument();
    expect(within(table).getByText('Yangi ism')).toBeInTheDocument();
    // E-04: maydon nomi va mantiqiy qiymat o'qiladigan ko'rinishda
    expect(within(table).getByText('Faol')).toBeInTheDocument();
    expect(within(table).getByText('Ha')).toBeInTheDocument();
    expect(within(table).getByText("Yo'q")).toBeInTheDocument();
    expect(screen.getByText('IP: 10.0.0.5')).toBeInTheDocument();
    expect(screen.getByText("So'rov raqami: req-77")).toBeInTheDocument();

    // Tafsilot — alohida oynada (Dialog), qator ichida emas
    const dialog = screen.getByRole('dialog', { name: "O'zgargan qiymatlar" });
    expect(within(dialog).getByRole('table', { name: "O'zgargan qiymatlar" })).toBe(table);
    await user.click(within(dialog).getAllByRole('button', { name: 'Yopish' }).at(-1)!);
    await waitFor(() => expect(screen.queryByText('Eski ism')).not.toBeInTheDocument());
  });

  it("yaratish yozuvida faqat yangi qiymat; ro'yxat elementlari nomi bilan", async () => {
    mockAudit(() => ({
      items: [
        makeAuditEntry({
          action: 'pipeline.update',
          entityType: 'PipelineStage',
          before: null,
          after: { stages: [{ id: 's1', nameUz: 'Yangi' }], count: 1, note: null },
        }),
      ],
      nextCursor: null,
    }));
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: /Tafsilotni ko'rsatish/ }));
    const table = await screen.findByRole('table', { name: "O'zgargan qiymatlar" });
    expect(within(table).queryByText('Eski qiymat')).not.toBeInTheDocument();
    expect(within(table).getByText('Qiymat')).toBeInTheDocument();
    expect(within(table).getByRole('listitem')).toHaveTextContent('Yangi');
    expect(within(table).getByText('1')).toBeInTheDocument();
  });

  it("E-04: ro'yxat o'zgarishi — qo'shildi / o'chirildi / maydon eski → yangi; obyekt nomi", async () => {
    mockAudit(() => ({
      items: [
        makeAuditEntry({
          action: 'pipeline.update',
          entityType: 'PipelineStage',
          entityId: 'RETAIL',
          before: {
            stages: [
              { id: 's1', nameUz: 'Yangi', color: '#111111', position: 0 },
              { id: 's2', nameUz: 'Eski', color: '#222222', position: 1 },
            ],
          },
          after: {
            stages: [
              { id: 's1', nameUz: 'Yangi', color: '#333333', position: 0 },
              { id: 's3', nameUz: 'Qo‘ng‘iroq', color: '#444444', position: 1 },
            ],
          },
        }),
      ],
      nextCursor: null,
    }));
    const { user } = setup();
    expect(await screen.findByText('Dona')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /Tafsilotni ko'rsatish/ }));
    const group = await screen.findByRole('region', { name: 'Bosqichlar' });
    const items = within(group)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(items).toEqual([
      "O'chirildi: Eski",
      'Yangi · Rang: #111111 → #333333',
      "Qo'shildi: Qo‘ng‘iroq",
    ]);
    expect(screen.queryByText(/"stages"/)).not.toBeVisible();
  });

  it('E-04: «Obyekt» ustunida sozlama kaliti nomi bilan', async () => {
    mockAudit(() => ({
      items: [makeAuditEntry({ entityType: 'Setting', entityId: 'clients.regions|GLOBAL' })],
      nextCursor: null,
    }));
    setup();
    expect(await screen.findByText('Viloyatlar')).toHaveAttribute(
      'title',
      'clients.regions|GLOBAL',
    );
  });

  it("users.readBasic ham users.read ham yo'q: xodim filtri ko'rinmaydi va /users so'ralmaydi", async () => {
    let usersCalls = 0;
    mockAudit(() => ({ items: [makeAuditEntry({ actorId: ALIBEK.id })], nextCursor: null }));
    server.use(
      http.get(`${API}/users`, () => {
        usersCalls += 1;
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );
    setup(ROUTE, ['audit.read']);
    await screen.findByText("Sozlamani o'zgartirdi", { selector: 'td' });
    expect(screen.queryByLabelText('Xodim')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Harakat')).toBeInTheDocument();
    expect(usersCalls).toBe(0);
  });

  it("audit.read yo'q xodim sahifani ocholmaydi (403 sahifa), so'rov ketmaydi", async () => {
    let calls = 0;
    server.use(
      http.get(`${API}/audit`, () => {
        calls += 1;
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );
    renderRoutes([{ element: <Shell />, children: auditRoutes }], {
      route: ROUTE,
      user: makeUser(),
      permissions: [],
    });
    expect(
      await screen.findByText("Ruxsat yo'q", { selector: 'h1, h2, p, div' }),
    ).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('audit.read bor xodim marshrut orqali sahifani ochadi', async () => {
    mockAudit(() => ({ items: [makeAuditEntry({ action: 'auth.login' })], nextCursor: null }));
    renderRoutes([{ element: <Shell />, children: auditRoutes }], {
      route: ROUTE,
      user: makeUser(),
      permissions: ['audit.read', 'users.readBasic'],
    });
    expect(await cell('Tizimga kirdi')).toBeInTheDocument();
  });
  it("sana oralig'i URL'ga yoziladi; URL'dagi noma'lum harakat va obyekt turi tanlovda xom turadi", async () => {
    const seen = mockAudit(() => ({ items: [makeAuditEntry()], nextCursor: null }));
    const { user, router } = setup(`${ROUTE}?action=x.future&entityType=Deal`);
    await cell("Sozlamani o'zgartirdi");
    expect(screen.getByLabelText('Harakat')).toHaveValue('x.future');
    expect(screen.getByLabelText('Obyekt turi')).toHaveValue('Deal');

    await user.type(screen.getByLabelText('Sanadan'), '2026-12-03');
    await user.type(screen.getByLabelText('Sanagacha'), '2026-12-05');
    await waitFor(() => expect(router.state.location.search).toContain('from=2026-12-03'));
    await waitFor(() => expect(router.state.location.search).toContain('to=2026-12-05'));
    await waitFor(() =>
      expect(seen.at(-1)!.searchParams.get('to')).toBe('2026-12-05T18:59:59.999Z'),
    );
  });

  it("xodimlar 100 tadan ko'p bo'lsa kursor bo'yicha hammasi olinadi", async () => {
    const calls: Array<string | null> = [];
    mockAudit(() => ({ items: [makeAuditEntry({ actorId: DILYA.id })], nextCursor: null }));
    server.use(
      http.get(`${API}/users`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        calls.push(cursor);
        return cursor
          ? HttpResponse.json({ items: [DILYA], nextCursor: null })
          : HttpResponse.json({ items: [ALIBEK], nextCursor: 'u-cur' });
      }),
    );
    setup();
    const row = (await cell("Sozlamani o'zgartirdi")).closest('tr')!;
    expect(await within(row).findByText('Dilya Saidova')).toBeInTheDocument();
    expect(calls).toEqual([null, 'u-cur']);
  });
});
