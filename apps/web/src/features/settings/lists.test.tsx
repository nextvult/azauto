import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, apiErrorOf, http, makeAdmin, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import ListsSettingsPage from './pages/ListsSettingsPage';
import { createSettingsBackend, type SettingOverrides } from './test-utils';

const SOURCES = [
  { code: 'INSTAGRAM', name: 'Instagram' },
  { code: 'PHONE', name: 'Telefon' },
];

function setup(initial: SettingOverrides = {}, readOnly = false) {
  const backend = createSettingsBackend({
    'clients.regions': ['Toshkent', 'Samarqand'],
    'clients.sources': SOURCES,
    ...initial,
  });
  server.use(...backend.handlers);
  const user = readOnly ? makeUser({ permissions: ['settings.read'] }) : makeAdmin();
  return { ...renderWithProviders(<ListsSettingsPage />, { user }), backend };
}

const list = (name: string) => screen.getByRole('list', { name });

describe('F.8.1 /settings/lists', () => {
  it("ro'yxatlar yuklanadi (standart va o'zgartirilgan qiymatlar)", async () => {
    setup();
    const regions = await screen.findByRole('list', { name: 'Viloyatlar' });
    expect(
      within(regions)
        .getAllByLabelText('Nomi')
        .map((i) => (i as HTMLInputElement).value),
    ).toEqual(['Toshkent', 'Samarqand']);
    // Standart: 9 ta yo'qotish sababi, 3 ta mashina turi; optom narx turlari va o'z telefonlar bo'sh.
    expect(within(list("Yo'qotish sabablari")).getAllByRole('listitem')).toHaveLength(9);
    expect(within(list('Mashina turlari')).getAllByLabelText('Kun')[0]).toHaveValue(100);
    expect(screen.getByRole('heading', { name: 'Optom narx turlari' })).toBeInTheDocument();
    expect(screen.getAllByText("Ro'yxat bo'sh")).toHaveLength(2);
  });

  it("qo'shish: viloyat qo'shiladi va satrlar ro'yxati PATCH qilinadi", async () => {
    const { user, backend } = setup();
    await user.click(await screen.findByRole('button', { name: "«Viloyatlar» ga qo'shish" }));
    const inputs = within(list('Viloyatlar')).getAllByLabelText('Nomi');
    await user.type(inputs[2]!, ' Navoiy ');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    await screen.findByText('Sozlamalar saqlandi');
    expect(backend.patches).toEqual([
      [
        {
          key: 'clients.regions',
          scope: 'GLOBAL',
          value: ['Toshkent', 'Samarqand', 'Navoiy'],
          version: 1,
        },
      ],
    ]);
  });

  it("o'chirish va tartib: manba o'chiriladi, viloyat yuqoriga ko'chadi", async () => {
    const { user, backend } = setup();
    const sources = await screen.findByRole('list', { name: 'Mijoz manbalari' });
    await user.click(within(sources).getByRole('button', { name: "1-qatorni o'chirish" }));
    await user.click(
      within(list('Viloyatlar')).getByRole('button', { name: '2-qatorni yuqoriga' }),
    );
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    await screen.findByText('Sozlamalar saqlandi');
    expect(backend.patches[0]).toEqual([
      { key: 'clients.regions', scope: 'GLOBAL', value: ['Samarqand', 'Toshkent'], version: 1 },
      { key: 'clients.sources', scope: 'GLOBAL', value: [SOURCES[1]], version: 1 },
    ]);
  });

  it("yo'qotish sababi: yangi qator, ixtiyoriy ruscha nom bo'sh → null, bayroqlar", async () => {
    const { user, backend } = setup();
    const reasons = await screen.findByRole('list', { name: "Yo'qotish sabablari" });
    await user.click(screen.getByRole('button', { name: "«Yo'qotish sabablari» ga qo'shish" }));
    const row = within(reasons).getByRole('listitem', { name: '10-qator' });
    await user.type(within(row).getByLabelText('Kod'), 'DELIVERY');
    await user.type(within(row).getByLabelText("Nomi (o'zbekcha)"), 'Yetkazib berish');
    await user.click(within(row).getByLabelText('Izoh majburiy'));
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    await screen.findByText('Sozlamalar saqlandi');
    const [item] = backend.patches[0]!;
    expect(item!.key).toBe('deals.lostReasons');
    expect((item!.value as unknown[]).at(-1)).toEqual({
      code: 'DELIVERY',
      nameUz: 'Yetkazib berish',
      nameRu: null,
      requiresComment: true,
      requiresProduct: false,
    });
  });

  it("validatsiya: takroriy kod — ro'yxat darajasida xato, so'rov yo'q", async () => {
    const { user, backend } = setup();
    const sources = await screen.findByRole('list', { name: 'Mijoz manbalari' });
    const code = within(sources).getAllByLabelText('Kod')[1]!;
    await user.clear(code);
    await user.type(code, 'INSTAGRAM');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    const alert = await screen.findByText('Takrorlanmasin');
    expect(backend.patches).toHaveLength(0);
    // Xato ko'rinmay qolmasin: fokus ro'yxat darajasidagi xatoga o'tadi.
    await waitFor(() => expect(alert).toHaveFocus());
  });

  it("validatsiya: kod formati, MERGED, bo'sh nom — qatordagi maydonda, so'rov yo'q", async () => {
    const { user, backend } = setup();
    const sources = await screen.findByRole('list', { name: 'Mijoz manbalari' });
    await user.click(screen.getByRole('button', { name: "«Mijoz manbalari» ga qo'shish" }));
    const row3 = within(sources).getByRole('listitem', { name: '3-qator' });
    await user.type(within(row3).getByLabelText('Kod'), 'bad code');

    const reasons = list("Yo'qotish sabablari");
    const reasonCode = within(reasons).getAllByLabelText('Kod')[0]!;
    await user.clear(reasonCode);
    await user.type(reasonCode, 'MERGED');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    expect(await within(row3).findByText(/Kod: katta lotin harflari/)).toBeInTheDocument();
    expect(within(row3).getByText('Majburiy maydon')).toBeInTheDocument();
    expect(within(reasons).getByText(/Bu kod tizimga band/)).toBeInTheDocument();
    expect(backend.patches).toHaveLength(0);
  });

  it('server xatosi qatordagi maydonga (`items.0.value.1.name`)', async () => {
    const { user } = setup();
    server.use(
      http.patch(`${API}/settings`, () =>
        apiErrorOf('VALIDATION_ERROR', { fields: { 'items.0.value.1.name': ['Too big'] } }),
      ),
    );
    const sources = await screen.findByRole('list', { name: 'Mijoz manbalari' });
    const names = within(sources).getAllByLabelText('Nomi');
    await user.type(names[1]!, '!');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await within(sources).findByText("Qiymat noto'g'ri")).toBeInTheDocument();
    expect(within(sources).getAllByLabelText('Nomi')[1]).toHaveAttribute('aria-invalid', 'true');
  });

  it("F.9.4: Optom o'chiq bo'lsa optom narx turlari ko'rinmaydi", async () => {
    setup({ 'company.segments': ['RETAIL'] });
    await screen.findByRole('list', { name: 'Viloyatlar' });
    expect(screen.queryByRole('heading', { name: 'Optom narx turlari' })).not.toBeInTheDocument();
  });

  it("F.7: faqat ko'rish — qo'shish/o'chirish tugmalari yo'q, maydonlar o'chiq", async () => {
    setup({}, true);
    const regions = await screen.findByRole('list', { name: 'Viloyatlar' });
    expect(within(regions).getAllByLabelText('Nomi')[0]).toBeDisabled();
    expect(screen.queryByRole('button', { name: /qo'shish/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /o'chirish/ })).not.toBeInTheDocument();
  });

  it("ro'yxatni standartga qaytarish: faqat o'zgartirilgan ro'yxatda, tasdiq bilan DELETE", async () => {
    const { user, backend } = setup();
    await screen.findByRole('list', { name: 'Viloyatlar' });
    expect(
      screen.queryByRole('button', { name: "«Yo'qotish sabablari» ni standartga qaytarish" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '«Viloyatlar» ni standartga qaytarish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Standart qiymatga qaytarilsinmi?' });
    await user.click(within(dialog).getByRole('button', { name: 'Qaytarish' }));
    await waitFor(() =>
      expect(backend.resets).toEqual([{ key: 'clients.regions', scope: 'GLOBAL' }]),
    );
    await waitFor(() =>
      expect(within(list('Viloyatlar')).getAllByLabelText('Nomi').length).toBeGreaterThan(2),
    );
  });

  it('403: yuklashda xato', async () => {
    server.use(http.get(`${API}/settings`, () => apiErrorOf('FORBIDDEN')));
    renderWithProviders(<ListsSettingsPage />, { user: makeAdmin() });
    expect(await screen.findByText("Ruxsat yo'q.")).toBeInTheDocument();
  });
});
