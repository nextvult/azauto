import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ChatHeader } from './components/ChatHeader';
import { registerChatDealActions, type ChatDealActionsProps } from './slots';
import { makeDetail } from './testing/fixtures';

function DealActionsStub({ dealId, clientName }: ChatDealActionsProps) {
  return <span data-testid="deal-actions">{`${clientName}:${dealId}`}</span>;
}

const activeDeal = (status: 'UNSORTED' | 'OPEN' | 'SPAM') => ({
  id: 'd1',
  number: 1,
  status,
  stageId: null,
  needsReply: false,
  version: 1,
});

function renderHeader(detail = makeDetail(), embedded = false) {
  return renderWithProviders(
    <ChatHeader detail={detail} segment="RETAIL" onClose={() => undefined} embedded={embedded} />,
  );
}

describe('Chat sarlavhasi: murojaat amallari sloti (app qatlamida ulanadi)', () => {
  it('ulangan komponent faqat ochiq murojaatda chiziladi', () => {
    const off = registerChatDealActions(DealActionsStub);
    const { unmount } = renderHeader(makeDetail({ activeDeal: activeDeal('OPEN') }));
    expect(screen.getByTestId('deal-actions')).toHaveTextContent('Ali Valiyev:d1');
    unmount();
    renderHeader(makeDetail({ activeDeal: activeDeal('SPAM') }));
    expect(screen.queryByTestId('deal-actions')).not.toBeInTheDocument();
    off();
  });

  it("ulanmagan — hech narsa; kartaga joylanganda ism havola emas, ✕ yo'q", () => {
    renderHeader(makeDetail({ activeDeal: activeDeal('OPEN') }), true);
    expect(screen.queryByTestId('deal-actions')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ali Valiyev' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yopish' })).not.toBeInTheDocument();
  });
});
