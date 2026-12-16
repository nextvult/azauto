import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderRoutes } from '@/test/renderWithProviders';
import CatalogItemPage from './pages/CatalogItemPage';
import CatalogPage from './pages/CatalogPage';

// Haqiqiy API kelganda ma'lumot kechikadi: yuklanish holatini so'rovni «kutilmoqda» qilib sinaymiz.
vi.mock('./queries', () => ({
  useCatalogData: () => ({ data: undefined, isPending: true, isError: false, refetch: vi.fn() }),
}));

function setup(route: string) {
  return renderRoutes(
    [
      { path: '/catalog', element: <CatalogPage /> },
      { path: '/catalog/item/:itemId', element: <CatalogItemPage /> },
    ],
    { route },
  );
}

const busy = () => screen.getAllByRole('status').find((el) => el.getAttribute('aria-busy'));

describe('Katalog yuklanayotganda', () => {
  it('sarlavha va tablar joyida, mazmun o‘rnida skelet (spinner emas)', () => {
    const { container } = setup('/catalog');
    expect(screen.getByRole('link', { name: 'Tovar bazasi' })).toBeInTheDocument();
    expect(busy()).toBeDefined();
    expect(busy()!.querySelectorAll('.ct-section')).toHaveLength(2);
    expect(container.querySelector('.ui-spinner')).toBeNull();
    // Ma'lumotsiz «qo'shish» o'chiq.
    expect(screen.getByRole('button', { name: "Kolodka qo'shish" })).toBeDisabled();
  });

  it('tafsilot sahifasi: «Natijalarga» havolasi va skelet', () => {
    setup('/catalog/item/a?q=D1660');
    expect(screen.getByRole('link', { name: '← Natijalarga' })).toHaveAttribute(
      'href',
      '/catalog?q=D1660',
    );
    expect(busy()!.querySelector('.ct-detail')).not.toBeNull();
  });
});
