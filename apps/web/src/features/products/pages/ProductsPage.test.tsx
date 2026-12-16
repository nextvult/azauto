import type { Permission } from '@azauto/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import ProductsPage from './ProductsPage';

function setup(o: { permissions?: Permission[] } = {}) {
  return renderWithProviders(<ProductsPage />, { route: '/products', path: '/products', ...o });
}

const rows = () =>
  within(screen.getByRole('table', { name: 'Tovarlar' }))
    .getAllByRole('row')
    .filter((r) => r.classList.contains('pd-row'));

describe("ProductsPage (namuna ma'lumot)", () => {
  it("ko'rsatkichlar va 16 tovar", async () => {
    setup();
    expect(screen.getByText("Namuna ma'lumot")).toBeInTheDocument();
    expect(await screen.findByText('jami tovarning 7,4 %')).toBeInTheDocument();
    // Haqiqiy sahifalash: 10 tadan, 2 sahifa.
    expect(rows()).toHaveLength(10);
    expect(screen.getByText('1–10 / 16 tovar')).toBeInTheDocument();
  });

  it("sahifalash va ustun bo'yicha saralash lokal ishlaydi", async () => {
    const { user } = setup();
    await screen.findByRole('table', { name: 'Tovarlar' });
    const first = rows()[0]!.textContent;
    await user.click(screen.getByRole('button', { name: '2-sahifa' }));
    expect(rows()).toHaveLength(6);
    expect(screen.getByText('11–16 / 16 tovar')).toBeInTheDocument();
    expect(rows()[0]!.textContent).not.toBe(first);
    expect(screen.getByRole('button', { name: '2-sahifa' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Filtr o'zgarsa 1-sahifaga qaytadi.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Brend' }), 'Brembo');
    expect(rows()).toHaveLength(2);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Brend' }), '');
    // Narx bo'yicha: o'suvchi, keyin kamayuvchi.
    const priceHead = screen.getByRole('columnheader', { name: /Dona narx/ });
    await user.click(within(priceHead).getByRole('button'));
    expect(priceHead).toHaveAttribute('aria-sort', 'ascending');
    const prices = () =>
      rows().map((r) => Number(r.querySelectorAll('td')[5]!.textContent.replace(/\s/g, '')));
    const asc = prices();
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    await user.click(within(priceHead).getByRole('button'));
    expect(priceHead).toHaveAttribute('aria-sort', 'descending');
    const desc = prices();
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
  });

  it("filtrlar ishlaydi va bo'sh holat chiqadi", async () => {
    const { user } = setup();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Brend' }), 'Brembo');
    expect(rows()).toHaveLength(2);
    await user.click(screen.getByRole('checkbox', { name: 'Qoldiqda bor' }));
    expect(rows()).toHaveLength(2);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Guruh' }), 'filters');
    expect(screen.getByText('Tovar topilmadi')).toBeInTheDocument();
    expect(screen.getByText('0–0 / 0 tovar')).toBeInTheDocument();
  });

  it('qator bosilsa tafsilot paneli ochiladi va yopiladi', async () => {
    const { user } = setup();
    await user.type(
      await screen.findByRole('searchbox', { name: 'Kod yoki nom qidirish' }),
      'TR-8804',
    );
    await user.click(rows()[0]!);
    const panel = screen.getByRole('dialog', { name: 'Orqa kolodka TRW' });
    expect(within(panel).getByText('Qoldiq tugagan')).toBeInTheDocument();
    expect(within(panel).getByText("177 100 so'm")).toBeInTheDocument();
    await user.click(within(panel).getAllByRole('button', { name: 'Yopish' }).at(-1)!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("import: noto'g'ri fayl turi — tushunarli xato; CSV o'qiladi, ustun takrorlansa xato, natija ro'yxatga qo'shiladi", async () => {
    const { user } = setup({ permissions: ['settings.manage'] });
    await screen.findByRole('table', { name: 'Tovarlar' });
    await user.click(screen.getByRole('button', { name: 'Import' }));
    const dialog = screen.getByRole('dialog', { name: 'Tovarlarni import qilish' });
    expect(within(dialog).getByRole('button', { name: 'Import qilish' })).toBeDisabled();
    const input = within(dialog).getByLabelText<HTMLInputElement>('Faylni tanlash');
    // `accept` brauzer oynasida chetlab o'tilishi mumkin («Barcha fayllar»).
    await userEvent
      .setup({ applyAccept: false })
      .upload(input, new File(['salom'], 'bad.txt', { type: 'text/plain' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent("Bu fayl turi o'qilmaydi");
    const csv =
      "Artikul;Наименование;Цена розн.\nNEW-1;Yangi kolodka;100000\nMN-2220;Old kolodka MONAER D1660;99000\n;bo'sh kod;1\n";
    await user.upload(input, new File([csv], 'narx.csv', { type: 'text/csv' }));
    expect(await within(dialog).findByText('narx.csv')).toBeInTheDocument();
    expect(within(dialog).getByText(/3 qator · 3 ustun/)).toBeInTheDocument();
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Наименование ustuni uchun maydon' }),
      'code',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Import qilish' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Bu maydon boshqa ustunga ham tanlangan',
    );
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Наименование ustuni uchun maydon' }),
      'name',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Import qilish' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('2 ta tovar import qilindi, 1 ta xato')).toBeInTheDocument();
    expect(screen.getByText('1–10 / 17 tovar')).toBeInTheDocument();
    expect(screen.getByText('NEW-1')).toBeInTheDocument();
  });

  it("operatorga «Import» ko'rinmaydi (faqat admin), «Eksport» bor", async () => {
    setup();
    await screen.findByRole('table', { name: 'Tovarlar' });
    expect(screen.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eksport' })).toBeEnabled();
  });
});
