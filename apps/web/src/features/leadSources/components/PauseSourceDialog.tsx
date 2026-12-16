import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Banner, Button, Dialog, toast } from '@/ui';
import { useUpdateLeadSource } from '../queries';
import type { LeadSource } from '../schemas';

/**
 * «To'xtatish» tasdig'i: to'xtatilgan manbadan yangi arizalar kelmaydi, shuning uchun bitta
 * tasodifiy bosish bilan o'chib qolmasin. Yoqish tasdiqsiz (sahifada). Optimistic emas (F.5.5).
 */
export function PauseSourceDialog({
  source,
  onClose,
}: {
  source: LeadSource | null;
  onClose: () => void;
}) {
  const { t } = useTranslation('leadSources');
  const update = useUpdateLeadSource();
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setError(null);
    onClose();
  };

  const confirm = () => {
    if (!source) return;
    setError(null);
    update.mutate(
      { id: source.id, patch: { isActive: false } },
      {
        onSuccess: (row) => {
          toast.success(t('actions.paused', { name: row.name }));
          close();
        },
        onError: (err) => setError(errorMessage(err)),
      },
    );
  };

  return (
    <Dialog
      open={source !== null}
      onClose={close}
      title={t('pause.title')}
      footer={
        <>
          <Button onClick={close}>{t('common:cancel')}</Button>
          <Button variant="danger" loading={update.isPending} onClick={confirm}>
            {t('pause.submit')}
          </Button>
        </>
      }
    >
      {error && (
        <Banner tone="danger" role="alert">
          {error}
        </Banner>
      )}
      <p>{source ? t('pause.confirm', { name: source.name }) : null}</p>
    </Dialog>
  );
}
