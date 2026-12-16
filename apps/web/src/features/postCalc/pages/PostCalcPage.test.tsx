import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import PostCalcPage from './PostCalcPage';

function setup() {
  return renderWithProviders(<PostCalcPage />, { route: '/post', path: '/post' });
}

const price = () => screen.getByText('Yuborish narxi').nextElementSibling as HTMLElement;

describe('PostCalcPage', () => {
  it("namuna tariflar bilan boshlang'ich narxni ko'rsatadi", async () => {
    setup();
    expect(await screen.findByRole('heading', { name: "1. Og'irlik" })).toBeInTheDocument();
    expect(screen.getByText("Namuna ma'lumot")).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: "Og'irlik, kg" })).toHaveValue('1,8');
    expect(price()).toHaveTextContent(/38\s000/);
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(8);
    expect(
      within(table)
        .getByText(/joriy oraliq/)
        .closest('tr'),
    ).toHaveTextContent('1 – 2 kg');
  });

  it("og'irlik o'zgarsa narx va joriy qator yangilanadi", async () => {
    setup();
    const input = await screen.findByRole('textbox', { name: "Og'irlik, kg" });
    fireEvent.change(input, { target: { value: '7' } });
    expect(price()).toHaveTextContent(/85\s000/);
    fireEvent.click(screen.getByRole('button', { name: '0,5 kg' }));
    expect(input).toHaveValue('0,5');
    expect(price()).toHaveTextContent(/25\s000/);
    fireEvent.click(screen.getByRole('button', { name: 'Oshirish' }));
    expect(input).toHaveValue('1');
    expect(price()).toHaveTextContent(/30\s000/);
    fireEvent.click(screen.getByRole('button', { name: 'Kamaytirish' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kamaytirish' }));
    expect(input).toHaveValue('0,1');
  });

  it('tarifdan tashqari og‘irlikda narx chiqmaydi va nusxalash ogohlantiradi', async () => {
    setup();
    const input = await screen.findByRole('textbox', { name: "Og'irlik, kg" });
    fireEvent.change(input, { target: { value: '45' } });
    expect(price()).toHaveTextContent('—');
    expect(screen.getByText('Tarifdan tashqari')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Natijani nusxalash' }));
    expect(await screen.findByText("Og'irlikni kiriting")).toBeInTheDocument();
  });

  it("«Tariflarni o'zgartirish» — tarif bo'limi hali yo'q: o'chiq tugma, izohi bilan", async () => {
    setup();
    await screen.findByRole('heading', { name: "1. Og'irlik" });
    const btn = screen.getByRole('button', { name: "Tariflarni o'zgartirish" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('title', "Tariflar sozlamasi tez orada qo'shiladi");
    expect(screen.queryByRole('link', { name: "Tariflarni o'zgartirish" })).not.toBeInTheDocument();
  });
});
