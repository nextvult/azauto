import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import ProductsPage from './ProductsPage';

function setup() {
  return renderWithProviders(<ProductsPage />, { route: '/products', path: '/products' });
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
    expect(rows()).toHaveLength(16);
    expect(screen.getByText('16 / 4 218 tovar')).toBeInTheDocument();
  });

  it("filtrlar ishlaydi va bo'sh holat chiqadi", async () => {
    const { user } = setup();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Brend' }), 'Brembo');
    expect(rows()).toHaveLength(2);
    await user.click(screen.getByRole('checkbox', { name: 'Qoldiqda bor' }));
    expect(rows()).toHaveLength(2);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Guruh' }), 'filters');
    expect(screen.getByText('Tovar topilmadi')).toBeInTheDocument();
    expect(screen.getByText('0 / 4 218 tovar')).toBeInTheDocument();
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

  it("import oynasi: ustun takrorlansa xato, to'g'ri bo'lsa import qiladi", async () => {
    const { user } = setup();
    await screen.findByRole('table', { name: 'Tovarlar' });
    await user.click(screen.getByRole('button', { name: 'Import' }));
    const dialog = screen.getByRole('dialog', { name: 'Tovarlarni import qilish' });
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
    expect(await screen.findByText('241 ta tovar import qilindi, 2 ta xato')).toBeInTheDocument();
  });
});
