import { useTranslation } from 'react-i18next';
import { Badge } from '@/ui';
import { matchTone, statusTone } from '../logic';
import type { Receipt } from '../types';

/** Chek holati belgilari (maket `.badge.badge-nuqta`): tasdiq holati va «to'lov o'tmagan» (4.11.3). */
export function StatusBadge({ receipt: r }: { receipt: Pick<Receipt, 'status' | 'isSuccessful'> }) {
  const { t } = useTranslation('payments');
  return (
    <span className="pay-badges">
      <Badge dot tone={statusTone(r.status)}>
        {t(`status.${r.status}`)}
      </Badge>
      {!r.isSuccessful && (
        <Badge dot tone="danger">
          {t('failed')}
        </Badge>
      )}
    </span>
  );
}

/** Bog'lash holati: «Buyurtma mos emas» / «Buyurtma ochilmagan» (MATCHED da buyurtma havolasi chiziladi). */
export function MatchBadge({ receipt: r }: { receipt: Pick<Receipt, 'matchStatus'> }) {
  const { t } = useTranslation('payments');
  return (
    <Badge dot tone={matchTone(r.matchStatus)}>
      {t(`match.${r.matchStatus}`)}
    </Badge>
  );
}
