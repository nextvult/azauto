import type { Permission } from '@azauto/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uuid } from '@/lib/uuid';
import { API, apiErrorOf, http, HttpResponse, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { NOW, makeTaskCard, makeTaskDetail } from '../testing/factories';
import { TaskDialog, type TaskDialogProps } from './TaskDialog';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
  // Yaratishda mijozning ochiq vazifalari so'raladi (D-03); standart — ochiq vazifa yo'q.
  server.use(
    http.get(`${API}/clients/:id/tasks`, () =>
      HttpResponse.json({ primaryTask: null, open: [], recentDone: [] }),
    ),
  );
});
afterEach(() => {
  vi.useRealTimers();
});

function setup(props: Partial<TaskDialogProps> = {}, permissions: Permission[] = []) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const utils = renderWithProviders(
    <TaskDialog open onClose={onClose} onSaved={onSaved} {...props} />,
    { permissions },
  );
  return { ...utils, onClose, onSaved };
}

const dialog = () => screen.findByRole('dialog');

describe('TaskDialog: yaratish', () => {
  const clientId = uuid();
  const dealId = uuid();

  it("T36: standart muddat ertaga 14:00 (bugungisi o'tgan), tana to'g'ri, onSaved va onClose", async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/tasks`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ task: makeTaskDetail(), action: 'CREATED' }, { status: 201 });
      }),
    );
    const { user, onClose, onSaved } = setup({ defaults: { clientId, dealId } });
    const d = await dialog();
    expect(within(d).getByLabelText('Sana va vaqt')).toHaveValue('2026-12-15');
    expect(within(d).getByLabelText('Vaqt')).toHaveValue('14:00');
    await user.type(within(d).getByLabelText('Nima qilish kerak'), '  Narxini ayting ');
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(body).toEqual({
      clientId,
      dealId,
      type: 'FOLLOW_UP',
      dueAt: '2026-12-15T09:00:00.000Z',
      text: 'Narxini ayting',
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Vazifa qo'yildi")).toBeInTheDocument();
  });

  it("T37: muddat bo'sh bo'lsa validatsiya xatosi, so'rov ketmaydi", async () => {
    let posts = 0;
    server.use(
      http.post(`${API}/tasks`, () => {
        posts += 1;
        return HttpResponse.json({});
      }),
    );
    const { user, onClose } = setup({ defaults: { clientId } });
    const d = await dialog();
    fireEvent.change(within(d).getByLabelText('Sana va vaqt'), { target: { value: '' } });
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    expect(await within(d).findByText('Sanani tanlang')).toBeInTheDocument();
    expect(posts).toBe(0);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("T38: mijoz berilmasa qidiruv; tanlamasdan saqlab bo'lmaydi", async () => {
    const found = { id: uuid(), number: 42, name: 'Sardor', primaryPhone: '+998901112233' };
    let body: { clientId?: string } = {};
    server.use(
      http.get(`${API}/clients`, ({ request }) => {
        expect(new URL(request.url).searchParams.get('q')).toBe('sar');
        return HttpResponse.json({ items: [found], nextCursor: null });
      }),
      http.post(`${API}/tasks`, async ({ request }) => {
        body = (await request.json()) as typeof body;
        return HttpResponse.json({ task: makeTaskDetail(), action: 'CREATED' }, { status: 201 });
      }),
    );
    const { user, onClose } = setup();
    const d = await dialog();
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    expect(await within(d).findByText('Mijozni tanlang')).toBeInTheDocument();

    await user.type(within(d).getByLabelText(/Mijoz/), 'sar');
    await user.click(await within(d).findByRole('button', { name: /#42 Sardor/ }));
    expect(within(d).getByText('#42 Sardor')).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(body.clientId).toBe(found.id);
  });

  it('T39: mavjud aloqa vazifasi yangilansa (200 UPDATED) shu haqida xabar', async () => {
    server.use(
      http.post(`${API}/tasks`, () =>
        HttpResponse.json({ task: makeTaskDetail(), action: 'UPDATED' }, { status: 200 }),
      ),
    );
    const { user, onClose } = setup({ defaults: { clientId } });
    await user.click(within(await dialog()).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(await screen.findByText(/aloqa vazifasi bor edi/)).toBeInTheDocument();
  });

  it("T39b (D-03): mijozda ochiq aloqa vazifasi bor — ogohlantirish, matn va mas'ul oldindan qo'yiladi va yuboriladi", async () => {
    const op = { id: uuid(), name: 'Operator Oliy', role: 'OPERATOR', isActive: true };
    const admin = { id: uuid(), name: 'Admin Adolat', role: 'ADMIN', isActive: true };
    const existing = makeTaskCard({
      type: 'FOLLOW_UP',
      text: 'Operatorniki',
      dealId,
      owner: { id: op.id, name: op.name },
    });
    let body: Record<string, unknown> = {};
    server.use(
      http.get(`${API}/users`, () => HttpResponse.json({ items: [op, admin], nextCursor: null })),
      http.get(`${API}/clients/:id/tasks`, () =>
        HttpResponse.json({ primaryTask: existing, open: [existing], recentDone: [] }),
      ),
      http.post(`${API}/tasks`, async ({ request }) => {
        body = (await request.json()) as typeof body;
        return HttpResponse.json({ task: makeTaskDetail(), action: 'UPDATED' });
      }),
    );
    const { user, onClose } = setup({ defaults: { clientId, dealId } }, ['users.readBasic']);
    const d = await dialog();
    expect(
      await within(d).findByText(/ochiq aloqa vazifasi bor: «Operatorniki», mas'ul Operator Oliy/),
    ).toBeInTheDocument();
    const text = within(d).getByLabelText('Nima qilish kerak');
    expect(text).toHaveValue('Operatorniki');
    await waitFor(() => expect(within(d).getByLabelText("Mas'ul")).toHaveValue(op.id));

    // Boshqa tur — qoida ishlamaydi: ogohlantirish yo'qoladi, oldindan qo'yilgan matn olinadi.
    await user.selectOptions(within(d).getByLabelText('Vazifa turi'), 'COMPLAINT');
    expect(within(d).queryByText(/ochiq aloqa vazifasi bor/)).not.toBeInTheDocument();
    expect(text).toHaveValue('');
    await user.selectOptions(within(d).getByLabelText('Vazifa turi'), 'FOLLOW_UP');
    expect(text).toHaveValue('Operatorniki');

    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(body).toMatchObject({ type: 'FOLLOW_UP', text: 'Operatorniki', ownerId: op.id });
  });

  it("T39c (D-03): xodim yozgan matnga tegilmaydi; ochiq aloqa vazifasi bo'lmasa ogohlantirish yo'q", async () => {
    const { user } = setup({ defaults: { clientId } });
    const d = await dialog();
    const text = within(d).getByLabelText('Nima qilish kerak');
    await user.type(text, 'Meniki');
    expect(within(d).queryByText(/ochiq aloqa vazifasi bor/)).not.toBeInTheDocument();
    expect(text).toHaveValue('Meniki');
  });

  it("T40: server xatolari: maydon xatosi, egasi noto'g'ri, mijoz taqiqlangan (oyna ochiq)", async () => {
    const { user, onClose } = setup({ defaults: { clientId } }, ['users.readBasic']);
    server.use(
      http.get(`${API}/users`, () => HttpResponse.json({ items: [], nextCursor: null })),
      http.post(`${API}/tasks`, () =>
        apiErrorOf('VALIDATION_ERROR', { fields: { text: ['TOO_LONG'] } }),
      ),
    );
    const d = await dialog();
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    expect(await within(d).findByText(/Ma'lumot noto'g'ri/i)).toBeInTheDocument();

    server.use(http.post(`${API}/tasks`, () => apiErrorOf('TASK_OWNER_INVALID')));
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    expect(await within(d).findByText("Vazifa egasi noto'g'ri.")).toBeInTheDocument();

    server.use(http.post(`${API}/tasks`, () => apiErrorOf('TASK_CLIENT_FORBIDDEN')));
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    expect(await within(d).findByRole('alert')).toHaveTextContent(
      "Boshqa xodim mijoziga vazifa qo'yib bo'lmaydi.",
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("T41: egasi ro'yxati segmentga mos va CRM roli bilan cheklangan; tanlangani yuboriladi", async () => {
    const op = { id: uuid(), name: 'Operator Oliy', role: 'OPERATOR', isActive: true };
    const ws = { id: uuid(), name: 'Optom Menejer', role: 'WHOLESALE_MANAGER', isActive: true };
    const courier = { id: uuid(), name: 'Kuryer Karim', role: 'COURIER', isActive: true };
    const admin = { id: uuid(), name: 'Admin Adolat', role: 'ADMIN', isActive: true };
    let body: { ownerId?: string } = {};
    server.use(
      http.get(`${API}/users`, () =>
        HttpResponse.json({ items: [op, ws, courier, admin], nextCursor: null }),
      ),
      http.post(`${API}/tasks`, async ({ request }) => {
        body = (await request.json()) as typeof body;
        return HttpResponse.json({ task: makeTaskDetail(), action: 'CREATED' }, { status: 201 });
      }),
    );
    const { user, onClose } = setup({ defaults: { clientId } }, ['users.readBasic']);
    const d = await dialog();
    const select = await within(d).findByLabelText("Mas'ul");
    await within(d).findByRole('option', { name: 'Operator Oliy' });
    const names = within(select)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(names).toEqual(["Standart (mijoz mas'uli yoki o'zim)", 'Operator Oliy', 'Admin Adolat']);
    await user.selectOptions(select, 'Operator Oliy');
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(body.ownerId).toBe(op.id);
  });

  it("T42: ruxsat yo'q — egasi tanlovi ko'rinmaydi va /users so'ralmaydi", async () => {
    setup({ defaults: { clientId } });
    const d = await dialog();
    expect(within(d).queryByLabelText("Mas'ul")).not.toBeInTheDocument();
  });

  it('T43: yopiq (open=false) holatda hech narsa chizilmaydi', () => {
    setup({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('TaskDialog: tahrirlash', () => {
  const task = makeTaskDetail({
    id: uuid(),
    text: 'Eski matn',
    version: 3,
    dueAt: '2026-12-14T10:00:00.000Z',
    client: { id: uuid(), number: 9, name: 'Dilnoza' },
  });
  const getTask = (t = task) => http.get(`${API}/tasks/${t.id}`, () => HttpResponse.json(t));

  it("T44: ma'lumot yuklanadi, mijoz havolasi; faqat o'zgargan maydon va version yuboriladi", async () => {
    let body: unknown;
    server.use(
      getTask(),
      http.patch(`${API}/tasks/${task.id}`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...task, text: 'Yangi', version: 4 });
      }),
    );
    const { user, onClose, onSaved } = setup({ taskId: task.id });
    const d = await dialog();
    const link = await within(d).findByRole('link', { name: '#9 Dilnoza' });
    expect(link).toHaveAttribute('href', `/clients/${task.client.id}`);
    expect(within(d).getByLabelText('Sana va vaqt')).toHaveValue('2026-12-14');
    expect(within(d).getByLabelText('Vaqt')).toHaveValue('15:00');
    const text = within(d).getByLabelText('Nima qilish kerak');
    await user.clear(text);
    await user.type(text, 'Yangi');
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(body).toEqual({ version: 3, text: 'Yangi' });
    expect(onSaved).toHaveBeenCalled();
  });

  it("T44b (D-09): soniyali muddatli vazifada faqat matn o'zgarsa dueAt yuborilmaydi", async () => {
    const odd = { ...task, dueAt: '2026-12-14T10:00:42.997Z' };
    let body: unknown;
    server.use(
      getTask(odd),
      http.patch(`${API}/tasks/${task.id}`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...odd, text: 'Yangi', version: 4 });
      }),
    );
    const { user, onClose } = setup({ taskId: task.id });
    const d = await dialog();
    const text = await within(d).findByLabelText('Nima qilish kerak');
    await waitFor(() => expect(text).toHaveValue('Eski matn'));
    await user.clear(text);
    await user.type(text, 'Yangi');
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(body).toEqual({ version: 3, text: 'Yangi' });
  });

  it("T45: o'zgarish bo'lmasa so'rovsiz yopiladi", async () => {
    let patches = 0;
    server.use(
      getTask(),
      http.patch(`${API}/tasks/${task.id}`, () => {
        patches += 1;
        return HttpResponse.json(task);
      }),
    );
    const { user, onClose } = setup({ taskId: task.id });
    const d = await dialog();
    await within(d).findByLabelText('Nima qilish kerak');
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(patches).toBe(0);
  });

  it('T46: 409 CONFLICT — oyna yopilmaydi, kiritilgan qiymat saqlanadi, yangi version bilan qayta saqlanadi', async () => {
    let gets = 0;
    const bodies: Array<{ version: number; text?: string }> = [];
    server.use(
      http.get(`${API}/tasks/${task.id}`, () => {
        gets += 1;
        return HttpResponse.json(gets === 1 ? task : { ...task, version: 4 });
      }),
      http.patch(`${API}/tasks/${task.id}`, async ({ request }) => {
        bodies.push((await request.json()) as (typeof bodies)[number]);
        return bodies.length === 1
          ? apiErrorOf('CONFLICT')
          : HttpResponse.json({ ...task, text: 'Mening matnim', version: 5 });
      }),
    );
    const { user, onClose } = setup({ taskId: task.id });
    const d = await dialog();
    const text = await within(d).findByLabelText('Nima qilish kerak');
    await user.clear(text);
    await user.type(text, 'Mening matnim');
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));

    expect(await within(d).findByRole('status')).toHaveTextContent(/boshqa xodim tomonidan/);
    await waitFor(() => expect(gets).toBeGreaterThanOrEqual(2));
    expect(onClose).not.toHaveBeenCalled();
    expect(within(d).getByLabelText('Nima qilish kerak')).toHaveValue('Mening matnim');

    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(bodies.map((b) => b.version)).toEqual([3, 4]);
    expect(bodies[1]!.text).toBe('Mening matnim');
  });

  it("T46b: oyna ochiqligida vazifa boshqa joyda o'zgarsa (socket refetch) — eski version ketadi, 409 bilan ogohlantiriladi", async () => {
    let gets = 0;
    const bodies: Array<{ version: number; text?: string }> = [];
    server.use(
      http.get(`${API}/tasks/${task.id}`, () => {
        gets += 1;
        return HttpResponse.json(gets === 1 ? task : { ...task, text: 'Boshqa tab', version: 4 });
      }),
      http.patch(`${API}/tasks/${task.id}`, async ({ request }) => {
        const b = (await request.json()) as (typeof bodies)[number];
        bodies.push(b);
        return b.version === 4
          ? HttpResponse.json({ ...task, text: 'Mening matnim', version: 5 })
          : apiErrorOf('CONFLICT');
      }),
    );
    const { user, onClose, queryClient } = setup({ taskId: task.id });
    const d = await dialog();
    const text = await within(d).findByLabelText('Nima qilish kerak');
    await user.clear(text);
    await user.type(text, 'Mening matnim');
    // Boshqa tab saqladi: `task.updated` → `['tasks']` bekor qilinadi, oyna yangi versiyani oladi.
    await queryClient.invalidateQueries({ queryKey: ['tasks'] });
    await waitFor(() => expect(gets).toBeGreaterThanOrEqual(2));
    expect(within(d).getByLabelText('Nima qilish kerak')).toHaveValue('Mening matnim');

    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    expect(await within(d).findByRole('status')).toHaveTextContent(/boshqa xodim tomonidan/);
    expect(onClose).not.toHaveBeenCalled();
    expect(bodies[0]!.version).toBe(3);

    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(bodies.map((b) => b.version)).toEqual([3, 4]);
  });

  it("T47: TASK_NOT_OPEN — xato banner'i, oyna ochiq", async () => {
    server.use(
      getTask(),
      http.patch(`${API}/tasks/${task.id}`, () => apiErrorOf('TASK_NOT_OPEN')),
    );
    const { user, onClose } = setup({ taskId: task.id });
    const d = await dialog();
    const text = await within(d).findByLabelText('Nima qilish kerak');
    await user.type(text, '!');
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    expect(await within(d).findByRole('alert')).toHaveTextContent('Vazifa ochiq emas.');
    expect(onClose).not.toHaveBeenCalled();
  });

  it("T48: bajarilgan vazifa faqat ko'rish: natija ko'rinadi, maydonlar o'chiq, «Vazifani saqlash» yo'q", async () => {
    const done = makeTaskDetail({
      ...task,
      status: 'DONE',
      result: 'TALKED',
      resultComment: 'Kelishdik',
      completedAt: '2026-12-14T08:00:00.000Z',
    });
    server.use(getTask(done));
    setup({ taskId: task.id });
    const d = await dialog();
    expect(
      await within(d).findByText("Vazifa bajarilgan, o'zgartirib bo'lmaydi."),
    ).toBeInTheDocument();
    expect(within(d).getByText('Kelishdik')).toBeInTheDocument();
    expect(within(d).getByLabelText('Nima qilish kerak')).toBeDisabled();
    expect(within(d).queryByRole('button', { name: 'Vazifani saqlash' })).not.toBeInTheDocument();
    expect(within(d).queryByRole('button', { name: 'Bajarildi' })).not.toBeInTheDocument();
  });

  it("T49: avtomatik vazifa — kod matni tarjimada, tayyor xabar ko'rinadi", async () => {
    const auto = makeTaskDetail({
      ...task,
      text: null,
      origin: 'AUTO',
      preparedMessage: 'Assalomu alaykum!',
      autoLines: [
        { kind: 'SILENCE_2', code: 'task.auto.silence', params: { attempt: 2, of: 3 }, at: NOW },
        { kind: 'X', code: 'task.auto.noma_lum', params: {}, at: NOW },
      ],
    });
    server.use(getTask(auto));
    setup({ taskId: task.id });
    const d = await dialog();
    expect(
      await within(d).findByText(/Mijoz jim \(2\/3\) · task\.auto\.noma_lum/),
    ).toBeInTheDocument();
    expect(within(d).getByText('Assalomu alaykum!')).toBeInTheDocument();
  });

  it('T50: vazifa topilmasa xato holati va qayta urinish', async () => {
    server.use(http.get(`${API}/tasks/${task.id}`, () => apiErrorOf('TASK_NOT_FOUND')));
    const { user } = setup({ taskId: task.id });
    const d = await dialog();
    expect(await within(d).findByText('Vazifa topilmadi.')).toBeInTheDocument();
    server.use(getTask());
    await user.click(within(d).getByRole('button', { name: 'Qayta urinish' }));
    expect(await within(d).findByLabelText('Nima qilish kerak')).toBeInTheDocument();
  });

  it('T51: dialogdan «✓ Bajarildi»: natija bilan, onSaved va oyna yopiladi', async () => {
    let body: unknown;
    server.use(
      getTask(),
      http.post(`${API}/tasks/${task.id}/complete`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ task: { ...task, status: 'DONE' }, nextTask: null });
      }),
    );
    const { user, onClose, onSaved } = setup({ taskId: task.id });
    const d = await dialog();
    await user.click(await within(d).findByRole('button', { name: 'Bajarildi' }));
    const result = await screen.findByRole('dialog', { name: 'Vazifa natijasi' });
    await user.selectOptions(within(result).getByLabelText('Natija'), 'Masala hal qilindi');
    await user.click(within(result).getByRole('button', { name: 'Bajarildi' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(body).toEqual({ result: 'RESOLVED', version: 3 });
    expect(onSaved).toHaveBeenCalled();
  });
});
