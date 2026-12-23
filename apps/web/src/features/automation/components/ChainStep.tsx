import { useTranslation } from 'react-i18next';
import { useDealChain } from '../queries';
import { useFmt } from '../useFmt';

/**
 * F.8.2: savdo doskasi kartochkasidagi «Qayta aloqa» zanjiri qadami (6.6.3). Ma'lumot 6-modul
 * API'sidan (`GET /automation/follow-up-chains?dealIds=`, bir kadrdagi kartochkalar bitta so'rovda);
 * faol zanjir bo'lmasa hech narsa chizilmaydi.
 */
export function ChainStep({ dealId }: { dealId: string }) {
  const { t } = useTranslation('automation');
  const fmt = useFmt();
  const { data } = useDealChain(dealId);
  if (!data) return null;
  const label =
    data.status === 'WAITING'
      ? t('chain.waiting')
      : data.step > 0
        ? t('chain.step', { step: data.step })
        : t('chain.started');
  return (
    <span
      className="automation-chain"
      title={t('chain.next', { at: fmt.dateTime(data.nextStepAt) })}
    >
      🔁 {label}
    </span>
  );
}
