import { useTranslation } from 'react-i18next';
import { Badge } from '@/ui';
import { statusTone } from '../logic';
import type { PaymentStatus } from '../types';

/** Holat belgisi nuqta bilan (maket `.badge.badge-nuqta`). */
export function StatusBadge({ status }: { status: PaymentStatus }) {
  const { t } = useTranslation('payments');
  return (
    <span className="pay-dot">
      <Badge tone={statusTone(status)}>{t(`status.${status}`)}</Badge>
    </span>
  );
}
