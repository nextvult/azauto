import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderRoutes } from '@/test/renderWithProviders';
import CatalogItemPage from './CatalogItemPage';
import CatalogPage from './CatalogPage';

/** Qidiruv sahifasi va tafsilot ichki sahifasi (`/catalog/item/:itemId`). */
function setup(route = '/catalog') {
  return renderRoutes(
    [
      { path: '/catalog', element: <CatalogPage /> },
      { path: '/catalog/item/:itemId', element: <CatalogItemPage /> },
    ],
    { route },
  );
}

const resultRows = () =>
  within(screen.getByRole('table', { name: 'Katalog natijalari' }))
    .getAllByRole('row')
    .filter((r) => r.classList.contains('ct-row'));

describe("CatalogPage (namuna ma'lumot)", () => {
  it("maketdagi boshlang'ich holat: «Cobalt» bo'yicha 3 natija; tafsilot bu sahifada yo'q", async () => {
    setup();
    expect(screen.getByText("Namuna ma'lumot")).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: 'Raqam yoki mashina' })).toHaveValue(
      'Cobalt',
    );
    expect(resultRows()).toHaveLength(3);
    expect(screen.queryByText('Chevrolet Cobalt / Gentra / Nexia 3')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tovar bazasi' })).toHaveAttribute('href', '/products');
  });

  it('namuna chipi qidiradi, OE belgisi chiqadi; qator bosilsa tafsilot sahifasi, «Natijalarga» qaytaradi', async () => {
    const { user, router } = setup();
    await user.click(await screen.findByRole('button', { name: '58101-1MA00' }));
    expect(resultRows()).toHaveLength(2);
    expect(screen.getByText('OE 58101-1MA00 → D1660 (Dilnoza Yusupova)')).toBeInTheDocument();
    await user.click(screen.getByText('Hyundai Mobis (OE)'));
    expect(router.state.location.pathname).toMatch(/^\/catalog\/item\//);
    expect(await screen.findByText('Original kolodka 58101-1MA00')).toBeInTheDocument();
    expect(screen.getByText('Buyurtma bilan olib beramiz')).toBeInTheDocument();
    // «Katalog» tabi tafsilot sahifasida ham faol.
    expect(screen.getByRole('link', { name: 'Katalog' })).toHaveAttribute('aria-current', 'page');
    await user.click(screen.getByRole('link', { name: '← Natijalarga' }));
    expect(router.state.location.pathname).toBe('/catalog');
    expect(await screen.findByRole('textbox', { name: 'Raqam yoki mashina' })).toHaveValue(
      '58101-1MA00',
    );
  });

  it("topilmasa bo'sh holat", async () => {
    const { user } = setup();
    const input = await screen.findByRole('textbox', { name: 'Raqam yoki mashina' });
    await user.clear(input);
    await user.type(input, 'zzzz');
    expect(screen.getByText('Hech narsa topilmadi')).toBeInTheDocument();
  });

  it("«Mashina bo'yicha»: marka/model/yil/o'q filtrlaydi", async () => {
    const { user } = setup();
    await user.click(await screen.findByRole('tab', { name: "Mashina bo'yicha" }));
    await user.clear(screen.getByRole('textbox', { name: 'Raqam yoki mashina' }));
    expect(resultRows()).toHaveLength(2);
    await user.selectOptions(screen.getByLabelText("O'q"), 'rear');
    expect(resultRows()).toHaveLength(1);
    expect(screen.getAllByText('D1662').length).toBeGreaterThan(0);
  });

  it("«Kolodka qo'shish» oynasi validatsiya qiladi va kartochkani qo'shadi", async () => {
    const { user } = setup();
    await screen.findByRole('textbox', { name: 'Raqam yoki mashina' });
    await user.click(screen.getByRole('button', { name: "Kolodka qo'shish" }));
    const dialog = screen.getByRole('dialog', { name: "Kolodka qo'shish" });
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    expect(within(dialog).getAllByText("To'ldiring").length).toBeGreaterThan(0);
    await user.type(within(dialog).getByLabelText(/FMSI kodi/), 'D1660');
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    expect(within(dialog).getByText('Bu kod katalogda bor')).toBeInTheDocument();
    const fmsi = within(dialog).getByLabelText(/FMSI kodi/);
    await user.clear(fmsi);
    await user.type(fmsi, 'D2001');
    await user.type(within(dialog).getByLabelText(/^Nomi/), 'Kia Rio');
    await user.type(within(dialog).getByLabelText(/^Mos mashinalar/), 'Rio');
    for (const [label, v] of [
      [/Eni, mm/, '120'],
      [/Bo'yi, mm/, '50'],
      [/Qalinligi, mm/, '17'],
      [/Narx, so'm/, '150000'],
    ] as const) {
      await user.type(within(dialog).getByLabelText(label), v);
    }
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText("D2001 katalogga qo'shildi")).toBeInTheDocument();
    // Yangi kartochka tafsilot sahifasida ochiladi.
    expect(await screen.findByRole('heading', { name: /D2001 · Kia Rio/ })).toBeInTheDocument();
  });

  it("«O'zgartirish» oynasi tafsilot sahifasidagi kartochka bilan to'ladi", async () => {
    const { user } = setup();
    await user.click(await screen.findByText('MONAER M2220'));
    await user.click(await screen.findByRole('button', { name: "O'zgartirish" }));
    const dialog = screen.getByRole('dialog', { name: "Kartochkani o'zgartirish" });
    expect(within(dialog).getByLabelText(/FMSI kodi/)).toHaveValue('D1660');
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("`?q=` bilan ochilsa shu so'rov qidiriladi", async () => {
    setup('/catalog?q=D1210');
    expect(await screen.findByRole('textbox', { name: 'Raqam yoki mashina' })).toHaveValue('D1210');
    expect(resultRows()).toHaveLength(1);
  });
});
