import { useTranslation } from 'react-i18next';
import type { ClientCard } from '../../types';
import { useCardFormat } from '../format';
import { ClientCardSlot } from '../slots';

/** Manba 6.6 «Xaridlar»: jami (karta maydonlari) + ro'yxat — 4-modul `orders` slotiga ulanadi. */
export function PurchasesTab({ card }: { card: ClientCard }) {
  const { t } = useTranslation('clientCard');
  const fmt = useCardFormat();
  return (
    <div className="client-card__purchases">
      <p>
        {t('purchases.summary', {
          sum: fmt.money(card.purchasesSumUzs),
          count: card.purchasesCount,
        })}
      </p>
      {/* Ro'yxat o'ng ustunda ham chiziladi; ustun ko'rinadigan kenglikda bu yerda yashiriladi (card.css). */}
      <div className="client-card__purchases-slot">
        <ClientCardSlot
          name="orders"
          clientId={card.id}
          segment={card.segment}
          dealId={card.activeDeal?.id ?? null}
        />
      </div>
    </div>
  );
}
