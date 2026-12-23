import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Banner, Button, Dialog } from '@/ui';
import { useDeleteUser } from '../queries';
import type { StaffUser } from '../schemas';

export type DeleteUserDialogProps = {
  /** `false` — yopilmoqda (chiqish animatsiyasi); standart `true`. */
  open?: boolean;
  user: StaffUser;
  onClose: () => void;
  onDeleted: () => void;
};

/**
 * Manba 4.11: «Butunlay o'chirish» tasdiq so'raydi. Cheklovlar (o'zini o'chirish
 * `USER_SELF_PROTECTION`, oxirgi admin `USER_LAST_ADMIN`) serverda — xato kodi matni oynada.
 */
export function DeleteUserDialog({ open = true, user, onClose, onDeleted }: DeleteUserDialogProps) {
  const { t } = useTranslation(['users', 'common']);
  const del = useDeleteUser();

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('delete.title')}
      footer={
        <>
          <Button onClick={onClose}>{t('common:cancel')}</Button>
          <Button
            variant="danger"
            loading={del.isPending}
            onClick={() => del.mutate(user.id, { onSuccess: onDeleted })}
          >
            {t('delete.submit')}
          </Button>
        </>
      }
    >
      <p>{t('delete.confirm', { name: user.name, login: user.login })}</p>
      {del.isError && (
        <Banner tone="danger" role="alert">
          {errorMessage(del.error)}
        </Banner>
      )}
    </Dialog>
  );
}
