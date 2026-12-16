import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeAdmin } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { renderRoutes } from '@/test/renderWithProviders';
import DeliveryPage from './DeliveryPage';
import DeliveryWorksPage from './DeliveryWorksPage';

function setup(admin = true) {
  return renderWithProviders(<DeliveryPage />, {
    route: '/delivery',
    path: '/delivery',
    ...(admin ? { user: makeAdmin() } : { permissions: ['orders.create'] }),
  });
}

const table = () => screen.getAllByRole('table')[0]!;
const bodyRows = () => within(table()).getAllByRole('row').slice(1);

describe('DeliveryPage', () => {
  it("namuna belgisi, ko'rsatkichlar va guruhlangan yetkazishlar chiziladi", async () => {
    setup();
    expect(await screen.findByText("Namuna ma'lumot")).toBeInTheDocument();
    expect(await screen.findByText('2 142 000')).toBeInTheDocument();
    expect(screen.getByText('1 ta kam naqd')).toBeInTheDocument();
    // 10 yetkazish + 2 guruh sarlavhasi
    expect(bodyRows()).toHaveLength(12);
    expect(screen.getByText('Z1296')).toBeInTheDocument();
  });

  it("holat chipi jadvalni suzadi va guruh sarlavhalarini yashiradi; bo'sh holat", async () => {
    const { user } = setup();
    await screen.findByText('Z1296');
    await user.click(screen.getByRole('button', { name: /^Qaytdi/ }));
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByText('Z1278')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Kuryer' }), 'c1');
    expect(screen.getByText('Yetkazish topilmadi')).toBeInTheDocument();
  });

  it("«Yetkazish qo'shish» oynasi tekshiradi va yangi «Yo'lda» qatorini qo'shadi", async () => {
    const { user } = setup();
    await screen.findByText('Z1296');
    await user.click(screen.getByRole('button', { name: "Yetkazish qo'shish" }));
    const dialog = await screen.findByRole('dialog', { name: 'Kuryerga berish' });
    const address = within(dialog).getByLabelText('Manzil');
    await user.clear(address);
    await user.click(within(dialog).getByRole('button', { name: 'Kuryerga berish' }));
    expect(within(dialog).getByText('Manzilni kiriting')).toBeInTheDocument();
    await user.type(address, 'Yunusobod 1-uy');
    await user.click(within(dialog).getByRole('button', { name: 'Kuryerga berish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Yunusobod 1-uy')).toBeInTheDocument();
    expect(screen.getByText('Z1298')).toBeInTheDocument();
  });

  it('pul qabul qilinsa kuryer naqdi va jami kamayadi', async () => {
    const { user } = setup();
    await screen.findByText('Z1296');
    await user.click(screen.getByRole('button', { name: 'Pul qabul qilish: Sardor Rahimov' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pul qabul qilish' });
    const amount = within(dialog).getByLabelText("Qabul qilingan summa (so'm)");
    expect(amount).toHaveValue('412 000');
    await user.clear(amount);
    await user.type(amount, '12000');
    await user.click(within(dialog).getByRole('button', { name: 'Pulni qabul qilish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText("400 000 so'm")).toBeInTheDocument();
    expect(screen.getByText('2 130 000')).toBeInTheDocument();
  });

  it("«Usta ishlari» — alohida sahifa (havola-tab): tasdiqlash va ish qo'shish", async () => {
    const { user, router } = renderRoutes(
      [
        { path: '/delivery', element: <DeliveryPage /> },
        { path: '/delivery/works', element: <DeliveryWorksPage /> },
      ],
      { route: '/delivery', user: makeAdmin() },
    );
    await screen.findByText('Z1296');
    const nav = screen.getByRole('navigation', { name: "Sahifa bo'limi" });
    expect(within(nav).getByRole('link', { name: /Yetkazishlar\s*4/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await user.click(within(nav).getByRole('link', { name: /Usta ishlari/ }));
    expect(router.state.location.pathname).toBe('/delivery/works');
    expect(await screen.findByText('Ustalar oyligi')).toBeInTheDocument();
    expect(screen.queryByText('Z1296')).not.toBeInTheDocument();
    // standart «Shu oy» — hamma 7 ish; «Bugun» — 15-dekabrdagi 4 ta
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(8);
    await user.click(screen.getByRole('button', { name: 'Bugun' }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: 'Shu oy' }));
    await user.click(screen.getByRole('button', { name: /^Tasdiq kutilmoqda/ }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4);
    const [first] = screen.getAllByRole('button', { name: 'Tasdiqlash' });
    await user.click(first!);
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: "Ish qo'shish" }));
    const dialog = await screen.findByRole('dialog', { name: "Ish qo'shish" });
    await user.selectOptions(within(dialog).getByLabelText('Ish nomi'), 'other');
    await user.type(within(dialog).getByLabelText('Mijoz va mashina'), 'Rustam, Cobalt');
    await user.clear(within(dialog).getByLabelText("Summa (so'm)"));
    await user.click(within(dialog).getByRole('button', { name: 'Ishni saqlash' }));
    expect(within(dialog).getByText('Summani raqam bilan yozing')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Summa (so'm)"), '30 000');
    await user.click(within(dialog).getByRole('button', { name: 'Ishni saqlash' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Rustam')).toBeInTheDocument();
  });
});

describe('Kuryer va usta — tuzatishlar', () => {
  it("«Bugun / 7 kun / Shu oy» ro'yxatni sana bo'yicha suzadi (F-08)", async () => {
    const { user } = setup();
    await screen.findByText('Z1296');
    expect(screen.queryByText('Z1270')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '7 kun' }));
    expect(screen.getByText('Z1270')).toBeInTheDocument(); // 13-dekabr
    expect(screen.getByText('Z1266')).toBeInTheDocument(); // 11-dekabr
    expect(screen.queryByText('Z1241')).not.toBeInTheDocument(); // 2-dekabr
    await user.click(screen.getByRole('button', { name: 'Shu oy' }));
    expect(screen.getByText('Z1241')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bugun' }));
    expect(bodyRows()).toHaveLength(12);
  });

  it('pul qabul qilishda 0 — alohida xabar (F-16)', async () => {
    const { user } = setup();
    await screen.findByText('Z1296');
    await user.click(screen.getByRole('button', { name: 'Pul qabul qilish: Sardor Rahimov' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pul qabul qilish' });
    const amount = within(dialog).getByLabelText("Qabul qilingan summa (so'm)");
    await user.clear(amount);
    await user.type(amount, '0');
    await user.click(within(dialog).getByRole('button', { name: 'Pulni qabul qilish' }));
    expect(within(dialog).getByText("Summa 0 dan katta bo'lsin")).toBeInTheDocument();
  });

  it("o'zgartirilgan forma «Bekor qilish»da tasdiq so'raydi, o'zgarmagani darhol yopiladi", async () => {
    const { user } = setup();
    await screen.findByText('Z1296');
    await user.click(screen.getByRole('button', { name: 'Pul qabul qilish: Sardor Rahimov' }));
    let dialog = await screen.findByRole('dialog', { name: 'Pul qabul qilish' });
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Pul qabul qilish: Sardor Rahimov' }));
    dialog = await screen.findByRole('dialog', { name: 'Pul qabul qilish' });
    await user.type(within(dialog).getByLabelText("Qabul qilingan summa (so'm)"), '1');
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    const confirm = await screen.findByRole('dialog', { name: "O'zgarishlar saqlanmagan" });
    await user.click(within(confirm).getByRole('button', { name: 'Davom etish' }));
    expect(screen.getByRole('dialog', { name: 'Pul qabul qilish' })).toBeInTheDocument();
  });

  it("tasdiqlangan usta ishi tasdiq bilan o'chiriladi va oylikdan ayiriladi (F-09)", async () => {
    const { user } = renderWithProviders(<DeliveryWorksPage />, {
      route: '/delivery/works',
      path: '/delivery/works',
      user: makeAdmin(),
    });
    expect(await screen.findByText('26 ta · 1 380 000')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: "O'chirish: Tormoz suyuqligi almashtirish" }),
    );
    const dialog = await screen.findByRole('dialog', { name: "Ishni o'chirish" });
    expect(dialog).toHaveTextContent("60 000 so'm ayiriladi");
    await user.click(within(dialog).getByRole('button', { name: "O'chirish" }));
    expect(await screen.findByText('25 ta · 1 320 000')).toBeInTheDocument();
  });
});

describe("Kuryer va usta — rol bo'yicha (operator: orders.create, orders.deliver yo'q)", () => {
  it("«Usta ishlari» tabi va kuryer haqi (zona narxi) ko'rinmaydi", async () => {
    setup(false);
    await screen.findByText('Z1296');
    const nav = screen.getByRole('navigation', { name: "Sahifa bo'limi" });
    expect(within(nav).queryByRole('link', { name: /Usta ishlari/ })).not.toBeInTheDocument();
    expect(within(table()).queryByRole('columnheader', { name: 'Haqi' })).not.toBeInTheDocument();
    expect(screen.queryByText('haq')).not.toBeInTheDocument();
  });

  it('admin: «Usta ishlari» tabi va «Haqi» ustuni bor', async () => {
    setup(true);
    await screen.findByText('Z1296');
    const nav = screen.getByRole('navigation', { name: "Sahifa bo'limi" });
    expect(within(nav).getByRole('link', { name: /Usta ishlari/ })).toBeInTheDocument();
    expect(within(table()).getByRole('columnheader', { name: 'Haqi' })).toBeInTheDocument();
  });
});

describe('Kuryer va usta — yuklanish', () => {
  it("ma'lumot kelguncha sarlavha va tablar joyida, mazmun o'rnida skelet (spinner emas)", async () => {
    setup();
    const skeleton = screen.getByRole('status', { name: 'Kuryer va usta' });
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: "Sahifa bo'limi" })).toBeInTheDocument();
    expect(await screen.findByText('Z1296')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Kuryer va usta' })).not.toBeInTheDocument();
  });
});
