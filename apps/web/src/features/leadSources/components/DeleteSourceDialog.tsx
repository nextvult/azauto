import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Banner, Button, Dialog, toast, usePresenceValue } from '@/ui';
import { useDeleteLeadSource } from '../queries';
import type { LeadSource } from '../schemas';

/** «O'chirish» tasdig'i (manba 4.9: kelgan arizalar o'chmaydi). Optimistic emas (F.5.5). */
export function DeleteSourceDialog({
  source,
  onClose,
}: {
  source: LeadSource | null;
  onClose: () => void;
}) {
  // Yopilayotganda (chiqish animatsiyasi) matn oxirgi manba bilan qoladi.
  const { value: shown, open } = usePresenceValue(source);
  const { t } = useTranslation('leadSources');
  const remove = useDeleteLeadSource();
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setError(null);
    onClose();
  };

  const confirm = () => {
    if (!source) return;
    setError(null);
    remove.mutate(source.id, {
      onSuccess: () => {
        toast.success(t('delete.done', { name: source.name }));
        close();
      },
      onError: (err) => setError(errorMessage(err)),
    });
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('delete.title')}
      footer={
        <>
          <Button onClick={close}>{t('common:cancel')}</Button>
          <Button variant="danger" loading={remove.isPending} onClick={confirm}>
            {t('delete.submit')}
          </Button>
        </>
      }
    >
      {error && (
        <Banner tone="danger" role="alert">
          {error}
        </Banner>
      )}
      <p>{shown ? t('delete.confirm', { name: shown.name }) : null}</p>
    </Dialog>
  );
}
