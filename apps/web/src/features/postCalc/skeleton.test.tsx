import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import PostCalcPage from './pages/PostCalcPage';

vi.mock('./queries', () => ({
  usePostCalcData: () => ({ data: undefined, isPending: true, isError: false, refetch: vi.fn() }),
}));

describe('Pochta hisoblash yuklanayotganda', () => {
  it('ikki yuqori bo‘lim va jadval skeleti, spinner yo‘q', () => {
    const { container } = renderWithProviders(<PostCalcPage />, { route: '/post', path: '/post' });
    const group = screen.getAllByRole('status').find((el) => el.getAttribute('aria-busy'))!;
    expect(group.querySelectorAll('.pc-section')).toHaveLength(3);
    expect(container.querySelector('.ui-spinner')).toBeNull();
  });
});
