import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, apiErrorOf, delay, http, makeAdmin, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import CompanySettingsPage from './pages/CompanySettingsPage';
import { settingsPageKeys } from './keys';
import { createSettingsBackend } from './test-utils';

function setup(
  opts: { initial?: Parameters<typeof createSettingsBackend>[0]; readOnly?: boolean } = {},
) {
  const backend = createSettingsBackend(opts.initial);
  server.use(...backend.handlers);
  const user = opts.readOnly
    ? makeUser({ permissions: ['settings.read', 'settings.readPublic'] })
    : makeAdmin();
  const r = renderWithProviders(<CompanySettingsPage />, { user });
  return { ...r, backend };
}

const nameInput = () => screen.findByLabelText('Kompaniya nomi');

describe('F.8.1 /settings/company', () => {
  it("yuklaydi: qiymatlar serverdan, ommaviy bo'lmagan maydonlar ham", async () => {
    setup({ initial: { 'company.name': 'Avto Plus', 'company.logoUrl': 'https://x.uz/l.png' } });
    expect(await nameInput()).toHaveValue('Avto Plus');
    expect(screen.getByLabelText('Logotip havolasi')).toHaveValue('https://x.uz/l.png');
    expect(screen.getByRole('img', { name: 'Logotip' })).toHaveAttribute(
      'src',
      'https://x.uz/l.png',
    );
    expect(screen.getByLabelText('Vaqt zonasi')).toHaveValue('Asia/Tashkent');
    expect(screen.getByLabelText('Ish boshlanishi')).toHaveValue('09:00');
    expect(screen.getByLabelText('Dona (chakana)')).toBeChecked();
    expect(screen.getByLabelText('Optom (ulgurji)')).toBeChecked();
    expect(screen.getByLabelText('Standart til')).toHaveValue('uz');
    expect(screen.getByLabelText('Zaxira kurs')).toHaveValue('12100');
    // O'zgarmagan forma: saqlash paneli chiqmaydi.
    expect(screen.queryByRole('button', { name: 'Saqlash' })).not.toBeInTheDocument();
  });

  it("F.11.1: «Saqlash» faqat o'zgargan kalitni to'g'ri qiymat va version bilan yuboradi", async () => {
    const { user, backend } = setup({ initial: { 'company.name': 'Avto Plus' } });
    const input = await nameInput();
    await user.clear(input);
    await user.type(input, '  Yangi nom  ');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    await screen.findByText('Sozlamalar saqlandi');
    expect(backend.patches).toEqual([
      [{ key: 'company.name', scope: 'GLOBAL', value: 'Yangi nom', version: 1 }],
    ]);
    // settingsKeys bekor qilindi → qayta olindi.
    await waitFor(() => expect(backend.getCount).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(input).toHaveValue('Yangi nom'));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Saqlash' })).not.toBeInTheDocument(),
    );
  });

  it("logotip bo'sh → null; ish vaqti va valyuta bir PATCH da (bitta tranzaksiya)", async () => {
    const { user, backend } = setup({ initial: { 'company.logoUrl': 'https://x.uz/l.png' } });
    await user.clear(await screen.findByLabelText('Logotip havolasi'));
    const end = screen.getByLabelText('Ish tugashi');
    await user.clear(end);
    await user.type(end, '21:30');
    const rate = screen.getByLabelText('Zaxira kurs');
    await user.clear(rate);
    await user.type(rate, '12650.5');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    await screen.findByText('Sozlamalar saqlandi');
    expect(backend.patches).toHaveLength(1);
    expect(backend.patches[0]).toEqual([
      { key: 'company.logoUrl', scope: 'GLOBAL', value: null, version: 1 },
      {
        key: 'company.workHours',
        scope: 'GLOBAL',
        value: { start: '09:00', end: '21:30' },
        version: 0,
      },
      {
        key: 'company.currency',
        scope: 'GLOBAL',
        value: { base: 'UZS', secondary: 'USD', fallbackRate: '12650.5' },
        version: 0,
      },
    ]);
  });

  it("logotip: `javascript:`/`data:` havola — xato, so'rov yo'q (faqat http(s))", async () => {
    const { user, backend } = setup();
    const logo = await screen.findByLabelText('Logotip havolasi');
    for (const bad of ['javascript:alert(1)', 'data:image/png;base64,AAAA']) {
      await user.clear(logo);
      await user.type(logo, bad);
      await user.click(screen.getByRole('button', { name: 'Saqlash' }));
      expect(await screen.findByText(/Havola noto'g'ri/)).toBeInTheDocument();
    }
    expect(backend.patches).toHaveLength(0);
    await user.clear(logo);
    await user.type(logo, 'https://x.uz/l.png');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await screen.findByText('Sozlamalar saqlandi');
    expect(backend.patches).toHaveLength(1);
  });

  it("F.9.4: Optom o'chirilsa segmentlar [RETAIL]; ikkalasi o'chsa — xato, so'rov yo'q", async () => {
    const { user, backend } = setup();
    await screen.findByLabelText('Optom (ulgurji)');
    await user.click(screen.getByLabelText('Optom (ulgurji)'));
    await user.click(screen.getByLabelText('Dona (chakana)'));
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText("Kamida 1 ta bo'lishi kerak")).toBeInTheDocument();
    expect(backend.patches).toHaveLength(0);

    await user.click(screen.getByLabelText('Dona (chakana)'));
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await screen.findByText('Sozlamalar saqlandi');
    expect(backend.patches[0]).toEqual([
      { key: 'company.segments', scope: 'GLOBAL', value: ['RETAIL'], version: 0 },
    ]);
  });

  it("forma tekshiruvi (registr sxemasi): bo'sh nom, start ≥ end, noto'g'ri valyuta — so'rov yo'q", async () => {
    const { user, backend } = setup();
    await user.clear(await nameInput());
    const end = screen.getByLabelText('Ish tugashi');
    await user.clear(end);
    await user.type(end, '08:00');
    const base = screen.getByLabelText('Asosiy valyuta');
    await user.clear(base);
    await user.type(base, 'uz');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    expect(await screen.findByText('Majburiy maydon')).toBeInTheDocument();
    expect(screen.getByText("Tugash vaqti boshlanishidan keyin bo'lsin")).toBeInTheDocument();
    expect(screen.getByText(/Valyuta kodi 3 ta katta lotin harf/)).toBeInTheDocument();
    expect(screen.getByLabelText('Kompaniya nomi')).toHaveAttribute('aria-invalid', 'true');
    expect(backend.patches).toHaveLength(0);
  });

  it('F.4.6: server VALIDATION_ERROR (`items.0.value`) maydonga joylanadi', async () => {
    const { user } = setup();
    server.use(
      http.patch(`${API}/settings`, () =>
        apiErrorOf('VALIDATION_ERROR', { fields: { 'items.0.value': ['INVALID_TIMEZONE'] } }),
      ),
    );
    await user.selectOptions(await screen.findByLabelText('Vaqt zonasi'), 'Europe/Moscow');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    expect(await screen.findByText("Vaqt zonasi noto'g'ri")).toBeInTheDocument();
    expect(screen.getByLabelText('Vaqt zonasi')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/Belgilangan maydonlarni tekshiring/)).toBeInTheDocument();
  });

  it("server ichki maydon xatosi (`items.0.value.end`) va noma'lum matn → umumiy matn", async () => {
    const { user } = setup();
    server.use(
      http.patch(`${API}/settings`, () =>
        apiErrorOf('VALIDATION_ERROR', {
          fields: { 'items.0.value.end': ['Too small'], 'items.0.scope': ['SCOPE_MUST_BE_GLOBAL'] },
        }),
      ),
    );
    const end = await screen.findByLabelText('Ish tugashi');
    await user.clear(end);
    await user.type(end, '19:00');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText("Qiymat noto'g'ri")).toBeInTheDocument();
    expect(screen.getByLabelText('Ish tugashi')).toHaveAttribute('aria-invalid', 'true');
  });

  it('409 CONFLICT: kiritilgan qiymat qoladi, xabar chiqadi va yangi version olinadi', async () => {
    const { user, backend } = setup();
    server.use(
      http.patch(`${API}/settings`, () => apiErrorOf('CONFLICT', { key: 'company.name' })),
    );
    const input = await nameInput();
    await user.clear(input);
    await user.type(input, 'Meniki');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    expect(await screen.findByText(/boshqa xodim tomonidan o'zgartirildi/)).toBeInTheDocument();
    expect(input).toHaveValue('Meniki');
    await waitFor(() => expect(backend.getCount).toBeGreaterThanOrEqual(2));
    expect(input).toHaveValue('Meniki');
  });

  it('F.11.5: boshqa tab shu kalitni saqlasa (jonli yangilanish) — 409, jim ustidan yozilmaydi', async () => {
    const backend = createSettingsBackend({ 'company.name': 'Asl' }, { strictVersions: true });
    server.use(...backend.handlers);
    const { user, queryClient } = renderWithProviders(<CompanySettingsPage />, {
      user: makeAdmin(),
    });
    const input = await nameInput();
    await user.clear(input);
    await user.type(input, 'Tab1');
    // Ikkinchi tab saqladi: `settings.updated` → kesh yangilanadi (yangi version keladi).
    backend.external('company.name', 'Tab2');
    backend.external('company.logoUrl', 'https://x.uz/tab2.png');
    await queryClient.invalidateQueries({ queryKey: settingsPageKeys.all });
    await waitFor(() =>
      expect(screen.getByLabelText('Logotip havolasi')).toHaveValue('https://x.uz/tab2.png'),
    );
    expect(input).toHaveValue('Tab1');

    await user.click(await screen.findByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText(/boshqa xodim tomonidan o'zgartirildi/)).toBeInTheDocument();
    expect(backend.patches[0]).toEqual([
      { key: 'company.name', scope: 'GLOBAL', value: 'Tab1', version: 1 },
    ]);
    expect(input).toHaveValue('Tab1');

    // Xabarni ko'rgach qayta saqlash — eng so'nggi version bilan o'tadi.
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await screen.findByText('Sozlamalar saqlandi');
    expect(backend.patches[1]).toEqual([
      { key: 'company.name', scope: 'GLOBAL', value: 'Tab1', version: 2 },
    ]);
  });

  it("F.11.5: boshqa tab BOSHQA kalitni saqlasa — ziddiyat yo'q, uning qiymati saqlanib qoladi", async () => {
    const backend = createSettingsBackend({}, { strictVersions: true });
    server.use(...backend.handlers);
    const { user, queryClient } = renderWithProviders(<CompanySettingsPage />, {
      user: makeAdmin(),
    });
    const input = await nameInput();
    await user.clear(input);
    await user.type(input, 'Tab1');
    backend.external('company.logoUrl', 'https://x.uz/tab2.png');
    await queryClient.invalidateQueries({ queryKey: settingsPageKeys.all });
    await waitFor(() =>
      expect(screen.getByLabelText('Logotip havolasi')).toHaveValue('https://x.uz/tab2.png'),
    );
    await user.click(await screen.findByRole('button', { name: 'Saqlash' }));
    await screen.findByText('Sozlamalar saqlandi');
    expect(backend.patches).toEqual([
      [{ key: 'company.name', scope: 'GLOBAL', value: 'Tab1', version: 0 }],
    ]);
  });

  it("403: yuklashda «Ruxsat yo'q» va qayta urinish", async () => {
    server.use(http.get(`${API}/settings`, () => apiErrorOf('FORBIDDEN')));
    renderWithProviders(<CompanySettingsPage />, { user: makeAdmin() });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Ruxsat yo'q.");
    expect(within(alert).getByRole('button', { name: 'Qayta urinish' })).toBeInTheDocument();
  });

  it("403: saqlashda xato formada ko'rinadi, qiymat o'chmaydi", async () => {
    const { user } = setup();
    server.use(http.patch(`${API}/settings`, () => apiErrorOf('FORBIDDEN')));
    const input = await nameInput();
    await user.type(input, ' 2');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText("Ruxsat yo'q.")).toBeInTheDocument();
    expect(input).toHaveValue('CRM 2');
  });

  it("F.7: `settings.read` bor, `settings.manage` yo'q — faqat ko'rish", async () => {
    setup({ readOnly: true, initial: { 'company.name': 'Avto Plus' } });
    expect(await nameInput()).toBeDisabled();
    expect(screen.getByText(/Faqat ko'rish/)).toBeInTheDocument();
    expect(screen.getByLabelText('Vaqt zonasi')).toBeDisabled();
    expect(screen.getByLabelText('Dona (chakana)')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Saqlash' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /standartga qaytarish/ })).not.toBeInTheDocument();
  });

  it('DELETE /settings/:key — tasdiqdan keyin standart qiymat', async () => {
    const { user, backend } = setup({ initial: { 'company.name': 'Avto Plus' } });
    // Standart qiymatdagi kalitda tugma yo'q.
    await nameInput();
    expect(
      screen.queryByRole('button', { name: '«Vaqt zonasi» ni standartga qaytarish' }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: '«Kompaniya nomi» ni standartga qaytarish' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Standart qiymatga qaytarilsinmi?' });
    await user.click(within(dialog).getByRole('button', { name: 'Qaytarish' }));

    await screen.findByText('Standart qiymat tiklandi');
    expect(backend.resets).toEqual([{ key: 'company.name', scope: 'GLOBAL' }]);
    expect(screen.getByLabelText('Kompaniya nomi')).toHaveValue('CRM');
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: '«Kompaniya nomi» ni standartga qaytarish' }),
      ).not.toBeInTheDocument(),
    );
  });

  it("E-10: saqlangan qiymat standartga teng bo'lsa «standartga qaytarish» chiqmaydi", async () => {
    setup({
      initial: { 'company.workHours': { start: '09:00', end: '20:00' }, 'company.name': 'X' },
    });
    await nameInput();
    expect(
      screen.getByRole('button', { name: '«Kompaniya nomi» ni standartga qaytarish' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ish vaqti.*standartga/ })).not.toBeInTheDocument();
  });

  it("DELETE xatosi formada ko'rinadi", async () => {
    const { user } = setup({ initial: { 'company.name': 'Avto Plus' } });
    server.use(http.delete(`${API}/settings/:key`, () => apiErrorOf('FORBIDDEN')));
    await user.click(
      await screen.findByRole('button', { name: '«Kompaniya nomi» ni standartga qaytarish' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Qaytarish' }));
    expect(await screen.findByText("Ruxsat yo'q.")).toBeInTheDocument();
    expect(screen.getByLabelText('Kompaniya nomi')).toHaveValue('Avto Plus');
  });
});

describe('silliq yuklanish', () => {
  it('sozlamalar kelguncha karta shaklidagi skelet (spinner emas), keyin forma', async () => {
    const backend = createSettingsBackend({ 'company.name': 'Avto Plus' });
    server.use(...backend.handlers);
    // Javobsiz handler keyingisiga o'tadi: faqat kechikish qo'shadi.
    server.use(
      http.get(`${API}/settings`, async () => {
        await delay(50);
      }),
    );
    renderWithProviders(<CompanySettingsPage />, { user: makeAdmin() });
    const skeleton = await screen.findByRole('status', { name: 'Yuklanmoqda…' });
    expect(skeleton.querySelector('.settings-card')).not.toBeNull();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(await nameInput()).toHaveValue('Avto Plus');
  });
});
