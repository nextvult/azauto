import { renderHook, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Can } from '@/auth/Can';
import { setUser } from '@/auth/authStore';
import { usePermission, usePermissions } from '@/auth/usePermission';
import { makeUser } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';

describe('T11: <Can> va usePermission', () => {
  it('T11: <Can> ruxsat bo`lmasa yashiradi, bo`lsa ko`rsatadi', async () => {
    renderWithProviders(
      <>
        <Can permission="clients.export">
          <button type="button">Eksport</button>
        </Can>
        <Can permission="clients.merge">
          <button type="button">Birlashtirish</button>
        </Can>
      </>,
      { permissions: ['clients.merge'] },
    );
    expect(await screen.findByRole('button', { name: 'Birlashtirish' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Eksport' })).not.toBeInTheDocument();
  });

  it('T11: fallback="disable" — o`chirilgan holatda ko`rsatadi (disabled + aria-disabled)', async () => {
    renderWithProviders(
      <Can permission="clients.export" fallback="disable">
        <button type="button">Eksport</button>
      </Can>,
      { permissions: [] },
    );
    const btn = await screen.findByRole('button', { name: 'Eksport' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-disabled', 'true');
  });

  it('T11: massiv — hammasi kerak (AND)', async () => {
    renderWithProviders(
      <>
        <p>sahifa</p>
        <Can permission={['clients.export', 'clients.merge']}>
          <p>ikkalasi</p>
        </Can>
      </>,
      { permissions: ['clients.merge'] },
    );
    await screen.findByText('sahifa');
    expect(screen.queryByText('ikkalasi')).not.toBeInTheDocument();
  });

  it('T11: usePermission / usePermissions ruxsat o`zgarsa yangilanadi', () => {
    setUser(makeUser({ permissions: ['clients.merge'] }));
    const { result, rerender } = renderHook(() => ({
      one: usePermission('clients.merge'),
      all: usePermissions(['clients.merge', 'clients.export']),
      none: usePermissions([]),
    }));
    expect(result.current).toEqual({ one: true, all: false, none: true });
    setUser(makeUser({ permissions: ['clients.merge', 'clients.export'] }));
    rerender();
    expect(result.current).toEqual({ one: true, all: true, none: true });
  });
});
