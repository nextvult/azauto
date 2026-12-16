import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Shell } from '@/app/layout/Shell';
import { API, apiErrorOf, http, HttpResponse, makeUser, server } from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';
import { conversationsSettingsRoutes } from '../routes';
import { makeQuickReply } from '../testing/factories';
import { quickRepliesHandlers } from '../testing/handlers';
import type { QuickReply } from '../types';
import QuickRepliesPage from './QuickRepliesPage';
import { patchBody, quickReplyForm } from './schemas';

const ROUTE = '/settings/templates';

function setup(items: QuickReply[] = []) {
  const api = quickRepliesHandlers(items);
  server.use(...api.handlers);
  const view = renderRoutes([{ path: 'settings/templates', element: <QuickRepliesPage /> }], {
    route: ROUTE,
    user: makeUser(),
    permissions: ['templates.manage'],
  });
  return { ...view, api };
}

const rowOf = (command: string) =>
  screen.getByText(`/${command}`, { selector: 'code' }).closest('li')!;

async function openCreate(user: ReturnType<typeof setup>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Yangi shablon' }));
  return await screen.findByRole('dialog');
}

describe("QuickRepliesPage — ro'yxat (F.8.2, 2.12)", () => {
  it("shablonlar ro'yxatda: buyruq, nom, matn; bo'lim va kanal faqat cheklanganda", async () => {
    setup([
      makeQuickReply({
        command: 'salom',
        name: 'Salom',
        textUz: 'Assalomu alaykum',
        segment: 'RETAIL',
      }),
      makeQuickReply({
        command: 'tayyor',
        name: 'Tayyor',
        textUz: '',
        textRu: 'Готово',
        channels: ['SMS'],
      }),
    ]);
    await screen.findByText('/salom', { selector: 'code' });
    const salom = within(rowOf('salom'));
    expect(salom.getByText('Salom')).toBeInTheDocument();
    expect(salom.getByText('Assalomu alaykum')).toBeInTheDocument();
    expect(salom.getByText('Dona')).toBeInTheDocument();
    expect(salom.queryByText('SMS')).not.toBeInTheDocument();
    const tayyor = within(rowOf('tayyor'));
    expect(tayyor.getByText('Готово')).toBeInTheDocument();
    expect(tayyor.getByText('SMS')).toBeInTheDocument();
    expect(tayyor.queryByText('Dona')).not.toBeInTheDocument();
  });

  it("bo'sh holat", async () => {
    setup([]);
    expect(await screen.findByText("Tayyor javoblar hali yo'q")).toBeInTheDocument();
  });

  it("yuklash xatosi: xato holati, qayta urinish ro'yxatni oladi", async () => {
    let fail = true;
    server.use(
      http.get(`${API}/templates`, () =>
        fail
          ? apiErrorOf('INTERNAL')
          : HttpResponse.json({ items: [makeQuickReply({ command: 'keyin' })] }),
      ),
    );
    const { user } = renderRoutes([{ path: 'settings/templates', element: <QuickRepliesPage /> }], {
      route: ROUTE,
      user: makeUser(),
      permissions: ['templates.manage'],
    });
    const retry = await screen.findByRole('button', { name: 'Qayta urinish' }, { timeout: 8000 });
    fail = false;
    await user.click(retry);
    expect(await screen.findByText('/keyin', { selector: 'code' })).toBeInTheDocument();
  }, 15000);
});

describe("QuickRepliesPage — qo'shish", () => {
  it("to'g'ri forma: buyruq normallashadi (`/Salom` → `salom`), POST yuboriladi, ro'yxatga tushadi", async () => {
    const { user, api } = setup([]);
    const dialog = within(await openCreate(user));
    await user.type(dialog.getByLabelText('Buyruq'), '/Salom');
    await user.type(dialog.getByLabelText('Nomi'), 'Salomlashish');
    await user.type(dialog.getByLabelText("Matn (o'zbekcha)"), 'Assalomu alaykum');
    await user.click(dialog.getByRole('checkbox', { name: 'SMS' }));
    await user.selectOptions(dialog.getByLabelText("Qaysi bo'limda ko'rinadi"), 'RETAIL');
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }));

    expect(await screen.findByText("Tayyor javob qo'shildi")).toBeInTheDocument();
    expect(api.calls).toEqual([
      {
        method: 'POST',
        path: '/templates',
        body: {
          segment: 'RETAIL',
          command: 'salom',
          name: 'Salomlashish',
          textUz: 'Assalomu alaykum',
          textRu: '',
          channels: ['SMS'],
        },
      },
    ]);
    expect(await screen.findByText('/salom', { selector: 'code' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o‘zgargan formani «Bekor qilish» darhol yopmaydi: tasdiq, «Davom etish» — matn joyida', async () => {
    const { user } = setup([]);
    const dialog = within(await openCreate(user));
    await user.type(dialog.getByLabelText('Nomi'), 'Yarim');
    await user.click(dialog.getByRole('button', { name: 'Bekor qilish' }));
    expect(await screen.findByText("O'zgarishlar saqlanmagan")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Davom etish' }));
    await waitFor(() =>
      expect(screen.queryByText("O'zgarishlar saqlanmagan")).not.toBeInTheDocument(),
    );
    expect(screen.getByLabelText('Nomi')).toHaveValue('Yarim');
  });

  it("validatsiya: bo'sh forma so'rov yubormaydi; ikkala til bo'sh bo'lsa matn xatosi", async () => {
    const { user, api } = setup([]);
    const dialog = within(await openCreate(user));
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }));
    expect(await dialog.findByText('Nomini kiriting (100 belgigacha)')).toBeInTheDocument();
    expect(
      dialog.getByText("Buyruq harf, raqam, «_» yoki «-» dan iborat bo'lsin (32 belgigacha)"),
    ).toBeInTheDocument();
    expect(dialog.getByText('Kamida bitta tilda matn kiriting')).toBeInTheDocument();
    expect(api.calls).toEqual([]);

    await user.type(dialog.getByLabelText('Buyruq'), 'bo sh');
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }));
    expect(
      await dialog.findByText(
        "Buyruq harf, raqam, «_» yoki «-» dan iborat bo'lsin (32 belgigacha)",
      ),
    ).toBeInTheDocument();
  });

  it('server xatosi: buyruq band (`TEMPLATE_COMMAND_TAKEN`) — maydon yonida, oyna ochiq qoladi', async () => {
    const { user } = setup([]);
    server.use(http.post(`${API}/templates`, () => apiErrorOf('TEMPLATE_COMMAND_TAKEN')));
    const dialog = within(await openCreate(user));
    await user.type(dialog.getByLabelText('Buyruq'), 'salom');
    await user.type(dialog.getByLabelText('Nomi'), 'Salom');
    await user.type(dialog.getByLabelText("Matn (o'zbekcha)"), 'Salom');
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }));
    expect(await dialog.findByText('Bu buyruq band.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it("o'zgaruvchi tugmasi oxirgi fokus olgan matn maydoniga `{nom}` qo'yadi", async () => {
    const { user } = setup([]);
    const dialog = within(await openCreate(user));
    await user.type(dialog.getByLabelText("Matn (o'zbekcha)"), 'Salom, ');
    await user.click(dialog.getByRole('button', { name: "{client} qo'yish" }));
    expect(dialog.getByLabelText("Matn (o'zbekcha)")).toHaveValue('Salom, {client}');
    await user.click(dialog.getByLabelText('Matn (ruscha)'));
    await user.click(dialog.getByRole('button', { name: "{operator} qo'yish" }));
    expect(dialog.getByLabelText('Matn (ruscha)')).toHaveValue('{operator}');
  });
});

describe("QuickRepliesPage — tahrirlash va o'chirish", () => {
  it("tahrir: maydonlar to'ldirilgan; faqat o'zgargani `version` bilan PATCH qilinadi", async () => {
    const reply = makeQuickReply({ command: 'salom', name: 'Salom', textUz: 'Salom', version: 3 });
    const { user, api } = setup([reply]);
    await screen.findByText('/salom', { selector: 'code' });
    await user.click(screen.getByRole('button', { name: 'Tahrirlash: /salom' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByLabelText('Buyruq')).toHaveValue('salom');
    expect(dialog.getByLabelText('Nomi')).toHaveValue('Salom');
    await user.clear(dialog.getByLabelText('Nomi'));
    await user.type(dialog.getByLabelText('Nomi'), 'Yangi nom');
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Tayyor javob saqlandi')).toBeInTheDocument();
    expect(api.calls).toEqual([
      { method: 'PATCH', path: `/templates/${reply.id}`, body: { name: 'Yangi nom', version: 3 } },
    ]);
    expect(await screen.findByText('Yangi nom')).toBeInTheDocument();
  });

  it("o'zgarmagan forma PATCH yubormaydi", async () => {
    const { user, api } = setup([makeQuickReply({ command: 'salom' })]);
    await screen.findByText('/salom', { selector: 'code' });
    await user.click(screen.getByRole('button', { name: 'Tahrirlash: /salom' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.calls).toEqual([]);
  });

  it("409 CONFLICT: xato matni oynada, oyna ochiq, kiritilgan qiymat yo'qolmaydi", async () => {
    const { user } = setup([makeQuickReply({ command: 'salom', name: 'Salom' })]);
    server.use(http.patch(`${API}/templates/:id`, () => apiErrorOf('CONFLICT')));
    await screen.findByText('/salom', { selector: 'code' });
    await user.click(screen.getByRole('button', { name: 'Tahrirlash: /salom' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText('Nomi'), ' 2');
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }));
    expect(await dialog.findByText(/boshqa xodim tomonidan o'zgartirildi/)).toBeInTheDocument();
    expect(dialog.getByLabelText('Nomi')).toHaveValue('Salom 2');
  });

  it("o'chirish: tasdiqlash oynasi, DELETE, qator yo'qoladi; bekor qilsa hech narsa o'zgarmaydi", async () => {
    const reply = makeQuickReply({ command: 'salom' });
    const keep = makeQuickReply({ command: 'qoladi' });
    const { user, api } = setup([reply, keep]);
    await screen.findByText('/salom', { selector: 'code' });

    await user.click(screen.getByRole('button', { name: "O'chirish: /salom" }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Bekor qilish' }),
    );
    expect(api.calls).toEqual([]);

    await user.click(screen.getByRole('button', { name: "O'chirish: /salom" }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText(/«\/salom» o'chirilsin\?/)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: "O'chirish" }));
    expect(await screen.findByText("Tayyor javob o'chirildi")).toBeInTheDocument();
    expect(api.calls).toEqual([{ method: 'DELETE', path: `/templates/${reply.id}` }]);
    await waitFor(() =>
      expect(screen.queryByText('/salom', { selector: 'code' })).not.toBeInTheDocument(),
    );
    expect(screen.getByText('/qoladi', { selector: 'code' })).toBeInTheDocument();
  });

  it("o'chirish xatosi: toast, qator qoladi", async () => {
    const { user } = setup([makeQuickReply({ command: 'salom' })]);
    server.use(http.delete(`${API}/templates/:id`, () => apiErrorOf('TEMPLATE_NOT_FOUND')));
    await screen.findByText('/salom', { selector: 'code' });
    await user.click(screen.getByRole('button', { name: "O'chirish: /salom" }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: "O'chirish" }),
    );
    expect(await screen.findByText('Shablon topilmadi.')).toBeInTheDocument();
  });

  it("tartib: «Pastga» to'liq `ids` ro'yxatini PUT /templates/order bilan yuboradi", async () => {
    const [a, b, c] = [
      makeQuickReply({ command: 'birinchi' }),
      makeQuickReply({ command: 'ikkinchi' }),
      makeQuickReply({ command: 'uchinchi' }),
    ] as [QuickReply, QuickReply, QuickReply];
    const { user, api } = setup([a, b, c]);
    await screen.findByText('/birinchi', { selector: 'code' });
    expect(screen.getByRole('button', { name: "Yuqoriga ko'chirish: /birinchi" })).toBeDisabled();
    expect(screen.getByRole('button', { name: "Pastga ko'chirish: /uchinchi" })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: "Pastga ko'chirish: /birinchi" }));
    expect(await screen.findByText('Tartib saqlandi')).toBeInTheDocument();
    expect(api.calls).toEqual([
      { method: 'PUT', path: '/templates/order', body: { ids: [b.id, a.id, c.id] } },
    ]);
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Tayyor javoblar' }))
          .getAllByRole('listitem')
          .map((r) => r.textContent)[0],
      ).toContain('/ikkinchi'),
    );
  });

  it('C-04: klaviatura bilan ko‘chirilgach fokus o‘sha shablon tugmasida qoladi (chetda — qarama-qarshisida)', async () => {
    const [a, b] = [
      makeQuickReply({ command: 'birinchi' }),
      makeQuickReply({ command: 'ikkinchi' }),
    ] as [QuickReply, QuickReply];
    const { user } = setup([a, b]);
    await screen.findByText('/birinchi', { selector: 'code' });
    const down = screen.getByRole('button', { name: "Pastga ko'chirish: /birinchi" });
    down.focus();
    await user.keyboard('{Enter}');
    // `/birinchi` endi oxirida: «Pastga» o'chiq — fokus uning «Yuqoriga» tugmasida.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: "Yuqoriga ko'chirish: /birinchi" }),
      ),
    );
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: "Pastga ko'chirish: /birinchi" }),
      ),
    );
    expect(
      within(screen.getByRole('list', { name: 'Tayyor javoblar' }))
        .getAllByRole('listitem')
        .map((r) => r.textContent)[0],
    ).toContain('/birinchi');
  });
});

describe('QuickRepliesPage — ruxsat', () => {
  const tree = [{ element: <Shell />, children: conversationsSettingsRoutes }];

  it("`templates.manage` yo'q xodim sahifani ocholmaydi (403), so'rov ketmaydi", async () => {
    let calls = 0;
    server.use(
      http.get(`${API}/templates`, () => {
        calls += 1;
        return HttpResponse.json({ items: [] });
      }),
    );
    renderRoutes(tree, { route: ROUTE, user: makeUser(), permissions: [] });
    expect(
      await screen.findByText("Ruxsat yo'q", { selector: 'h1, h2, p, div' }),
    ).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('`templates.manage` bor xodim marshrut orqali ochadi', async () => {
    server.use(...quickRepliesHandlers([makeQuickReply({ command: 'salom' })]).handlers);
    renderRoutes(tree, { route: ROUTE, user: makeUser(), permissions: ['templates.manage'] });
    expect(await screen.findByText('/salom', { selector: 'code' })).toBeInTheDocument();
  });
});

describe('schemas', () => {
  const base = {
    command: ' /Salom ',
    name: ' Nom ',
    segment: '' as const,
    textUz: 'a',
    textRu: '',
    channels: [] as never[],
  };

  it("quickReplyForm: buyruq normallashadi, ikkala til bo'sh bo'lsa rad etadi", () => {
    expect(quickReplyForm.parse(base)).toMatchObject({ command: 'salom', name: 'Nom' });
    expect(quickReplyForm.safeParse({ ...base, textUz: ' ' }).success).toBe(false);
    expect(quickReplyForm.safeParse({ ...base, command: 'a b' }).success).toBe(false);
    expect(quickReplyForm.safeParse({ ...base, command: 'x'.repeat(33) }).success).toBe(false);
    expect(quickReplyForm.safeParse({ ...base, textUz: 'a'.repeat(4001) }).success).toBe(false);
  });

  it("patchBody: faqat o'zgargan maydonlar; kanallar tartibga bog'liq emas", () => {
    const reply = makeQuickReply({
      command: 'salom',
      name: 'Nom',
      textUz: 'a',
      channels: ['SMS', 'TELEGRAM'],
      version: 7,
    });
    const same = quickReplyForm.parse({ ...base, channels: ['TELEGRAM', 'SMS'] });
    expect(patchBody(reply, same)).toBeNull();
    const changed = quickReplyForm.parse({ ...base, segment: 'WHOLESALE', channels: ['SMS'] });
    expect(patchBody(reply, changed)).toEqual({
      segment: 'WHOLESALE',
      channels: ['SMS'],
      version: 7,
    });
  });
});
