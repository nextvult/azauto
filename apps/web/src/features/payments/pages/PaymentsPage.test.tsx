import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import PaymentsPage from './PaymentsPage';

const ROUTE = '/payments';
const setup = () => renderWithProviders(<PaymentsPage />, { route: ROUTE, path: ROUTE });

async function ready() {
  return screen.findByRole('heading', { name: /Cheklar/ });
}
const rows = () => screen.getAllByRole('row').filter((r) => r.classList.contains('pay-row'));
const detail = () => screen.getByRole('complementary', { name: 'Chek tafsiloti' });

describe("PaymentsPage (namuna ma'lumot)", () => {
  it('sarlavha, namuna belgisi, statistika va 8 ta chek', async () => {
    setup();
    await ready();
    expect(screen.getByText("Namuna ma'lumot")).toBeInTheDocument();
    expect(rows()).toHaveLength(8);
    // Bugun (15-kun) 6 ta chek, kecha 2 ta.
    expect(screen.getByText('kecha: 2 ta')).toBeInTheDocument();
    expect(screen.getByText("tasdiqlangan: 1 700 000 so'm")).toBeInTheDocument();
    expect(screen.getByText("1 380 000 so'm kutmoqda")).toBeInTheDocument();
    // Boshlang'ich tanlangan chek — Dildora Yusupova.
    expect(within(detail()).getByText('Dildora Y. Yusupova')).toBeInTheDocument();
  });

  it("holat chipi va qidiruv ro'yxatni suzadi, bo'sh holat chiqadi", async () => {
    setup();
    await ready();
    fireEvent.click(screen.getByRole('button', { name: /^Tasdiqlangan 3$/ }));
    expect(rows()).toHaveLength(3);
    expect(screen.getByText("3 ta chek ko'rsatilmoqda")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Hammasi 8$/ }));
    fireEvent.change(screen.getByRole('searchbox', { name: /qidirish/ }), {
      target: { value: '3 400' },
    });
    expect(rows()).toHaveLength(1);
    fireEvent.change(screen.getByRole('searchbox', { name: /qidirish/ }), {
      target: { value: 'yoq-odam' },
    });
    expect(screen.getByText('Chek topilmadi')).toBeInTheDocument();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('qator tanlanadi va tasdiqlanadi, keyin bekor qilinadi', async () => {
    setup();
    await ready();
    const aziz = rows().find((r) => within(r).queryAllByText('Aziz Qodirov').length > 0)!;
    fireEvent.click(within(aziz).getByText('920 000'));
    expect(within(detail()).getByText('Tormoz kolodka orqa (Malibu 2)')).toBeInTheDocument();
    fireEvent.click(within(detail()).getByRole('button', { name: 'Tasdiqlash' }));
    await waitFor(() =>
      expect(
        within(detail()).getByRole('button', { name: 'Tasdiqni bekor qilish' }),
      ).toBeInTheDocument(),
    );
    expect(within(aziz).getByRole('button', { name: 'Bekor: Aziz Qodirov' })).toBeInTheDocument();
    fireEvent.click(within(aziz).getByRole('button', { name: 'Bekor: Aziz Qodirov' }));
    expect(
      await within(aziz).findByRole('button', { name: 'Tasdiqlash: Aziz Qodirov' }),
    ).toBeInTheDocument();
  });

  it("buyurtma tanlansa «ochilmagan» chek «tasdiqlanmagan» bo'ladi", async () => {
    setup();
    await ready();
    const malika = rows().find((r) => within(r).queryAllByText('Malika Tursunova').length > 0)!;
    fireEvent.click(within(malika).getByText('3 400 000'));
    fireEvent.change(within(detail()).getByLabelText('Chek qaysi buyurtma uchun'), {
      target: { value: 'Z1299' },
    });
    expect(await within(malika).findByRole('link', { name: 'Z1299' })).toBeInTheDocument();
    expect(within(malika).getByText('Tasdiqlanmagan')).toBeInTheDocument();
    // Bog'lanish uzilsa — yana «Buyurtma ochilmagan» (F-20).
    fireEvent.change(within(detail()).getByLabelText('Chek qaysi buyurtma uchun'), {
      target: { value: '' },
    });
    expect(await within(malika).findByText('Buyurtma ochilmagan')).toBeInTheDocument();
  });

  it('tasdiq sahifadan chiqib qaytganda saqlanadi (Query keshida)', async () => {
    const { unmount, queryClient } = setup();
    await ready();
    const aziz = () => rows().find((r) => within(r).queryAllByText('Aziz Qodirov').length > 0)!;
    fireEvent.click(within(aziz()).getByRole('button', { name: 'Tasdiqlash: Aziz Qodirov' }));
    expect(await within(aziz()).findByRole('button', { name: 'Bekor: Aziz Qodirov' })).toBeTruthy();
    unmount();
    renderWithProviders(<PaymentsPage />, { route: ROUTE, path: ROUTE, queryClient });
    await ready();
    expect(within(aziz()).getByRole('button', { name: 'Bekor: Aziz Qodirov' })).toBeTruthy();
  });

  it("sana filtri to'liq sanani solishtiradi, noto'g'ri sana xato beradi", async () => {
    setup();
    await ready();
    const from = screen.getByLabelText('Boshlanish sanasi');
    fireEvent.change(from, { target: { value: '14.01.2027' } });
    expect(await screen.findByText('Chek topilmadi')).toBeInTheDocument();
    fireEvent.change(from, { target: { value: '15.12.2026' } });
    expect(rows()).toHaveLength(6);
    fireEvent.change(from, { target: { value: '99.99.9999' } });
    expect(screen.getByRole('alert')).toHaveTextContent('kk.oo.yyyy');
    expect(rows()).toHaveLength(8);
  });

  it('«Chekni topish»: manba filtri yashirgan chek ham tanlanadi', async () => {
    setup();
    await ready();
    fireEvent.change(screen.getByRole('combobox', { name: 'Manba' }), {
      target: { value: 'click' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Chekni topish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chekni topish' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Rustam Ergashev/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(detail()).getByText('Rustam Ergashev', { selector: 'dd' })).toBeInTheDocument();
  });

  it("«Chekni topish» oynasi summa bo'yicha topadi", async () => {
    setup();
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Chekni topish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chekni topish' });
    expect(within(dialog).getByText('Rustam Ergashev')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("1. Summa (so'm)"), {
      target: { value: '123' },
    });
    expect(within(dialog).getByText('Bunday summali chek topilmadi')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("1. Summa (so'm)"), {
      target: { value: '920000' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Aziz Qodirov/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(detail()).getByText('Tormoz kolodka orqa (Malibu 2)')).toBeInTheDocument();
  });
});
