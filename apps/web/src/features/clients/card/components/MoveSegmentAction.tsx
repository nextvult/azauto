import type { Segment } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { usePermission } from '@/auth/usePermission';
import { Button, Dialog, toast } from '@/ui';
import type { ClientCard } from '../../types';
import { useMoveSegmentMutation } from '../queries';

const detailClientId = (e: unknown): string | null => {
  const d = (e as { details?: unknown } | null)?.details;
  if (typeof d !== 'object' || d === null) return null;
  const id = (d as Record<string, unknown>).clientId;
  return typeof id === 'string' ? id : null;
};

/**
 * Dona ↔ Optom (1.14.5, F.7.6): tugma faqat joriy segmentga mos yo'nalish uchun, ruxsat
 * (`clients.moveToWholesale` / `clients.moveToRetail`) va yoqilgan segment (F.9.4) bo'lsa.
 * Optimistic emas, tasdiq oynasi bilan. `CLIENT_PHONE_TAKEN` → «avval birlashtiring» (F.5.5).
 */
export function MoveSegmentAction({
  card,
  onMoved,
}: {
  card: ClientCard;
  onMoved: (to: Segment) => void;
}) {
  const { t } = useTranslation(['clientCard', 'common']);
  const { data: settings } = usePublicSettingsQuery();
  const target: Segment = card.segment === 'RETAIL' ? 'WHOLESALE' : 'RETAIL';
  const allowed = usePermission(
    target === 'WHOLESALE' ? 'clients.moveToWholesale' : 'clients.moveToRetail',
  );
  const enabled = settings?.['company.segments']?.includes(target) ?? false;
  const [open, setOpen] = useState(false);
  // Hook darajasidagi `onSuccess`: hodisa javobdan oldin kelib karta «o'tkazildi» holatiga o'tsa
  // ham (bu komponent o'chadi) xabar chiqadi va ro'yxatga qaytiladi.
  const move = useMoveSegmentMutation(card.id, (to) => {
    setOpen(false);
    toast.success(t(`move.done.${to}`));
    onMoved(to);
  });
  if (!allowed || !enabled) return null;

  const close = () => {
    setOpen(false);
    move.reset();
  };
  const confirm = () => move.mutate(target);
  const takenId = move.error?.code === 'CLIENT_PHONE_TAKEN' ? detailClientId(move.error) : null;

  return (
    <>
      <Button variant="ghost" data-size="sm" onClick={() => setOpen(true)}>
        {t(`move.to.${target}`)}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={t(`move.to.${target}`)}
        footer={
          <>
            <Button onClick={close}>{t('common:cancel')}</Button>
            <Button variant="primary" loading={move.isPending} onClick={confirm}>
              {t('move.confirm')}
            </Button>
          </>
        }
      >
        <p>{t(`move.description.${target}`)}</p>
        {move.error && (
          <div role="alert" className="client-card__error">
            {errorMessage(move.error)}
            {takenId && (
              <>
                {' '}
                {t('move.mergeFirst')}{' '}
                <Link to={`/clients/${takenId}`}>{t('phone.openTaken')}</Link>
              </>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}
