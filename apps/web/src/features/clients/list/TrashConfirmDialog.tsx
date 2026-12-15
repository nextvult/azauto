import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Banner, Button, Dialog } from '@/ui';
import { useTrashClients } from './queries';

// 1.13.5 / manba 5.5: «Savatga yuborish» — tasdiq «N ta mijoz. Qayta tiklash mumkin.»

export type TrashConfirmDialogProps = {
  open: boolean;
  clientIds: readonly string[];
  onClose: () => void;
  onDone: (trashed: number) => void;
};

export function TrashConfirmDialog({ open, clientIds, onClose, onDone }: TrashConfirmDialogProps) {
  const { t } = useTranslation('clients');
  const trash = useTrashClients();
  const close = () => {
    trash.reset();
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('trashConfirm.title')}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t('common:cancel')}
          </Button>
          <Button
            variant="danger"
            loading={trash.isPending}
            onClick={() =>
              trash.mutate([...clientIds], {
                onSuccess: (r) => {
                  trash.reset();
                  onDone(r.trashed);
                },
              })
            }
          >
            {t('trashConfirm.submit')}
          </Button>
        </>
      }
    >
      <p>{t('trashConfirm.body', { count: clientIds.length })}</p>
      {trash.isError && (
        <Banner tone="danger" role="alert">
          {errorMessage(trash.error)}
        </Banner>
      )}
    </Dialog>
  );
}
