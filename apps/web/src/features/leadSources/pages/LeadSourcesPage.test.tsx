import {
  leadFormSchema,
  type LeadSourceCreateBody,
  type LeadSourcePatchBody,
  type Permission,
} from '@azauto/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Shell } from '@/app/layout/Shell';
import {
  API,
  apiError,
  apiErrorOf,
  createAuthHandlers,
  createCustomFieldsHandlers,
  createPipelineHandlers,
  http,
  HttpResponse,
  makeCustomField,
  makeStage,
  makeUser,
  server,
} from '@/test';
import { renderRoutes, renderWithProviders } from '@/test/renderWithProviders';
import { leadSourcesRoutes } from '../routes';
import { leadSourcesHandlers, makeLeadSource, makeOwner } from '../testing/factories';
import LeadSourcesPage from './LeadSourcesPage';

const ROUTE = '/settings/lead-sources';
const ADMIN_PERMS: Permission[] = ['settings.manage', 'settings.read', 'users.read'];

function setup(permissions: Permission[] = ADMIN_PERMS) {
  const user = makeUser({ permissions });
  // `/auth/me` ham shu xodimni qaytarsin: ruxsatlar boot so'rovidan keyin o'zgarmasin.
  server.use(...createAuthHandlers(user));
  return renderWithProviders(<LeadSourcesPage />, { route: ROUTE, path: ROUTE, user });
}

function captureBody<T>(method: 'post' | 'patch', path: string, reply: (body: T) => Response) {
  const bodies: T[] = [];
  server.use(
    http[method](`${API}${path}`, async ({ request }) => {
      const body = (await request.json()) as T;
      bodies.push(body);
      return reply(body);
    }),
  );
  return bodies;
}

const row = async (name: string) => (await screen.findByText(name)).closest('li')!;

describe('LeadSourcesPage', () => {
  it("ro'yxat: nomi, turi, arizalar soni, qayerga/kimga tushishi va holat", async () => {
    const stage = makeStage({ segment: 'RETAIL', nameUz: 'Qiziqdi' });
    const owner = makeOwner({ name: 'Ali Valiyev' });
    server.use(
      createPipelineHandlers({ RETAIL: [stage], WHOLESALE: [] })[0]!,
      ...leadSourcesHandlers(
        [
          makeLeadSource({ name: 'Sayt formasi', kind: 'SITE', submissionsCount: 7 }),
          makeLeadSource({
            name: 'OLX formasi',
            isActive: false,
            targetStage: stage.id,
            defaultOwnerId: owner.id,
          }),
          makeLeadSource({ name: 'Telegram', type: 'CHANNEL', channel: 'TELEGRAM', form: null }),
        ],
        [owner],
      ),
    );
    setup();

    const site = await row('Sayt formasi');
    expect(within(site).getByText('Forma · Sayt')).toBeInTheDocument();
    expect(within(site).getByText('7 ariza')).toBeInTheDocument();
    expect(
      within(site).getByText("Umumiy qoida bo'yicha · Taqsimot bo'yicha (avtomatik)"),
    ).toBeInTheDocument();
    expect(within(site).queryByText("To'xtatilgan")).toBeNull();

    const olx = await row('OLX formasi');
    expect(await within(olx).findByText('Qiziqdi · Ali Valiyev')).toBeInTheDocument();
    expect(within(olx).getByText("To'xtatilgan")).toBeInTheDocument();
    expect(within(olx).getByRole('button', { name: '«OLX formasi» ni yoqish' })).toBeVisible();

    // Kanal alohida bo'limda, havolasi yo'q.
    const channels = screen.getByRole('list', { name: 'Kanallar' });
    const tg = within(channels).getByText('Telegram').closest('li')!;
    expect(within(tg).queryByRole('button', { name: /havolasini nusxalash/ })).toBeNull();

    // Umumiy tumblerlar joriy segment qiymatlari bilan.
    expect(await screen.findByRole('checkbox', { name: 'Saralanmagan' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Dublikat nazorati' })).not.toBeChecked();
  });

  it("bo'sh ro'yxat va server xatosi (qayta urinish bilan)", async () => {
    let fail = true;
    server.use(...leadSourcesHandlers([]));
    server.use(
      http.get(`${API}/lead-sources`, () =>
        fail ? apiError(500, 'INTERNAL') : HttpResponse.json({ items: [] }),
      ),
    );
    const { user } = setup();
    expect(await screen.findByText('Kutilmagan xato', { exact: false })).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByText("Hozircha forma yo'q")).toBeInTheDocument();
  });

  it("konstruktor: yangi forma — savol qo'shish, tartib, majburiylik, mijoz maydoni; POST tanasi", async () => {
    const vin = makeCustomField({ name: 'VIN', segment: null });
    const wholesaleOnly = makeCustomField({ name: 'Optom maydon', segment: 'WHOLESALE' });
    server.use(...createCustomFieldsHandlers([vin, wholesaleOnly]), ...leadSourcesHandlers([]));
    const bodies = captureBody<LeadSourceCreateBody>('post', '/lead-sources', (b) =>
      HttpResponse.json(
        makeLeadSource({ name: b.name, form: b.form ? leadFormSchema.parse(b.form) : null }),
        { status: 201 },
      ),
    );
    const { user } = setup();

    await user.click(await screen.findByRole('button', { name: "Forma qo'shish" }));
    const dialog = await screen.findByRole('dialog', { name: 'Yangi forma' });
    // Standart forma (shared DEFAULT_LEAD_FORM): 3 savol.
    expect(within(dialog).getAllByRole('group', { name: /^Savol \d$/ })).toHaveLength(3);

    await user.type(within(dialog).getByLabelText(/Forma nomi/), 'Sayt');
    await user.selectOptions(within(dialog).getByLabelText('Qayerda ishlatiladi'), 'SITE');
    await user.click(within(dialog).getByRole('button', { name: "+ Savol qo'shish" }));
    const q4 = within(dialog).getByRole('group', { name: 'Savol 4' });
    await user.type(within(q4).getByLabelText(/Mijoz ko'radigan savol/), 'VIN kod');
    const mapTo = within(q4).getByLabelText("CRM'da qayerga yoziladi");
    // Faqat manba segmentiga tegishli mijoz maydonlari (null = ikkalasi).
    expect(within(mapTo).getByRole('option', { name: "Qo'shimcha: VIN" })).toBeInTheDocument();
    expect(within(mapTo).queryByRole('option', { name: "Qo'shimcha: Optom maydon" })).toBeNull();
    await user.selectOptions(mapTo, `custom:${vin.id}`);
    await user.click(within(q4).getByRole('checkbox', { name: 'Majburiy' }));
    // 4-savolni 3-o'ringa ko'tarish.
    await user.click(within(dialog).getByRole('button', { name: '4-savolni yuqoriga' }));
    // Oldindan ko'rish yangi savolni ko'rsatadi.
    expect(
      within(screen.getByRole('region', { name: "Oldindan ko'rish" })).getByText('VIN kod'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      type: 'FORM',
      segment: 'RETAIL',
      name: 'Sayt',
      kind: 'SITE',
      isActive: true,
      targetStage: 'DEFAULT',
      defaultOwnerId: null,
      form: {
        title: 'Ariza qoldiring',
        description: "Operatorimiz tez orada siz bilan bog'lanadi.",
        buttonText: 'Yuborish',
        fields: [
          { key: 'name', label: 'Ism', type: 'TEXT', required: true, mapTo: 'client.name' },
          { key: 'phone', label: 'Telefon', type: 'PHONE', required: true, mapTo: 'client.phone' },
          {
            key: 'field4',
            label: 'VIN kod',
            type: 'TEXT',
            required: true,
            mapTo: `custom:${vin.id}`,
          },
          {
            key: 'vehicle',
            label: 'Mashina',
            type: 'TEXT',
            required: false,
            mapTo: 'client.vehicle',
          },
        ],
      },
    });
    expect(await screen.findByText('«Sayt» yaratildi')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it("validatsiya: nomsiz forma va bo'sh savol yuborilmaydi; o'chirilgan savol tanadan chiqadi", async () => {
    server.use(...leadSourcesHandlers([]));
    const bodies = captureBody<LeadSourceCreateBody>('post', '/lead-sources', (b) =>
      HttpResponse.json(makeLeadSource({ name: b.name }), { status: 201 }),
    );
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: "Forma qo'shish" }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: "+ Savol qo'shish" }));
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    expect(await within(dialog).findByText('Belgilangan maydonlarni tekshiring.')).toBeVisible();
    expect(within(dialog).getByLabelText(/Forma nomi/)).toHaveAccessibleDescription(
      'Majburiy maydon',
    );
    const q4 = within(dialog).getByRole('group', { name: 'Savol 4' });
    expect(within(q4).getByLabelText(/Mijoz ko'radigan savol/)).toHaveAccessibleDescription(
      'Majburiy maydon',
    );
    expect(bodies).toHaveLength(0);

    // Kalit qoidasi: «website» band (honeypot).
    await user.clear(within(q4).getByLabelText(/Maydon kaliti/));
    await user.type(within(q4).getByLabelText(/Maydon kaliti/), 'website');
    expect(await within(q4).findByText("«website» nomi band (bot tuzog'i uchun)")).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: "4-savolni o'chirish" }));
    await user.type(within(dialog).getByLabelText(/Forma nomi/), 'OLX');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]!.form!.fields.map((f) => f.key)).toEqual(['name', 'phone', 'vehicle']);
  });

  it("E-01: kiritilgan narsa bilan Esc / «Bekor qilish» — avval tasdiq; bo'sh oyna darhol yopiladi", async () => {
    server.use(...leadSourcesHandlers([]));
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: "Forma qo'shish" }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: "Forma qo'shish" }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Forma nomi/), 'Aksiya');
    await user.keyboard('{Escape}');
    const confirm = await screen.findByRole('dialog', { name: "O'zgarishlar saqlanmagan" });
    await user.click(within(confirm).getByRole('button', { name: 'Davom etish' }));
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    expect(within(dialog).getByLabelText(/Forma nomi/)).toHaveValue('Aksiya');

    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    const again = await screen.findByRole('dialog', { name: "O'zgarishlar saqlanmagan" });
    await user.click(within(again).getAllByRole('button', { name: 'Yopish' }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('server xatolari: VALIDATION_ERROR maydonga, STAGE_INVALID bosqich maydoniga; oyna ochiq qoladi', async () => {
    server.use(...leadSourcesHandlers([]));
    let reply = () => apiErrorOf('VALIDATION_ERROR', { fields: { 'form.fields.1.label': ['X'] } });
    server.use(http.post(`${API}/lead-sources`, () => reply()));
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: "Forma qo'shish" }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Forma nomi/), 'Sayt');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    const q2 = within(dialog).getByRole('group', { name: 'Savol 2' });
    await waitFor(() =>
      expect(within(q2).getByLabelText(/Mijoz ko'radigan savol/)).toHaveAccessibleDescription(
        'Server bu qiymatni qabul qilmadi',
      ),
    );

    reply = () => apiErrorOf('STAGE_INVALID', { stageId: 'x' });
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await within(dialog).findByText("Bosqich noto'g'ri.")).toBeVisible();
    expect(within(dialog).getByLabelText('Qaysi bosqichga tushsin')).toHaveAccessibleDescription(
      'Server bu qiymatni qabul qilmadi',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it("tahrir: bosqich va mas'ul tanlanadi; PATCH tanasida forma ham bor", async () => {
    const stage = makeStage({ segment: 'RETAIL', nameUz: 'Yangi' });
    const operator = makeOwner({ name: 'Operator Ali', role: 'OPERATOR' });
    const wholesale = makeOwner({ name: 'Optomchi', role: 'WHOLESALE_MANAGER' });
    const source = makeLeadSource({ name: 'Sayt' });
    server.use(
      createPipelineHandlers({ RETAIL: [stage], WHOLESALE: [] })[0]!,
      ...leadSourcesHandlers([source], [operator, wholesale]),
    );
    const bodies = captureBody<LeadSourcePatchBody>('patch', `/lead-sources/${source.id}`, (b) =>
      HttpResponse.json({ ...source, ...b, version: 2 }),
    );
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: '«Sayt» ni tahrirlash' }));
    const dialog = await screen.findByRole('dialog', { name: 'Tahrirlash: Sayt' });

    await user.selectOptions(within(dialog).getByLabelText('Qaysi bosqichga tushsin'), stage.id);
    const owner = within(dialog).getByLabelText("Mas'ul");
    await waitFor(() =>
      expect(within(owner).getByRole('option', { name: 'Operator Ali' })).toBeInTheDocument(),
    );
    // Optom menejer Dona manbasiga mas'ul bo'la olmaydi (backend `roleCanOwn`).
    expect(within(owner).queryByRole('option', { name: 'Optomchi' })).toBeNull();
    await user.selectOptions(owner, operator.id);
    const title = within(dialog).getByLabelText(/Sarlavha/);
    await user.clear(title);
    await user.type(title, 'Raqamingizni qoldiring');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      name: 'Sayt',
      targetStage: stage.id,
      defaultOwnerId: operator.id,
      isActive: true,
      kind: null,
      form: { title: 'Raqamingizni qoldiring', buttonText: 'Yuborish' },
    });
    expect(await screen.findByText('«Sayt» saqlandi')).toBeInTheDocument();
  });

  it("to'xtatish: tasdiq oynasi (nomi bilan) → PATCH { isActive: false }; bekor qilsa so'rov yo'q", async () => {
    const source = makeLeadSource({ name: 'Sayt' });
    server.use(...leadSourcesHandlers([source]));
    const bodies = captureBody<LeadSourcePatchBody>('patch', `/lead-sources/${source.id}`, (b) =>
      HttpResponse.json({ ...source, ...b }),
    );
    const { user } = setup();
    const pauseBtn = await screen.findByRole('button', { name: "«Sayt» ni to'xtatish" });
    await user.click(pauseBtn);
    let dialog = await screen.findByRole('dialog', { name: "Manbani to'xtatish" });
    expect(within(dialog).getByText(/«Sayt» to'xtatilsinmi\?/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(bodies).toEqual([]);

    await user.click(pauseBtn);
    dialog = await screen.findByRole('dialog', { name: "Manbani to'xtatish" });
    await user.click(within(dialog).getByRole('button', { name: "To'xtatish" }));
    await waitFor(() => expect(bodies).toEqual([{ isActive: false }]));
    expect(await screen.findByText("«Sayt» to'xtatildi")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it("to'xtatishda server xatosi — oynada ko'rinadi, oyna ochiq qoladi", async () => {
    const source = makeLeadSource({ name: 'Sayt' });
    server.use(
      ...leadSourcesHandlers([source]),
      http.patch(`${API}/lead-sources/${source.id}`, () => apiErrorOf('LEAD_SOURCE_NOT_FOUND')),
    );
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: "«Sayt» ni to'xtatish" }));
    const dialog = await screen.findByRole('dialog', { name: "Manbani to'xtatish" });
    await user.click(within(dialog).getByRole('button', { name: "To'xtatish" }));
    expect(await within(dialog).findByText('Lid manbasi topilmadi.')).toBeVisible();
  });

  it('yoqish — tasdiqsiz, darhol PATCH { isActive: true }', async () => {
    const source = makeLeadSource({ name: 'Sayt', isActive: false });
    server.use(...leadSourcesHandlers([source]));
    const bodies = captureBody<LeadSourcePatchBody>('patch', `/lead-sources/${source.id}`, (b) =>
      HttpResponse.json({ ...source, ...b }),
    );
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: '«Sayt» ni yoqish' }));
    await waitFor(() => expect(bodies).toEqual([{ isActive: true }]));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('«Sayt» yoqildi')).toBeInTheDocument();
  });

  it('havolani nusxalash va ochish: /f/:slug joriy saytda', async () => {
    const source = makeLeadSource({ name: 'Sayt', slug: 'abcde12345' });
    server.use(...leadSourcesHandlers([source]));
    const { user } = setup();
    const r = await row('Sayt');
    const url = `${window.location.origin}/f/abcde12345`;
    expect(
      within(r).getByRole('link', { name: '«Sayt» formasini yangi oynada ochish' }),
    ).toHaveAttribute('href', url);
    await user.click(within(r).getByRole('button', { name: '«Sayt» havolasini nusxalash' }));
    expect(await screen.findByText('Havola nusxalandi')).toBeInTheDocument();
    await expect(navigator.clipboard.readText()).resolves.toBe(url);
  });

  it("o'chirish: tasdiq → DELETE; server xatosi oynada", async () => {
    const source = makeLeadSource({ name: 'Eski forma' });
    server.use(...leadSourcesHandlers([source]));
    let fail = true;
    let calls = 0;
    server.use(
      http.delete(`${API}/lead-sources/${source.id}`, () => {
        calls += 1;
        return fail ? apiErrorOf('LEAD_SOURCE_NOT_FOUND') : new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: "«Eski forma» ni o'chirish" }));
    const dialog = await screen.findByRole('dialog', { name: "Manbani o'chirish" });
    expect(
      within(dialog).getByText("«Eski forma» o'chirilsinmi? Kelgan arizalar o'chmaydi."),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: "O'chirish" }));
    expect(await within(dialog).findByText('Lid manbasi topilmadi.')).toBeVisible();
    fail = false;
    await user.click(within(dialog).getByRole('button', { name: "O'chirish" }));
    expect(await screen.findByText("«Eski forma» o'chirildi")).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('umumiy tumbler: PATCH /settings segment scope va version bilan', async () => {
    server.use(...leadSourcesHandlers([]));
    const bodies = captureBody<unknown>('patch', '/settings', () =>
      HttpResponse.json({ items: [] }),
    );
    const { user } = setup();
    await user.click(await screen.findByRole('checkbox', { name: 'Dublikat nazorati' }));
    await waitFor(() =>
      expect(bodies).toEqual([
        { items: [{ key: 'leads.duplicateControl', scope: 'RETAIL', value: true, version: 1 }] },
      ]),
    );
    expect(await screen.findByText('Saqlandi')).toBeInTheDocument();
  });

  it("settings.read yo'q: tumblerlar ko'rinmaydi va /settings so'ralmaydi", async () => {
    let settingsCalls = 0;
    server.use(
      ...leadSourcesHandlers([makeLeadSource({ name: 'Sayt' })]),
      http.get(`${API}/settings`, () => {
        settingsCalls += 1;
        return HttpResponse.json({ items: [] });
      }),
    );
    setup(['settings.manage']);
    await row('Sayt');
    expect(screen.queryByRole('checkbox', { name: 'Saralanmagan' })).toBeNull();
    expect(settingsCalls).toBe(0);
  });

  it("settings.manage yo'q xodim sahifani ocholmaydi (403), so'rov ketmaydi", async () => {
    let calls = 0;
    server.use(
      http.get(`${API}/lead-sources`, () => {
        calls += 1;
        return HttpResponse.json({ items: [] });
      }),
    );
    renderRoutes([{ element: <Shell />, children: leadSourcesRoutes }], {
      route: ROUTE,
      user: makeUser(),
      permissions: [],
    });
    expect(
      await screen.findByText("Ruxsat yo'q", { selector: 'h1, h2, p, div' }),
    ).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('settings.manage bor xodim marshrut orqali sahifani ochadi', async () => {
    const user = makeUser({ permissions: ['settings.manage'] });
    server.use(
      ...createAuthHandlers(user),
      ...leadSourcesHandlers([makeLeadSource({ name: 'Sayt' })]),
    );
    renderRoutes([{ element: <Shell />, children: leadSourcesRoutes }], { route: ROUTE, user });
    expect(await screen.findByText('Sayt')).toBeInTheDocument();
  });
});
