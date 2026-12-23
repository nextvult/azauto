import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, apiErrorOf, http, HttpResponse, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import AiPage from './AiPage';
import PhonePage from './PhonePage';
import SmsPage from './SmsPage';
import TelegramPage from './TelegramPage';

const I = `${API}/integrations`;
const admin = () => makeUser({ role: 'ADMIN' });

/** Kalitlar yo'q (sinov rejimi, bo'sh baza) — haqiqiy API javoblari shakli. */
function emptyBackend() {
  server.use(
    http.get(`${API}/settings`, () => HttpResponse.json({ items: [] })),
    http.get(`${I}`, () => HttpResponse.json({ items: [] })),
    http.get(`${API}/channel-accounts`, () => HttpResponse.json({ items: [] })),
    http.get(`${API}/lead-sources`, () => HttpResponse.json({ items: [] })),
    http.get(`${API}/automation/rules/:key`, ({ params }) =>
      HttpResponse.json({ key: params.key, enabled: true, version: 1, canDisable: true }),
    ),
    http.get(`${I}/sms/status`, () =>
      HttpResponse.json({
        connected: false,
        integrationId: null,
        status: null,
        from: null,
        balanceUzs: null,
        sentThisMonth: 0,
        lastError: null,
        templates: [],
      }),
    ),
    http.get(`${I}/sms/stats`, () =>
      HttpResponse.json({ date: '2026-12-23', sent: 0, parts: 0, skipped: {}, byKind: {} }),
    ),
    http.get(`${I}/ai/status`, () =>
      HttpResponse.json({
        connected: false,
        status: null,
        models: { main: 'claude-sonnet', fast: 'claude-haiku' },
        budgetUsd: null,
        month: { requests: 0, costUsd: 0, byTask: [] },
        lastError: null,
      }),
    ),
    http.get(`${API}/telephony/devices`, () => HttpResponse.json({ items: [] })),
    http.get(`${API}/telephony/app/apk`, () => apiErrorOf('TEL_APK_NOT_BUILT')),
    http.get(`${API}/users`, () => HttpResponse.json({ items: [], nextCursor: null })),
  );
}

describe("9-modul sozlama sahifalari (kalitlar yo'q)", () => {
  it('SMS: «Ulanmagan» holati, Eskiz xatosi kodi bo`yicha matn bilan chiqadi', async () => {
    emptyBackend();
    server.use(http.post(`${I}/sms`, () => apiErrorOf('SMS_AUTH_FAILED')));
    renderWithProviders(<SmsPage />, { user: admin() });
    expect(await screen.findByText('Ulanmagan')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Eskiz email'), { target: { value: 'a@b.uz' } });
    fireEvent.change(screen.getByLabelText('Parol'), { target: { value: 'x' } });
    fireEvent.change(screen.getByLabelText("Jo'natuvchi nomi (nik)"), {
      target: { value: '4546' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Saqlash' })[0]!);
    expect(await screen.findByText("Eskiz login yoki parol noto'g'ri")).toBeInTheDocument();
  });

  it('AI: kalit sk-ant- bilan boshlanmasa xato va tugma o`chiq; tekshirish ulanmaganda o`chiq', async () => {
    emptyBackend();
    renderWithProviders(<AiPage />, { user: admin() });
    const input = await screen.findByLabelText('Anthropic API kaliti');
    expect(screen.getByText('Ulanmagan')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(screen.getByText('AI kaliti sk-ant- bilan boshlanishi kerak')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Saqlash' })[0]).toBeDisabled();
    expect(screen.getByRole('button', { name: '⚡ Ulanishni tekshirish' })).toBeDisabled();
  });

  it('Telegram: sinov rejimida ulash INTEGRATION_DISABLED matnini ko`rsatadi', async () => {
    emptyBackend();
    server.use(http.post(`${I}/telegram-bot`, () => apiErrorOf('INTEGRATION_DISABLED')));
    renderWithProviders(<TelegramPage />, { user: admin() });
    fireEvent.change(await screen.findByLabelText('Bot tokeni'), {
      target: { value: '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ulash' }));
    expect(await screen.findByText("Ulanish o'chirilgan")).toBeInTheDocument();
  });

  it('Telefon: APK yuklanmagan ogohlantirishi, bo`sh qurilmalar, ulash kodi', async () => {
    emptyBackend();
    const staffId = '7b3f1c1e-5d0a-4c1b-9a51-2b0c6f0b1a11';
    server.use(
      http.get(`${API}/users`, () =>
        HttpResponse.json({
          items: [{ id: staffId, name: 'Aziz', isActive: true }],
          nextCursor: null,
        }),
      ),
      http.post(`${API}/telephony/devices/pairing-codes`, () =>
        HttpResponse.json(
          { code: '123456', expiresAt: '2026-12-23T10:15:00.000Z' },
          { status: 201 },
        ),
      ),
    );
    renderWithProviders(<PhonePage />, { user: admin() });
    expect(await screen.findByText('APK fayli yuklanmagan')).toBeInTheDocument();
    expect(screen.getByText("Ulangan telefon yo'q")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('option', { name: 'Aziz' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Xodim'), { target: { value: staffId } });
    fireEvent.change(screen.getByLabelText('Liniya (raqam)'), {
      target: { value: '+998901234567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ulash kodi olish' }));
    expect(await screen.findByText('123456')).toBeInTheDocument();
  });
});
