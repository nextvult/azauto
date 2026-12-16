import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { apiError, apiErrorOf, http, HttpResponse, makeUser, server, TestI18n } from '@/test';
import { renderRoutes, renderWithProviders } from '@/test/renderWithProviders';
import { PublicForm } from './PublicForm';
import PublicFormPage from './PublicFormPage';
import { publicFormRoutes } from './routes';
import { makePublicForm, PUBLIC_FORMS, publicFormHandlers, SLUG } from './testing/factories';

/**
 * Router, QueryClient va auth provayderlarisiz chiziladi — ochiq forma ularga bog'liq emasligini
 * ham tekshiradi (F.8.4: alohida yengil kirish nuqtasi).
 */
function setup(slug: string = SLUG, locale?: 'uz' | 'ru') {
  const user = userEvent.setup();
  const utils = render(
    <TestI18n>
      <PublicForm slug={slug} locale={locale} />
    </TestI18n>,
  );
  return { user, ...utils };
}

const honeypotInput = (c: HTMLElement) =>
  c.querySelector<HTMLInputElement>('input[name="website"]')!;

describe('PublicForm (F.8.4)', () => {
  it('T28: maydonlar dinamik chiziladi; honeypot bo‘sh yuboriladi; muvaffaqiyat ekrani', async () => {
    const { handlers, submitted } = publicFormHandlers(
      makePublicForm({ logoUrl: '/files/logo.png', companyName: 'Avto' }),
    );
    server.use(...handlers);
    const { user, container } = setup();

    expect(await screen.findByRole('heading', { name: 'Ariza qoldiring' })).toBeInTheDocument();
    expect(screen.getByText("Operatorimiz tez orada siz bilan bog'lanadi.")).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Avto' })).toHaveAttribute('src', '/files/logo.png');
    const name = screen.getByRole('textbox', { name: /^Ism/ });
    const phone = screen.getByRole('textbox', { name: /^Telefon/ });
    const note = screen.getByRole('textbox', { name: /^Izoh/ });
    expect(name).toHaveAttribute('aria-required', 'true');
    expect(note).not.toHaveAttribute('aria-required');
    expect(note.tagName).toBe('TEXTAREA');
    // Manba 3.4: telefon «+998 » bilan boshlanadi.
    expect(phone).toHaveValue('+998 ');
    expect(phone).toHaveAttribute('type', 'tel');
    // Honeypot odamga ko'rinmaydi va fokus olmaydi.
    expect(honeypotInput(container).closest('[aria-hidden="true"]')).not.toBeNull();
    expect(honeypotInput(container)).toHaveAttribute('tabindex', '-1');

    await user.type(name, '  Ali  ');
    await user.type(phone, '90 123 45 67');
    await user.click(screen.getByRole('button', { name: 'Yuborish' }));

    expect(
      await screen.findByText("✅ Rahmat! Arizangiz qabul qilindi. Tez orada qo'ng'iroq qilamiz."),
    ).toBeInTheDocument();
    expect(submitted).toHaveLength(1);
    expect(submitted[0]!.body).toEqual({
      name: 'Ali',
      phone: '+998 90 123 45 67',
      note: '',
      website: '',
    });
    // Tokensiz (F.8.4: `api.publicPost`).
    expect(submitted[0]!.authorization).toBeNull();
    expect(document.title).toBe('Ariza qoldiring');
  });

  it("T28: bot honeypot'ni to'ldirsa qiymat o'zgarmay yuboriladi (server jim tashlaydi)", async () => {
    const { handlers, submitted } = publicFormHandlers();
    server.use(...handlers);
    const { user, container } = setup();
    await user.type(await screen.findByRole('textbox', { name: /^Ism/ }), 'Bot');
    await user.type(screen.getByRole('textbox', { name: /^Telefon/ }), '901234567');
    await user.type(honeypotInput(container), 'http://spam');
    await user.click(screen.getByRole('button', { name: 'Yuborish' }));
    await waitFor(() => expect(submitted).toHaveLength(1));
    expect(submitted[0]!.body.website).toBe('http://spam');
  });

  it("majburiy maydon va telefon mijoz tomonida tekshiriladi — so'rov ketmaydi", async () => {
    const { handlers, submitted } = publicFormHandlers();
    server.use(...handlers);
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: 'Yuborish' }));
    // Faqat «+998 » qolgan telefon — bo'sh hisoblanadi.
    expect(screen.getByRole('textbox', { name: /^Ism/ })).toHaveAccessibleDescription(
      "Bu maydonni to'ldiring",
    );
    expect(screen.getByRole('textbox', { name: /^Telefon/ })).toHaveAccessibleDescription(
      "Bu maydonni to'ldiring",
    );
    expect(screen.getByRole('textbox', { name: /^Izoh/ })).not.toHaveAccessibleDescription();
    // A11y: fokus birinchi xato maydonga o'tadi.
    expect(screen.getByRole('textbox', { name: /^Ism/ })).toHaveFocus();

    await user.type(screen.getByRole('textbox', { name: /^Telefon/ }), '12');
    expect(screen.getByRole('textbox', { name: /^Telefon/ })).not.toHaveAccessibleDescription();
    await user.type(screen.getByRole('textbox', { name: /^Ism/ }), 'Ali');
    await user.click(screen.getByRole('button', { name: 'Yuborish' }));
    expect(screen.getByRole('textbox', { name: /^Telefon/ })).toHaveAccessibleDescription(
      "Telefon raqami noto'g'ri",
    );
    expect(screen.getByRole('textbox', { name: /^Telefon/ })).toHaveFocus();
    expect(submitted).toHaveLength(0);
  });

  it('ikki marta tez bosish — bitta so‘rov; muvaffaqiyatdan keyin fokus xabarda', async () => {
    const { handlers, submitted } = publicFormHandlers();
    server.use(...handlers);
    const { user } = setup();
    await user.type(await screen.findByRole('textbox', { name: /^Ism/ }), 'Ali');
    await user.type(screen.getByRole('textbox', { name: /^Telefon/ }), '901234567');
    const button = screen.getByRole('button', { name: 'Yuborish' });
    // Bir xil tick ichida (React qayta chizishidan oldin) uch marta.
    act(() => {
      button.click();
      button.click();
      button.click();
    });
    const success = await screen.findByText(
      "✅ Rahmat! Arizangiz qabul qilindi. Tez orada qo'ng'iroq qilamiz.",
    );
    expect(submitted).toHaveLength(1);
    await waitFor(() => expect(success.parentElement).toHaveFocus());
  });

  it('T28: 400 — server maydon xatolari maydonlarga joylanadi', async () => {
    const { handlers, submitted } = publicFormHandlers(makePublicForm(), () =>
      apiErrorOf('VALIDATION_ERROR', { fields: { phone: ['PHONE_INVALID'], name: ['X'] } }),
    );
    server.use(...handlers);
    const { user } = setup();
    await user.type(await screen.findByRole('textbox', { name: /^Ism/ }), 'Ali');
    await user.type(screen.getByRole('textbox', { name: /^Telefon/ }), '901234567');
    await user.click(screen.getByRole('button', { name: 'Yuborish' }));
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: /^Telefon/ })).toHaveAccessibleDescription(
        "Telefon raqami noto'g'ri",
      ),
    );
    expect(screen.getByRole('textbox', { name: /^Ism/ })).toHaveAccessibleDescription(
      "Qiymat noto'g'ri",
    );
    expect(submitted).toHaveLength(1);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it("T28: 429 — «Ko'p ariza yuborildi», forma qiymatlari saqlanadi, tugma qayta ochiladi", async () => {
    const { handlers } = publicFormHandlers(makePublicForm(), () =>
      apiError(429, 'RATE_LIMITED', undefined, { 'Retry-After': '600' }),
    );
    server.use(...handlers);
    const { user } = setup();
    await user.type(await screen.findByRole('textbox', { name: /^Ism/ }), 'Ali');
    await user.type(screen.getByRole('textbox', { name: /^Telefon/ }), '901234567');
    await user.click(screen.getByRole('button', { name: 'Yuborish' }));
    expect(
      await screen.findByText("Ko'p ariza yuborildi, keyinroq urinib ko'ring."),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Ism/ })).toHaveValue('Ali');
    expect(screen.getByRole('button', { name: 'Yuborish' })).toBeEnabled();
  });

  it('boshqa xato (500) — «Yuborilmadi, qayta urinib ko‘ring»', async () => {
    const { handlers } = publicFormHandlers(makePublicForm(), () => apiError(500, 'INTERNAL'));
    server.use(...handlers);
    const { user } = setup();
    await user.type(await screen.findByRole('textbox', { name: /^Ism/ }), 'Ali');
    await user.type(screen.getByRole('textbox', { name: /^Telefon/ }), '901234567');
    await user.click(screen.getByRole('button', { name: 'Yuborish' }));
    expect(await screen.findByText("Yuborilmadi, qayta urinib ko'ring.")).toBeInTheDocument();
  });

  it('T28: 404 FORM_NOT_FOUND (o‘chirilgan/to‘xtatilgan) — «Forma topilmadi»', async () => {
    server.use(http.get(`${PUBLIC_FORMS}/${SLUG}`, () => apiErrorOf('FORM_NOT_FOUND')));
    setup();
    expect(await screen.findByRole('heading', { name: 'Forma topilmadi' })).toBeInTheDocument();
  });

  it('T28: yuborishda 404 — forma shu orada to‘xtatilgan', async () => {
    const { handlers } = publicFormHandlers(makePublicForm(), () => apiErrorOf('FORM_NOT_FOUND'));
    server.use(...handlers);
    const { user } = setup();
    await user.type(await screen.findByRole('textbox', { name: /^Ism/ }), 'Ali');
    await user.type(screen.getByRole('textbox', { name: /^Telefon/ }), '901234567');
    await user.click(screen.getByRole('button', { name: 'Yuborish' }));
    expect(await screen.findByRole('heading', { name: 'Forma topilmadi' })).toBeInTheDocument();
  });

  it("noto'g'ri slug — so'rovsiz «Forma topilmadi»", async () => {
    let calls = 0;
    server.use(
      http.get(`${PUBLIC_FORMS}/:slug`, () => {
        calls += 1;
        return HttpResponse.json({});
      }),
    );
    setup('NOT-A-SLUG');
    expect(await screen.findByRole('heading', { name: 'Forma topilmadi' })).toBeInTheDocument();
    expect(calls).toBe(0);
    expect(document.title).toBe('Forma topilmadi');
  });

  it("yuklash xatosi (tarmoq/500) — qayta urinish; javob shakli noto'g'ri — topilmadi", async () => {
    let mode: 'fail' | 'bad' = 'fail';
    server.use(
      http.get(`${PUBLIC_FORMS}/${SLUG}`, () =>
        mode === 'fail' ? apiError(500, 'INTERNAL') : HttpResponse.json({ title: 1 }),
      ),
    );
    const { user } = setup();
    expect(
      await screen.findByText("Formani yuklab bo'lmadi", { exact: false }),
    ).toBeInTheDocument();
    mode = 'bad';
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByRole('heading', { name: 'Forma topilmadi' })).toBeInTheDocument();
  });

  it('til: ruscha (brauzer tili) — matnlar ruscha', async () => {
    const { handlers } = publicFormHandlers();
    server.use(...handlers);
    const { user } = setup(SLUG, 'ru');
    await user.click(await screen.findByRole('button', { name: 'Yuborish' }));
    expect(screen.getByRole('textbox', { name: /^Ism/ })).toHaveAccessibleDescription(
      'Заполните это поле',
    );
    expect(screen.getByRole('main')).toHaveAttribute('lang', 'ru');
  });

  it('marshrut: /f/:slug kirgan xodimda ham Shell’siz ochiladi, so‘rov tokensiz', async () => {
    const { handlers, submitted } = publicFormHandlers();
    server.use(...handlers);
    const { user } = renderRoutes(publicFormRoutes, {
      route: `/f/${SLUG}`,
      user: makeUser(),
    });
    await user.type(await screen.findByRole('textbox', { name: /^Ism/ }), 'Ali');
    await user.type(screen.getByRole('textbox', { name: /^Telefon/ }), '901234567');
    await user.click(screen.getByRole('button', { name: 'Yuborish' }));
    await waitFor(() => expect(submitted).toHaveLength(1));
    expect(submitted[0]!.authorization).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('PublicFormPage slug’ni URL’dan oladi (kirmagan mijoz)', async () => {
    const { handlers } = publicFormHandlers(makePublicForm({ title: 'Kolodka arizasi' }));
    server.use(...handlers);
    renderWithProviders(<PublicFormPage />, {
      route: `/f/${SLUG}`,
      path: '/f/:slug',
      user: null,
    });
    expect(await screen.findByRole('heading', { name: 'Kolodka arizasi' })).toBeInTheDocument();
  });
});
