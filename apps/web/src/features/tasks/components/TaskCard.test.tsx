import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import { registerTaskCardAction, resetForTests } from '../slots';
import { NOW, makeTaskCard } from '../testing/factories';
import { TaskCard } from './TaskCard';

afterEach(resetForTests);

const due = { now: new Date(NOW), timeZone: 'Asia/Tashkent', locale: 'uz' };

describe('TaskCard', () => {
  it("T65: slot orqali ro'yxatdan o'tgan tugma faqat ochiq vazifada chiqadi (MARK_LOST)", () => {
    registerTaskCardAction((t) =>
      t.actions.includes('MARK_LOST') ? <button key="lost">❌ Sotilmadi</button> : null,
    );
    const task = makeTaskCard({ actions: ['MARK_LOST'] });
    const open = renderWithProviders(<TaskCard task={task} due={due} onEdit={vi.fn()} />);
    expect(screen.getByRole('button', { name: '❌ Sotilmadi' })).toBeInTheDocument();
    open.unmount();
    renderWithProviders(<TaskCard task={task} due={due} variant="done" onEdit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: '❌ Sotilmadi' })).not.toBeInTheDocument();
  });

  it("T66: sudrash faqat yoqilganda; ochilgan sana «dd.mm hh:mm» (Chrome ICU'da uz sana qoidasi yo'q); muddati o'tgan belgi", () => {
    const task = makeTaskCard({
      dueAt: '2026-12-20T05:00:00.000Z',
      isOverdue: true,
      isRecontact: true,
      hasPreparedMessage: true,
    });
    const dnd = renderWithProviders(
      <TaskCard task={task} due={due} draggable onEdit={vi.fn()} onComplete={vi.fn()} />,
    );
    const card = screen.getByRole('article');
    expect(card).toHaveAttribute('draggable', 'true');
    expect(card).toHaveAttribute('data-overdue', 'true');
    expect(within(card).getByText('20-dek 10:00')).toBeInTheDocument();
    expect(within(card).getByText('Qayta aloqa')).toBeInTheDocument();
    expect(within(card).getByText('Tayyor xabar bor')).toBeInTheDocument();
    dnd.unmount();
    renderWithProviders(<TaskCard task={task} due={due} onEdit={vi.fn()} />);
    expect(screen.getByRole('article')).not.toHaveAttribute('draggable', 'true');
  });
});
