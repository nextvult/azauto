import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { delay, makeUser } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeBoard, makeDealCard, makeStageColumn } from '../testing/factories';
import { mockBoard, setupStages } from '../testing/handlers';
import BoardPage from './BoardPage';

/** Silliqlik: doska kutilayotganda haqiqiy ustunlar (bosqich nomlari) + kartochka skeletlari. */
describe('BoardPage — yuklanish skeleti', () => {
  it("spinner yo'q; bosqich nomlari skeletda; kelgach kartochkalar", async () => {
    const [s1, s2] = setupStages(['Yangi', 'Qiziqdi']);
    mockBoard(async () => {
      await delay(300);
      return makeBoard([
        makeStageColumn(s1!.id, [makeDealCard({ clientName: 'Ali' })]),
        makeStageColumn(s2!.id, []),
      ]);
    });
    renderWithProviders(<BoardPage />, { route: '/deals', path: '/deals', user: makeUser() });
    await screen.findByRole('status', { name: 'Yuklanmoqda…' });
    // Bosqichlar keshga tushgach skeletda haqiqiy ustun nomlari (kartochkalar hali kelmagan).
    await waitFor(() => {
      const sk = screen.getByRole('status', { name: 'Yuklanmoqda…' });
      expect(sk).toHaveTextContent('Yangi');
      expect(sk).toHaveTextContent('Qiziqdi');
    });
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Ali' })).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Yuklanmoqda…' })).not.toBeInTheDocument();
  });
});
