import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, apiErrorOf, http, HttpResponse, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ReminderSmsAction } from './ReminderSmsAction';

const TASK = '00000000-0000-4000-8000-000000000001';
const user = makeUser({ permissions: ['automation.reminderSms'] });

describe('ReminderSmsAction (6.6.16)', () => {
  it('yuborilgan — «📨 SMS yuborilgan» belgisi', async () => {
    server.use(
      http.get(`${API}/automation/reminder-sms/:id`, () =>
        HttpResponse.json({ status: 'SENT', sentAt: '2026-12-20T06:00:00.000Z' }),
      ),
    );
    renderWithProviders(<ReminderSmsAction taskId={TASK} />, { user });
    expect(await screen.findByText('📨 SMS yuborilgan')).toBeInTheDocument();
  });

  it('yuborish — POST, keyin holat qayta olinadi', async () => {
    let sent = false;
    server.use(
      http.get(`${API}/automation/reminder-sms/:id`, () =>
        HttpResponse.json(
          sent ? { status: 'SENT', sentAt: '2026-12-20T06:00:00.000Z' } : { status: 'NONE' },
        ),
      ),
      http.post(`${API}/automation/reminder-sms/:id`, () => {
        sent = true;
        return HttpResponse.json({ status: 'SENT', sentAt: '2026-12-20T06:00:00.000Z' });
      }),
    );
    const view = renderWithProviders(<ReminderSmsAction taskId={TASK} />, { user });
    await view.user.click(await screen.findByRole('button', { name: 'SMS eslatma' }));
    await waitFor(() => expect(sent).toBe(true));
    expect(await screen.findByText('📨 SMS yuborilgan')).toBeInTheDocument();
  });

  it('REMINDER_SMS_NOT_ALLOWED — sababi matni', async () => {
    server.use(
      http.get(`${API}/automation/reminder-sms/:id`, () => HttpResponse.json({ status: 'NONE' })),
      http.post(`${API}/automation/reminder-sms/:id`, () =>
        apiErrorOf('REMINDER_SMS_NOT_ALLOWED', { reason: 'NO_PHONE' }),
      ),
    );
    const view = renderWithProviders(<ReminderSmsAction taskId={TASK} />, { user });
    await view.user.click(await screen.findByRole('button', { name: 'SMS eslatma' }));
    expect(await screen.findByText("Mijozda to'g'ri mobil raqam yo'q")).toBeInTheDocument();
  });

  it("ruxsat yo'q — hech narsa va so'rov yo'q", async () => {
    const { container } = renderWithProviders(<ReminderSmsAction taskId={TASK} />, {
      user: makeUser({ permissions: [] }),
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(container.querySelector('button')).toBeNull();
  });
});
