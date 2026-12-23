import { screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { uuid } from '@/lib/uuid';
import { API, apiError, http, HttpResponse, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { resetConversationsState } from '../testing/reset';
import type { MessageFile } from '../types';
import { ChatView } from './ChatPane';
import {
  CLIENT_ID,
  isoAt,
  makeDetail,
  makeTarget,
  msg,
  REASONS,
  resetChatState,
  setupChat,
} from './testing/fixtures';

// Forward (2.7.6), mas'ulni o'zgartirish (1.9.7), sarlavha menyusi (2.5.7) va pufak turlari (manba 2.2).

const ME = makeUser({ name: 'Men' });
const OTHER = { id: uuid(), name: 'Bobur' };

afterEach(() => {
  vi.restoreAllMocks();
  resetChatState();
  resetConversationsState();
});

function renderView(o: { permissions?: string[]; dealActions?: ReactNode } = {}) {
  return renderWithProviders(<ChatView clientId={CLIENT_ID} dealActions={o.dealActions} />, {
    route: `/inbox/${CLIENT_ID}`,
    path: '/inbox/:id',
    user: ME,
    ...(o.permissions ? { permissions: o.permissions as never } : {}),
  });
}

const bubble = (text: string) => screen.getByRole('article', { name: text });

describe('Forward — boshqa mijozga yuborish (2.7.6)', () => {
  const TO = '44444444-4444-4444-8444-444444444444';

  function setupForward(o: { needReason?: boolean } = {}) {
    const src = msg({ text: 'Manzil: Chilonzor' });
    setupChat({
      history: [
        src,
        msg({
          text: 'ichki',
          direction: 'INTERNAL',
          type: 'NOTE',
          authorType: 'USER',
          author: OTHER,
        }),
      ],
    });
    const forwarded: unknown[] = [];
    server.use(
      http.get(`${API}/clients`, () => HttpResponse.json({ items: [{ id: TO, name: 'Vali' }] })),
      http.get(`${API}/conversations/${TO}`, () =>
        HttpResponse.json(
          makeDetail({
            client: { ...makeDetail().client, id: TO, name: 'Vali' },
            owner: o.needReason ? OTHER : null,
            compose: {
              ...makeDetail().compose,
              targets: [
                makeTarget({
                  key: 'SMS:a:x',
                  channel: 'SMS',
                  identityId: null,
                  address: '+998901112233',
                }),
              ],
              defaultTargetKey: 'SMS:a:x',
              reason: { required: !!o.needReason, givenToday: false },
              reasons: o.needReason ? REASONS : [],
            },
          }),
        ),
      ),
      http.post(`${API}/messages/${src.id}/forward`, async ({ request }) => {
        forwarded.push(await request.json());
        return HttpResponse.json({ messages: [] }, { status: 201 });
      }),
    );
    return { src, forwarded };
  }

  it("mijoz qidiriladi, kanal tanlanadi va yuboriladi; ichki izohda forward yo'q", async () => {
    const { forwarded } = setupForward();
    const { user } = renderView();
    await screen.findByText('Manzil: Chilonzor');

    await user.click(within(bubble('ichki')).getByRole('button', { name: 'Xabar amallari' }));
    expect(
      screen.queryByRole('menuitem', { name: 'Boshqa mijozga yuborish' }),
    ).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(
      within(bubble('Manzil: Chilonzor')).getByRole('button', { name: 'Xabar amallari' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Boshqa mijozga yuborish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Boshqa mijozga yuborish' });
    await user.type(within(dialog).getByRole('searchbox'), 'Val');
    await user.click(await within(dialog).findByRole('button', { name: 'Vali' }));
    expect(await within(dialog).findByRole('combobox')).toHaveValue('SMS:a:x');
    await user.click(within(dialog).getByRole('button', { name: 'Yuborish' }));

    await waitFor(() => expect(forwarded).toHaveLength(1));
    expect(forwarded[0]).toMatchObject({
      toClientId: TO,
      expectedOwnerId: null,
      target: { channel: 'SMS', address: '+998901112233' },
    });
    expect(await screen.findByText('Xabar yuborildi')).toBeInTheDocument();
  });

  it("boshqa mas'ulning mijoziga — sabab majburiy (2.8)", async () => {
    const { forwarded } = setupForward({ needReason: true });
    const { user } = renderView();
    await screen.findByText('Manzil: Chilonzor');
    await user.click(
      within(bubble('Manzil: Chilonzor')).getByRole('button', { name: 'Xabar amallari' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Boshqa mijozga yuborish' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('searchbox'), 'Val');
    await user.click(await within(dialog).findByRole('button', { name: 'Vali' }));
    await within(dialog).findByText('Vali');

    await user.click(within(dialog).getByRole('button', { name: 'Yuborish' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('izoh majburiy');
    expect(forwarded).toHaveLength(0);

    const [, reasonSelect] = within(dialog).getAllByRole('combobox');
    await user.selectOptions(reasonSelect!, 'OWNER_AWAY');
    await user.click(within(dialog).getByRole('button', { name: 'Yuborish' }));
    await waitFor(() => expect(forwarded).toHaveLength(1));
    expect(forwarded[0]).toMatchObject({
      expectedOwnerId: OTHER.id,
      interventionReason: { code: 'OWNER_AWAY' },
    });
  });
});

describe("Sarlavha — mas'ul, menyu, qabul qilish (manba 2.1, 2.13)", () => {
  it("mas'ulni o'zgartirish: sabab majburiy, `POST /clients/assign`", async () => {
    const assigned: unknown[] = [];
    const aziz = { id: uuid(), name: 'Aziz', role: 'OPERATOR', isActive: true };
    server.use(
      http.get(`${API}/users`, () => HttpResponse.json({ items: [aziz], nextCursor: null })),
      http.post(`${API}/clients/assign`, async ({ request }) => {
        assigned.push(await request.json());
        return HttpResponse.json({ updated: 1 });
      }),
    );
    setupChat({});
    const { user } = renderView({ permissions: ['clients.assign', 'users.readBasic'] });
    await user.click(await screen.findByRole('button', { name: 'Yana' }));
    await user.click(await screen.findByRole('menuitem', { name: "Mas'ulni o'zgartirish" }));
    const dialog = await screen.findByRole('dialog', { name: "Mas'ulni o'zgartirish" });
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    expect(within(dialog).getAllByText('Majburiy maydon')).toHaveLength(2);

    await within(dialog).findByRole('option', { name: 'Aziz' });
    await user.selectOptions(within(dialog).getByRole('combobox'), aziz.id);
    await user.type(within(dialog).getByRole('textbox'), "Ta'tilga ketdi");
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(assigned).toHaveLength(1));
    expect(assigned[0]).toEqual({
      clientIds: [CLIENT_ID],
      ownerId: aziz.id,
      reason: "Ta'tilga ketdi",
    });
    expect(await screen.findByText("Mas'ul o'zgartirildi")).toBeInTheDocument();
  });

  it("«O'qilmagan deb belgilash» — `POST …/unread` va chat yopiladi", async () => {
    setupChat({});
    const unread = vi.fn();
    server.use(
      http.post(`${API}/conversations/${CLIENT_ID}/unread`, () => {
        unread();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, router } = renderView();
    await user.click(await screen.findByRole('button', { name: 'Yana' }));
    await user.click(await screen.findByRole('menuitem', { name: "O'qilmagan deb belgilash" }));
    await waitFor(() => expect(unread).toHaveBeenCalled());
    await waitFor(() => expect(router.state.location.pathname).toBe('/inbox'));
  });

  it("«⋮ → Yopish» chatni yopadi; `dealActions` slot ko'rsatiladi", async () => {
    setupChat({});
    const { user, router } = renderView({ dealActions: <span>bosqich-slot</span> });
    expect(await screen.findByText('bosqich-slot')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yana' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Yopish' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/inbox'));
  });

  it('«Qabul qilish» poygada yutqazsa — kim olgani aytiladi', async () => {
    const dealId = uuid();
    server.use(
      http.post(`${API}/deals/${dealId}/accept`, () =>
        apiError(409, 'DEAL_ALREADY_TAKEN', { ownerId: OTHER.id, ownerName: OTHER.name }),
      ),
    );
    setupChat({
      detail: makeDetail({
        activeDeal: {
          id: dealId,
          number: 1,
          status: 'UNSORTED',
          stageId: null,
          needsReply: true,
          version: 0,
        },
      }),
    });
    const { user } = renderView();
    await user.click(await screen.findByRole('button', { name: 'Qabul qilish' }));
    expect(await screen.findByText('Murojaatni Bobur allaqachon olgan')).toBeInTheDocument();
  });
});

describe('Pufak turlari (manba 2.2)', () => {
  it("qo'ng'iroq, joylashuv, kontakt, o'chirilgan, tahrirlangan, fayl turlari, iqtibos", async () => {
    const file = (
      over: Pick<MessageFile, 'name' | 'mime' | 'url'> & Partial<MessageFile>,
    ): MessageFile => ({
      id: uuid(),
      size: 2048,
      kind: 'FILE',
      status: 'READY' as const,
      previewUrl: null,
      width: null,
      height: null,
      durationSec: null,
      ...over,
    });
    const orig = msg({ text: 'asl xabar', occurredAt: isoAt(20) });
    setupChat({
      history: [
        orig,
        msg({
          type: 'CALL',
          text: null,
          payload: { result: 'MISSED', durationSec: 65 },
          occurredAt: isoAt(10),
        }),
        msg({
          type: 'LOCATION',
          text: null,
          payload: { lat: 41.3, lng: 69.2, label: "Do'kon" },
          occurredAt: isoAt(9),
        }),
        msg({
          type: 'CONTACT',
          text: null,
          payload: { name: 'Sardor', phones: ['+998901234567'] },
          occurredAt: isoAt(8),
        }),
        msg({ text: null, clientDeleted: true, occurredAt: isoAt(7) }),
        msg({
          text: "o'chgan matn",
          clientDeleted: true,
          editedAt: isoAt(6),
          occurredAt: isoAt(6),
        }),
        msg({
          text: null,
          type: 'VIDEO',
          file: file({ name: 'v.mp4', mime: 'video/mp4', url: '/v.mp4' }),
          occurredAt: isoAt(5),
        }),
        msg({
          text: null,
          type: 'AUDIO',
          file: file({ name: 'a.ogg', mime: 'audio/ogg', url: '/a.ogg' }),
          occurredAt: isoAt(4),
        }),
        msg({
          text: null,
          type: 'FILE',
          file: file({ name: 'hisob.pdf', mime: 'application/pdf', url: '/h.pdf' }),
          occurredAt: isoAt(3),
        }),
        msg({
          text: null,
          type: 'FILE',
          file: file({ name: 'x.pdf', mime: 'application/pdf', url: null, status: 'FAILED' }),
          occurredAt: isoAt(2),
        }),
        msg({
          text: 'javob',
          direction: 'OUT',
          authorType: 'AI',
          status: 'SENT',
          address: '@ali',
          ownerAtSend: { id: OTHER.id, name: OTHER.name },
          warnings: ['Kanal sekin'],
          replyTo: { id: orig.id, type: 'TEXT', text: 'asl xabar', authorType: 'CLIENT' },
          occurredAt: isoAt(1),
        }),
      ],
    });
    const { user } = renderView();
    await screen.findByRole('article', { name: 'asl xabar' });
    expect(
      screen.getByText(/Kiruvchi qo'ng'iroq · o'tkazib yuborildi · 1 daq 5 s/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Do'kon/ })).toHaveAttribute(
      'href',
      'https://maps.google.com/?q=41.3,69.2',
    );
    expect(screen.getByText(/Sardor \+998901234567/)).toBeInTheDocument();
    expect(screen.getByText("Mijoz bu xabarni o'chirdi")).toBeInTheDocument();
    expect(screen.getByText("(mijoz o'chirdi)")).toBeInTheDocument();
    expect(screen.getByTitle('Tahrirlangan')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /hisob\.pdf · 2 KB/ })).toHaveAttribute(
      'href',
      '/h.pdf',
    );
    expect(screen.getByText("Faylni yuklab bo'lmadi")).toBeInTheDocument();
    expect(screen.getByLabelText('a.ogg', { selector: 'audio' })).toHaveAttribute('src', '/a.ogg');
    const out = bubble('javob');
    expect(within(out).getByText('AI')).toBeInTheDocument();
    expect(within(out).getByText("mas'ul: Bobur")).toBeInTheDocument();
    expect(within(out).getByText(/→ @ali/)).toBeInTheDocument();
    expect(within(out).getByText('Kanal sekin')).toBeInTheDocument();

    // Iqtibos asl xabarga olib boradi; «Nusxalash» — clipboard.
    await user.click(within(out).getByTitle("Asl xabarga o'tish"));
    await waitFor(() => expect(bubble('asl xabar')).toHaveAttribute('data-highlighted', 'true'));
    await user.click(within(out).getByRole('button', { name: 'Xabar amallari' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Nusxalash' }));
    await waitFor(async () => expect(await navigator.clipboard.readText()).toBe('javob'));
  });
});
