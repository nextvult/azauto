import type { CustomFieldsPutBody, Permission } from '@azauto/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Shell } from '@/app/layout/Shell';
import {
  API,
  apiError,
  apiErrorOf,
  createAuthHandlers,
  createCustomFieldsHandlers,
  createSettingsHandlers,
  http,
  HttpResponse,
  makeCompanySettings,
  makeCustomField,
  makeUser,
  server,
} from '@/test';
import { renderRoutes, renderWithProviders } from '@/test/renderWithProviders';
import { customFieldsRoutes } from '../routes';
import CustomFieldsPage from './CustomFieldsPage';

const ROUTE = '/settings/custom-fields';

function setup(permissions: Permission[] = ['settings.manage']) {
  const user = makeUser({ permissions });
  server.use(...createAuthHandlers(user));
  return renderWithProviders(<CustomFieldsPage />, { route: ROUTE, path: ROUTE, user });
}

/** Ikkala segment yoqilgan kompaniya (segment tanlovi ko'rinadi). */
function bothSegments() {
  server.use(
    ...createSettingsHandlers(makeCompanySettings({ 'company.segments': ['RETAIL', 'WHOLESALE'] })),
  );
}

/** GET so'rovlar sanog'i + PUT tanalari. */
function mockApi(
  items: ReturnType<typeof makeCustomField>[],
  reply: (body: CustomFieldsPutBody) => Response = (b) =>
    HttpResponse.json({
      items: b.fields.map((f, i) =>
        makeCustomField({
          ...f,
          id: f.id ?? crypto.randomUUID(),
          position: i,
          options: f.options ?? [],
        }),
      ),
    }),
) {
  const state = { gets: 0, bodies: [] as CustomFieldsPutBody[] };
  server.use(
    http.get(`${API}/custom-fields`, () => {
      state.gets += 1;
      return HttpResponse.json({ items });
    }),
    http.put(`${API}/custom-fields`, async ({ request }) => {
      const body = (await request.json()) as CustomFieldsPutBody;
      state.bodies.push(body);
      return reply(body);
    }),
  );
  return state;
}

const group = (name: string) => screen.getByRole('group', { name });

describe('CustomFieldsPage', () => {
  it("ro'yxat tartib bo'yicha; namuna joriy segment maydonlarini ko'rsatadi", async () => {
    bothSegments();
    mockApi([
      makeCustomField({ name: 'Optom INN', segment: 'WHOLESALE', position: 2 }),
      makeCustomField({ name: 'VIN', segment: null, position: 1 }),
    ]);
    setup();
    expect(await screen.findByRole('group', { name: 'Maydon 1' })).toBeInTheDocument();
    expect(within(group('Maydon 1')).getByLabelText('Nomi')).toHaveValue('VIN');
    expect(within(group('Maydon 2')).getByLabelText('Nomi')).toHaveValue('Optom INN');
    expect(within(group('Maydon 2')).getByLabelText("Bo'lim")).toHaveValue('WHOLESALE');
    const preview = screen.getByRole('region', { name: "Kartada shunday ko'rinadi" });
    expect(within(preview).getByText('VIN')).toBeInTheDocument();
    expect(within(preview).queryByText('Optom INN')).toBeNull();
    // Saqlanmagan o'zgarish yo'q — tugma o'chiq.
    expect(screen.queryByRole('button', { name: 'Saqlash' })).not.toBeInTheDocument();
  });

  it("bitta segmentli kompaniyada bo'lim tanlovi yo'q", async () => {
    server.use(...createSettingsHandlers(makeCompanySettings({ 'company.segments': ['RETAIL'] })));
    mockApi([makeCustomField({ name: 'VIN' })]);
    setup();
    await screen.findByRole('group', { name: 'Maydon 1' });
    expect(within(group('Maydon 1')).queryByLabelText("Bo'lim")).toBeNull();
  });

  it("qo'shish, variantlar (vergul va Enter), tartib, saqlash: PUT tanasi va kesh bekor", async () => {
    bothSegments();
    const vin = makeCustomField({ name: 'VIN', position: 1 });
    const state = mockApi([vin]);
    const { user } = setup();
    await screen.findByRole('group', { name: 'Maydon 1' });
    const getsBefore = state.gets;

    await user.click(screen.getByRole('button', { name: "Maydon qo'shish" }));
    const row = group('Maydon 2');
    // E-08: fokus yangi qatorning nomiga o'tadi
    expect(within(row).getByLabelText('Nomi')).toHaveFocus();
    await user.type(within(row).getByLabelText('Nomi'), 'Mashina turi');
    await user.selectOptions(within(row).getByLabelText('Turi'), 'SELECT');
    await user.selectOptions(within(row).getByLabelText("Bo'lim"), 'RETAIL');
    const opts = within(row).getByLabelText(/Variantlar/);
    await user.type(opts, 'Sedan, Krossover,');
    await user.type(opts, 'Sedan{Enter}'); // takror — qo'shilmaydi
    await user.type(opts, 'Pikap{Enter}');
    expect(
      within(within(row).getByRole('list', { name: "Qo'shilgan variantlar" })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(3);
    await user.click(
      within(row).getByRole('button', {
        name: "«Mashina turi» maydonidagi «Krossover» variantini o'chirish",
      }),
    );
    // Tez qo'shish g'oyasi va nomsiz qator (tanadan tashlanadi).
    await user.click(screen.getByRole('button', { name: "Tug'ilgan kun" }));
    await user.click(screen.getByRole('button', { name: "Maydon qo'shish" }));
    // 2-maydonni birinchi o'ringa.
    await user.click(screen.getByRole('button', { name: '2-maydonni yuqoriga' }));
    expect(screen.getByText("Saqlanmagan o'zgarishlar bor")).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(state.bodies).toHaveLength(1));
    expect(state.bodies[0]).toEqual({
      fields: [
        { segment: 'RETAIL', name: 'Mashina turi', type: 'SELECT', options: ['Sedan', 'Pikap'] },
        { id: vin.id, segment: null, name: 'VIN', type: 'TEXT' },
        { segment: null, name: "Tug'ilgan kun", type: 'DATE' },
      ],
    });
    expect(await screen.findByText('Mijoz maydonlari saqlandi')).toBeInTheDocument();
    // `customFieldKeys.all` bekor qilindi → qayta so'raldi.
    await waitFor(() => expect(state.gets).toBeGreaterThan(getsBefore));
  });

  it('validatsiya: variantsiz «Tanlash» yuborilmaydi', async () => {
    const state = mockApi([]);
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: "Maydon qo'shish" }));
    const row = group('Maydon 1');
    await user.type(within(row).getByLabelText('Nomi'), 'Rang');
    await user.selectOptions(within(row).getByLabelText('Turi'), 'SELECT');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Belgilangan maydonlarni tekshiring.')).toBeVisible();
    expect(within(row).getByLabelText(/Variantlar/)).toHaveAccessibleDescription(
      /Kamida bitta variant qo'shing/,
    );
    expect(state.bodies).toHaveLength(0);
  });

  it("server VALIDATION_ERROR (fields.N.options) — nomli qatorlar indeksi bo'yicha; 500 — banner", async () => {
    let fail: 'validation' | 'internal' = 'validation';
    const state = mockApi([], () =>
      fail === 'validation'
        ? apiErrorOf('VALIDATION_ERROR', { fields: { 'fields.0.options': ['DUPLICATE'] } })
        : apiError(500, 'INTERNAL'),
    );
    const { user } = setup();
    // Nomsiz qator birinchi: backend indeksi uni hisobga olmaydi.
    await user.click(await screen.findByRole('button', { name: "Maydon qo'shish" }));
    await user.click(screen.getByRole('button', { name: "Maydon qo'shish" }));
    const row = group('Maydon 2');
    await user.type(within(row).getByLabelText('Nomi'), 'Rang');
    await user.selectOptions(within(row).getByLabelText('Turi'), 'SELECT');
    await user.type(within(row).getByLabelText(/Variantlar/), 'Qizil{Enter}');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(within(row).getByLabelText(/Variantlar/)).toHaveAccessibleDescription(
        /Server bu qiymatni qabul qilmadi/,
      ),
    );
    expect(state.bodies[0]!.fields).toHaveLength(1);

    fail = 'internal';
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Kutilmagan xato', { exact: false })).toBeVisible();
  });

  it("saqlangan maydonni o'chirish tasdiq bilan; yangi qator tasdiqsiz", async () => {
    const vin = makeCustomField({ name: 'VIN', position: 1 });
    const year = makeCustomField({ name: 'Yil', type: 'NUMBER', position: 2 });
    const state = mockApi([vin, year]);
    const { user } = setup();
    await screen.findByRole('group', { name: 'Maydon 2' });

    await user.click(screen.getByRole('button', { name: "1-maydonni o'chirish" }));
    const dialog = await screen.findByRole('dialog', { name: "Maydonni o'chirish" });
    expect(within(dialog).getByText(/«VIN» maydoni o'chirilsinmi\?/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    expect(screen.getAllByRole('group', { name: /^Maydon \d$/ })).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: "1-maydonni o'chirish" }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: "O'chirish" }),
    );
    await user.click(screen.getByRole('button', { name: "Maydon qo'shish" }));
    await user.click(screen.getByRole('button', { name: "2-maydonni o'chirish" }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(state.bodies).toEqual([
        { fields: [{ id: year.id, segment: null, name: 'Yil', type: 'NUMBER' }] },
      ]),
    );
  });

  it('yuklash xatosi — qayta urinish', async () => {
    let fail = true;
    server.use(
      http.get(`${API}/custom-fields`, () =>
        fail ? apiError(500, 'INTERNAL') : HttpResponse.json({ items: [] }),
      ),
    );
    const { user } = setup();
    expect(await screen.findByText('Kutilmagan xato', { exact: false })).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByText("Hozircha qo'shimcha maydon yo'q.")).toBeInTheDocument();
  });

  it("settings.manage yo'q xodim sahifani ocholmaydi (403), PUT tugmasi yo'q", async () => {
    server.use(...createCustomFieldsHandlers([]));
    renderRoutes([{ element: <Shell />, children: customFieldsRoutes }], {
      route: ROUTE,
      user: makeUser(),
      permissions: [],
    });
    expect(
      await screen.findByText("Ruxsat yo'q", { selector: 'h1, h2, p, div' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Saqlash' })).toBeNull();
  });

  it('settings.manage bor xodim marshrut orqali ochadi', async () => {
    const user = makeUser({ permissions: ['settings.manage'] });
    server.use(
      ...createAuthHandlers(user),
      ...createCustomFieldsHandlers([makeCustomField({ name: 'VIN' })]),
    );
    renderRoutes([{ element: <Shell />, children: customFieldsRoutes }], { route: ROUTE, user });
    expect(await screen.findByRole('group', { name: 'Maydon 1' })).toBeInTheDocument();
  });
});
