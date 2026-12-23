import { WHOLESALE_STAGES, type WholesaleStage } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { Button, Chip, ErrorState, FilterBar, Input, Refreshing, SkeletonCards } from '@/ui';
import { IconChevronLeft, IconChevronRight } from '../icons';
import { formatSum } from '../money';
import { useWholesaleBoard } from '../queries';
import type { WholesaleCard } from '../types';
import { orderErrorMessage, useOrderDate } from './format';
import { useStageFlow } from './StageFlow';

/**
 * Optom doskasi (manba 04, 3.2; tz/06 4.9.3): 5 ustun, sarlavhada soni va summasi; «To'landi»
 * standart yashirin («To'langanlar (N)»). Kartochkada ← va keyingi bosqich nomi bilan →.
 */
export function WholesaleBoard({ onOpen }: { onOpen: (id: string) => void }) {
  const { t } = useTranslation('orders');
  const date = useOrderDate();
  const [raw, setRaw] = useState('');
  const { term, enabled } = useSearchTerm(raw);
  const [includePaid, setIncludePaid] = useState(false);
  const board = useWholesaleBoard(enabled ? term : '', includePaid);
  const flow = useStageFlow();
  const paid = board.data?.columns.find((c) => c.stage === 'PAID');

  const step = (card: WholesaleCard, stage: WholesaleStage, direction: 'FORWARD' | 'BACK') =>
    flow.start(
      {
        id: card.id,
        label: card.label,
        version: card.version,
        wholesaleStage: stage,
        ...(card.debtUzs ? { totals: { debtUzs: card.debtUzs } } : {}),
      },
      direction,
    );

  return (
    <section className="or-wb" aria-label={t('board.title')}>
      <FilterBar
        label={t('board.search')}
        search={
          <Input
            type="search"
            autoComplete="off"
            aria-label={t('board.search')}
            placeholder={t('board.searchPlaceholder')}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
        }
      >
        <Chip pressed={includePaid} onClick={() => setIncludePaid((v) => !v)}>
          {t('board.paidToggle', { count: paid?.count ?? 0 })}
        </Chip>
      </FilterBar>
      {board.isPending ? (
        <SkeletonCards count={5} label={t('common:loading')} />
      ) : board.isError && !board.data ? (
        <ErrorState message={orderErrorMessage(board.error)} onRetry={() => void board.refetch()} />
      ) : (
        <Refreshing busy={board.isPlaceholderData}>
          <div className="or-board">
            {board.data.columns
              .filter((c) => c.stage !== 'PAID' || includePaid)
              .map((c) => {
                const idx = WHOLESALE_STAGES.indexOf(c.stage);
                const next = WHOLESALE_STAGES[idx + 1];
                return (
                  <section
                    key={c.stage}
                    className="or-board__col"
                    aria-label={t(`stage.${c.stage}`)}
                  >
                    <header className="or-board__head">
                      <h3>{t(`stage.${c.stage}`)}</h3>
                      <span className="or-board__count">{c.count}</span>
                      <span className="or-board__sum">
                        {t('drawer.som', { sum: formatSum(c.sumUzs) })}
                      </span>
                    </header>
                    <ul className="or-board__list">
                      {c.items.map((card) => (
                        <li key={card.id} className="or-board__card">
                          <button
                            type="button"
                            className="or-link"
                            aria-label={t('list.openOrder', { id: card.label })}
                            onClick={() => onOpen(card.id)}
                          >
                            <b>{card.shopName ?? card.clientName}</b>
                          </button>
                          {card.shopName && <span className="or-sub">{card.clientName}</span>}
                          <span className="or-sub">
                            {card.label} · {date(card.createdAt)} ·{' '}
                            {t('drawer.qtyValue', { count: card.itemsQuantity })}
                          </span>
                          <b className="or-board__total">
                            {t('drawer.som', { sum: formatSum(card.totalUzs) })}
                          </b>
                          {card.debtUzs && card.debtUzs !== '0.00' && (
                            <span className="or-pay-rest">
                              {t('board.left', { sum: formatSum(card.debtUzs) })}
                            </span>
                          )}
                          <span className="or-sub">{date(card.wholesaleStageChangedAt)}</span>
                          <span className="or-board__actions">
                            {idx > 0 && (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={flow.pending}
                                aria-label={t('stage.backLabel', {
                                  stage: t(`stage.${WHOLESALE_STAGES[idx - 1] ?? ''}`),
                                })}
                                onClick={() => step(card, c.stage, 'BACK')}
                              >
                                <IconChevronLeft />
                              </Button>
                            )}
                            {next && (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={flow.pending}
                                onClick={() => step(card, c.stage, 'FORWARD')}
                              >
                                {t(`stage.${next}`)}
                                <IconChevronRight />
                              </Button>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
          </div>
        </Refreshing>
      )}
      {flow.element}
    </section>
  );
}
