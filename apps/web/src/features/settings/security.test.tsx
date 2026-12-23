import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, apiErrorOf, http, makeAdmin, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import SecuritySettingsPage from './pages/SecuritySettingsPage';
import { createSettingsBackend } from './test-utils';

function setup(readOnly = false) {
  const backend = createSettingsBackend({ 'security.sessionDays': 30 });
  server.use(...backend.handlers);
  const user = readOnly ? makeUser({ permissions: ['settings.read'] }) : makeAdmin();
  return { ...renderWithProviders(<SecuritySettingsPage />, { user }), backend };
}

describe('F.8.1 /settings/security', () => {
  it('yuklaydi va sonlarni son sifatida saqlaydi', async () => {
    const { user, backend } = setup();
    expect(await screen.findByLabelText('Sessiya muddati (kun)')).toHaveValue(30);
    expect(screen.getByLabelText('Urinishlar soni')).toHaveValue(8);
    expect(screen.getByLabelText("Vaqt oralig'i (daqiqa)")).toHaveValue(15);

    const attempts = screen.getByLabelText('Urinishlar soni');
    await user.clear(attempts);
    await user.type(attempts, '5');
    const days = screen.getByLabelText('Sessiya muddati (kun)');
    await user.clear(days);
    await user.type(days, '7');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    await screen.findByText('Sozlamalar saqlandi');
    expect(backend.patches).toEqual([
      [
        {
          key: 'security.loginRateLimit',
          scope: 'GLOBAL',
          value: { maxAttempts: 5, windowMinutes: 15 },
          version: 0,
        },
        { key: 'security.sessionDays', scope: 'GLOBAL', value: 7, version: 1 },
      ],
    ]);
  });

  it("chegaradan tashqari va bo'sh qiymat — maydonda xato, so'rov yo'q", async () => {
    const { user, backend } = setup();
    const days = await screen.findByLabelText('Sessiya muddati (kun)');
    await user.clear(days);
    await user.type(days, '91');
    await user.clear(screen.getByLabelText('Urinishlar soni'));
    const minutes = screen.getByLabelText("Vaqt oralig'i (daqiqa)");
    await user.clear(minutes);
    await user.type(minutes, '0');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));

    expect(await screen.findByText("Ko'pi bilan 90")).toBeInTheDocument();
    expect(screen.getByText('Son kiriting')).toBeInTheDocument();
    expect(screen.getByText('Kamida 1')).toBeInTheDocument();
    expect(backend.patches).toHaveLength(0);
  });

  it("server xatosi (5xx) formada ko'rinadi", async () => {
    const { user } = setup();
    server.use(http.patch(`${API}/settings`, () => apiErrorOf('INTERNAL')));
    const days = await screen.findByLabelText('Sessiya muddati (kun)');
    await user.clear(days);
    await user.type(days, '10');
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText(/Kutilmagan xato/)).toBeInTheDocument();
    expect(days).toHaveValue(10);
  });

  it("F.7: faqat ko'rish rejimi", async () => {
    setup(true);
    expect(await screen.findByLabelText('Sessiya muddati (kun)')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Saqlash' })).not.toBeInTheDocument();
  });
});
