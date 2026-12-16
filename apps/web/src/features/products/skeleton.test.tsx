import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import ProductsPage from './pages/ProductsPage';

vi.mock('./queries', () => ({
  useProductsData: () => ({ data: undefined, isPending: true, isError: false, refetch: vi.fn() }),
}));

describe('Tovar bazasi yuklanayotganda', () => {
  it("sarlavha va tablar joyida; ko'rsatkich, filtr va jadval skeleti; amallar o'chiq", () => {
    const { container } = renderWithProviders(<ProductsPage />, {
      route: '/products',
      path: '/products',
      permissions: ['settings.manage'],
    });
    expect(screen.getByRole('link', { name: 'Katalog' })).toBeInTheDocument();
    const group = screen.getAllByRole('status').find((el) => el.getAttribute('aria-busy'))!;
    expect(group.querySelectorAll('.pd-stat')).toHaveLength(4);
    expect(group.querySelector('.pd-section')).not.toBeNull();
    expect(container.querySelector('.ui-spinner')).toBeNull();
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled();
  });
});
