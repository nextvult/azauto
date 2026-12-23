/**
 * 7-modul sozlama sahifalari: Tizim holati (`/settings/system`, tz/09 7.7), Ma'lumot va tiklash
 * (`/settings/backup`, 7.8–7.9), Kelishilgan qoidalar (`/settings/rules-book`, 7.10.4).
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, http, HttpResponse, makeAdmin, makeUser, server } from '@/test';
import { renderApp } from '@/test/renderWithProviders';
import { createSettingsBackend } from '../test-utils';

const NOW = '2026-12-23T10:00:00.000Z';

const item = (over: Record<string, unknown>) => ({
  key: 'core.db',
  subject: '',
  group: 'core',
  status: 'OK',
  code: 'OK',
  params: { ms: 5 },
  since: NOW,
  checkedAt: NOW,
  ignorable: false,
  ignored: false,
  ...over,
});

function mockSystem() {
  const ignores: unknown[] = [];
  let checks = 0;
  server.use(
    ...createSettingsBackend().handlers,
    http.get(`${API}/system/status`, () =>
      HttpResponse.json({
        checkedAt: NOW,
        stale: false,
        overall: 'WARN',
        counts: { crit: 0, warn: 1, ok: 1 },
        items: [
          item({
            key: 'channels.whatsapp',
            subject: '',
            group: 'channels',
            status: 'WARN',
            code: 'NO_MESSAGES_48H',
            params: null,
            ignorable: true,
          }),
          item({}),
        ],
      }),
    ),
    http.get(`${API}/system/cleanup`, () =>
      HttpResponse.json({
        items: [
          {
            key: '3.notifications',
            module: 3,
            everyHours: 24,
            description: 'Eski bildirishnomalar',
            lastRunAt: NOW,
            deleted: 12,
            error: null,
          },
        ],
      }),
    ),
    http.post(`${API}/system/status/check`, () => {
      checks += 1;
      return HttpResponse.json({ queued: true }, { status: 202 });
    }),
    http.put(`${API}/system/status/ignore`, async ({ request }) => {
      ignores.push(await request.json());
      return HttpResponse.json({ ignored: ['channels.whatsapp'] });
    }),
  );
  return { ignores, checks: () => checks };
}

describe('/settings/system — Tizim holati', () => {
  it('qatorlar, «Kuzatmaslik», «Hozir tekshirish», sozlamalar va tozalash jadvali', async () => {
    const api = mockSystem();
    const { user } = renderApp({ route: '/settings/system', user: makeAdmin() });
    const checks = await screen.findByRole('region', { name: 'Tekshiruvlar' });
    expect(await within(checks).findByText('WhatsApp')).toBeInTheDocument();
    expect(within(checks).getByText("48 soatdan beri xabar yo'q")).toBeInTheDocument();
    expect(within(checks).getByText("Ma'lumotlar bazasi")).toBeInTheDocument();
    await user.click(within(checks).getByRole('button', { name: 'Kuzatmaslik' }));
    await waitFor(() => expect(api.ignores).toEqual([{ key: 'channels.whatsapp', ignored: true }]));
    await user.click(within(checks).getByRole('button', { name: 'Hozir tekshirish' }));
    await waitFor(() => expect(api.checks()).toBe(1));
    expect(await screen.findByLabelText("Tekshiruv oralig'i (daqiqa)")).toBeInTheDocument();
    const cleanup = screen.getByRole('region', { name: 'Avtomatik tozalash' });
    expect(within(cleanup).getByText('Eski bildirishnomalar')).toBeInTheDocument();
  });

  it('operatorga 403', async () => {
    renderApp({ route: '/settings/system', user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 2, name: "Ruxsat yo'q" }),
    ).toBeInTheDocument();
  });
});

describe("/settings/backup — Ma'lumot va tiklash", () => {
  it('server zaxirasi holati, tarix va CSV import/eksport', async () => {
    let exports = 0;
    server.use(
      http.get(`${API}/backups/status`, () =>
        HttpResponse.json({
          enabled: false,
          intervalMinutes: 60,
          running: false,
          lastOk: null,
          lastRun: null,
          remote: { configured: false, encrypted: false },
          localCount: 0,
          preRestore: ['azauto-pre_restore-20261201-101500.dump.enc'],
          warnings: ['BACKUP_DISABLED'],
        }),
      ),
      http.get(`${API}/backups`, () => HttpResponse.json({ items: [], nextCursor: null })),
      http.get(`${API}/data/entities`, () =>
        HttpResponse.json({
          items: [
            { entity: 'CLIENTS', canImport: true, canExport: true, columns: [] },
            { entity: 'PRODUCTS', canImport: true, canExport: true, columns: [] },
          ],
        }),
      ),
      http.get(`${API}/data/jobs`, () => HttpResponse.json({ items: [], nextCursor: null })),
      http.post(`${API}/data/exports`, () => {
        exports += 1;
        return HttpResponse.json({ jobId: 'j1' }, { status: 202 });
      }),
    );
    const { user } = renderApp({ route: '/settings/backup', user: makeAdmin() });
    expect(await screen.findByText("Zaxira o'chirilgan")).toBeInTheDocument();
    expect(screen.getByText('Zaxira hali olinmagan')).toBeInTheDocument();
    expect(screen.getByText('azauto-pre_restore-20261201-101500.dump.enc')).toBeInTheDocument();
    const data = await screen.findByRole('region', { name: 'CSV import va eksport' });
    expect(
      await within(data).findByRole('combobox', { name: "Bazada bor bo'lsa" }),
    ).toBeInTheDocument();
    await user.selectOptions(within(data).getByRole('combobox', { name: "Ma'lumot" }), 'PRODUCTS');
    // Tovarlar importida ham tanlov bor (7.9.4): Yangilash (standart) yoki Tegmaslik.
    const existing = within(data).getByRole('combobox', { name: "Bazada bor bo'lsa" });
    expect(existing).toHaveValue('UPDATE');
    await user.click(within(data).getByRole('button', { name: 'Eksport' }));
    await waitFor(() => expect(exports).toBe(1));
    expect(screen.getByRole('link', { name: 'Savat' })).toHaveAttribute('href', '/clients/trash');
  });
});

describe('/settings/rules-book — Kelishilgan qoidalar', () => {
  it('uz/ru sarlavha va matn maydonlari, «Chop etish» tugmasi', async () => {
    server.use(...createSettingsBackend().handlers);
    renderApp({ route: '/settings/rules-book', user: makeAdmin() });
    expect(await screen.findByRole('button', { name: 'Chop etish' })).toBeInTheDocument();
    expect(screen.getAllByLabelText('Sarlavha')).toHaveLength(2);
    expect(screen.getAllByLabelText('Matn')).toHaveLength(2);
  });
});
