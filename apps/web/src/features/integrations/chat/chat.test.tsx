import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { API, apiErrorOf, http, HttpResponse, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ClientCall } from './ClientCall';
import { ComposerAi } from './ComposerAi';
import { MessageAssist, type MessageAssistProps } from './MessageAssist';
import { RingingPopup } from './RingingPopup';
import { resetRinging, ringEnded, ringStarted } from './ringing';

const admin = () => makeUser({ role: 'ADMIN' });
const CLIENT = '0b8f3c2e-1d4a-4c5b-9e6f-7a8b9c0d1e2f';
const CALL = '1c9f4d3e-2e5b-4d6c-8f70-8b9cad1e2f30';

afterEach(() => resetRinging());

describe('Chat AI tugmalari ✨ 📝 🔎 (2.15.1)', () => {
  it('✨ taklif maydonga qo`yiladi (yuborilmaydi), maydondagi matn ishora sifatida ketadi', async () => {
    let body: unknown = null;
    server.use(
      http.post(`${API}/conversations/${CLIENT}/ai/suggest`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ text: 'Assalomu alaykum! Bor, 250 000 so`m.' });
      }),
    );
    const onText = vi.fn();
    renderWithProviders(
      <ComposerAi clientId={CLIENT} targetKey="tg:1" text="narxini ayt" onText={onText} />,
      { user: admin() },
    );
    fireEvent.click(screen.getByRole('button', { name: '✨ Javob taklifi' }));
    await waitFor(() =>
      expect(onText).toHaveBeenCalledWith('Assalomu alaykum! Bor, 250 000 so`m.'),
    );
    expect(body).toEqual({ hint: 'narxini ayt', targetKey: 'tg:1' });
  });

  it('📝 xulosa oynada ko`rsatiladi', async () => {
    server.use(
      http.post(`${API}/conversations/${CLIENT}/ai/summarize`, () =>
        HttpResponse.json({ text: 'Mijoz old kolodka so`radi', pendingTranscriptions: 0 }),
      ),
    );
    renderWithProviders(
      <ComposerAi clientId={CLIENT} targetKey={null} text="" onText={() => undefined} />,
      { user: admin() },
    );
    fireEvent.click(screen.getByRole('button', { name: '📝 Suhbat xulosasi' }));
    expect(await screen.findByText('Mijoz old kolodka so`radi')).toBeInTheDocument();
  });

  it('`ai.use` ruxsati bo`lmasa tugmalar yo`q', () => {
    renderWithProviders(
      <ComposerAi clientId={CLIENT} targetKey={null} text="" onText={() => undefined} />,
      { user: makeUser({ permissions: [] }) },
    );
    expect(screen.queryByRole('button', { name: '✨ Javob taklifi' })).toBeNull();
  });
});

const base: MessageAssistProps = {
  messageId: 'm1',
  type: 'VOICE',
  hasFile: true,
  callId: null,
  ownerId: null,
  transcript: null,
  transcriberAvailable: true,
};

describe('Ovoz → matn va murabbiy bahosi (9.11, 9.13)', () => {
  it('«📝 Matnga o`girish va tahlil» → so`rov → «o`girilmoqda»', async () => {
    server.use(
      http.post(`${API}/messages/m1/transcribe`, () =>
        HttpResponse.json({ status: 'PENDING' }, { status: 202 }),
      ),
    );
    renderWithProviders(<MessageAssist {...base} />, { user: admin() });
    fireEvent.click(screen.getByRole('button', { name: "📝 Matnga o'girish va tahlil" }));
    expect(await screen.findByText("📝 Matnga o'girilmoqda…")).toBeInTheDocument();
  });

  it('kalit yo`q (`transcriber.available = false`) — tugma yo`q; matn bo`lmagan tur — hech narsa', () => {
    const { unmount } = renderWithProviders(
      <MessageAssist {...base} transcriberAvailable={false} />,
      { user: admin() },
    );
    expect(screen.queryByRole('button')).toBeNull();
    unmount();
    renderWithProviders(<MessageAssist {...base} type="TEXT" />, { user: admin() });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('xato sababi va tayyor natija (🤖 AI tahlil, 📝 Matni)', () => {
    const { unmount } = renderWithProviders(
      <MessageAssist
        {...base}
        transcript={{ status: 'FAILED', text: null, analysis: null, error: 'BALANCE' }}
      />,
      { user: admin() },
    );
    expect(screen.getByText('Aisha balansi tugagan')).toBeInTheDocument();
    unmount();
    renderWithProviders(
      <MessageAssist
        {...base}
        transcript={{
          status: 'DONE',
          text: '1-ovoz: salom',
          analysis: 'Kolodka kerak',
          error: null,
        }}
      />,
      { user: admin() },
    );
    expect(screen.getByText('🤖 AI tahlil')).toBeInTheDocument();
    expect(screen.getByText('Kolodka kerak')).toBeInTheDocument();
    expect(screen.getByText('📝 Matni')).toBeInTheDocument();
  });

  it('qo`ng`iroq: 🎯 Suhbat bahosi (80+ yashil) yoki «🎯 Suhbatni baholash»', async () => {
    server.use(
      http.get(`${API}/coach/calls/${CALL}`, () =>
        HttpResponse.json({
          callId: CALL,
          score: 86,
          tone: 80,
          clarity: 90,
          talkShareStaff: 55,
          talkShareClient: 45,
          outcome: 'AGREED',
          strengths: ['Salomlashdi'],
          improvements: [{ text: 'Narxni asoslash', example: 'Bu brend 2 yil yuradi' }],
          summary: 'Yaxshi suhbat',
          createdAt: '2026-12-23T10:00:00.000Z',
        }),
      ),
    );
    const done = { status: 'DONE' as const, text: 'matn', analysis: null, error: null };
    const { unmount } = renderWithProviders(
      <MessageAssist {...base} type="CALL" callId={CALL} transcript={done} />,
      { user: admin() },
    );
    const score = await screen.findByRole('button', { name: '🎯 Suhbat bahosi · 86' });
    expect(score).toHaveAttribute('data-tone', 'good');
    fireEvent.click(score);
    expect(await screen.findByText('Narxni asoslash')).toBeInTheDocument();
    unmount();

    server.use(http.get(`${API}/coach/calls/${CALL}`, () => apiErrorOf('NOT_FOUND')));
    renderWithProviders(<MessageAssist {...base} type="CALL" callId={CALL} transcript={done} />, {
      user: admin(),
    });
    expect(await screen.findByRole('button', { name: '🎯 Suhbatni baholash' })).toBeInTheDocument();
  });
});

describe("Kiruvchi qo'ng'iroq oynachasi (9.10.3)", () => {
  it('ism, chiroyli raqam, «Kartani ochish»; ✕ dan keyin shu qo`ng`iroq qayta chiqmaydi', () => {
    renderWithProviders(<RingingPopup />, { user: admin() });
    act(() =>
      ringStarted({ callId: 'r1', phone: '+998901234567', clientId: CLIENT, clientName: 'Aziz' }),
    );
    expect(screen.getByText('Aziz')).toBeInTheDocument();
    expect(screen.getByText('+998 90 123 45 67')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kartani ochish' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Yopish' }));
    expect(screen.queryByText('Aziz')).toBeNull();
    act(() => ringStarted({ callId: 'r1', phone: '+998901234567' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('notanish raqam — «Yangi mijoz», karta tugmasi yo`q; ring_ended bilan yopiladi', () => {
    renderWithProviders(<RingingPopup />, { user: admin() });
    act(() => ringStarted({ callId: 'r2', phone: '+998935554433' }));
    expect(screen.getByText('Yangi mijoz')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kartani ochish' })).toBeNull();
    act(() => ringEnded({ callId: 'r2' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe("Kartadagi qo'ng'iroq (9.10.5, 9.10.6)", () => {
  it('boshqa xodim mijozi — sabab oynasi; natija oynasida «Javob bermadi» sanasiz saqlanmaydi', async () => {
    server.use(
      http.get(`${API}/clients/${CLIENT}`, () =>
        HttpResponse.json({ phones: [{ e164: '+998901234567', isPrimary: true }] }),
      ),
      http.post(`${API}/telephony/dial`, () => apiErrorOf('INTERVENTION_REASON_REQUIRED')),
    );
    renderWithProviders(<ClientCall clientId={CLIENT} />, { user: admin() });
    const btn = screen.getByRole('button', { name: "📞 Qo'ng'iroq qilish" });
    await waitFor(() => expect(btn).toBeEnabled());
    fireEvent.click(btn);
    expect(await screen.findByText("Boshqa xodim mijoziga qo'ng'iroq")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Bekor qilish' })[0]!);

    fireEvent.click(screen.getByRole('button', { name: "Qo'ng'iroq natijasi" }));
    fireEvent.change(await screen.findByLabelText('Natija'), { target: { value: 'NO_ANSWER' } });
    expect(screen.getByRole('button', { name: 'Saqlash' })).toBeDisabled();
  });
});
