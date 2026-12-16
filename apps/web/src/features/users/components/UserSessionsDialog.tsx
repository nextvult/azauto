import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { formatDate } from '@/lib/format';
import { Banner, Button, Dialog, EmptyState, ErrorState, SkeletonTable, Table, toast } from '@/ui';
import { useRevokeUserSessions, useUserSessions } from '../queries';
import type { StaffSession, StaffUser } from '../schemas';

export type UserSessionsDialogProps = {
  user: StaffUser;
  onClose: () => void;
  /** `false` — yopilmoqda (chiqish animatsiyasi); standart `true`. */
  open?: boolean;
};

/** F.8.1: boshqa xodim sessiyalari (`sessions.manage`): ro'yxat va hammasini yopish. */
export function UserSessionsDialog({ user, onClose, open = true }: UserSessionsDialogProps) {
  const { t } = useTranslation(['users', 'common']);
  const { locale } = useLocale();
  const settings = usePublicSettingsQuery();
  const timeZone =
    settings.data?.['company.timezone'] ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const sessions = useUserSessions(user.id, true);
  const revoke = useRevokeUserSessions();
  const fmt = (iso: string) => formatDate(iso, { locale, timeZone, style: 'datetime' });

  const columns = [
    {
      key: 'device',
      header: t('sessions.device'),
      cell: (s: StaffSession) => t(`sessions.deviceType.${s.deviceType}`),
    },
    {
      key: 'browser',
      header: t('sessions.browser'),
      cell: (s: StaffSession) => s.userAgent ?? t('sessions.unknownBrowser'),
    },
    { key: 'ip', header: t('sessions.ip'), cell: (s: StaffSession) => s.ip },
    {
      key: 'createdAt',
      header: t('sessions.createdAt'),
      cell: (s: StaffSession) => fmt(s.createdAt),
    },
    {
      key: 'lastUsedAt',
      header: t('sessions.lastUsed'),
      cell: (s: StaffSession) => fmt(s.lastUsedAt),
    },
  ];

  const items = sessions.data ?? [];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('sessions.title', { name: user.name })}
      footer={
        <>
          <Button onClick={onClose}>{t('common:close')}</Button>
          {items.length > 0 && (
            <Button
              variant="danger"
              loading={revoke.isPending}
              onClick={() =>
                revoke.mutate(user.id, {
                  onSuccess: () => toast.success(t('toast.sessionsRevoked')),
                })
              }
            >
              {t('sessions.revokeAll')}
            </Button>
          )}
        </>
      }
    >
      {revoke.isError && (
        <Banner tone="danger" role="alert">
          {errorMessage(revoke.error)}
        </Banner>
      )}
      {sessions.isPending ? (
        <SkeletonTable rows={3} columns={4} label={t('sessions.loading')} />
      ) : sessions.isError ? (
        <ErrorState
          message={errorMessage(sessions.error)}
          requestId={sessions.error.requestId}
          onRetry={() => void sessions.refetch()}
        />
      ) : (
        <Table
          caption={t('sessions.caption')}
          columns={columns}
          rows={items}
          rowKey={(s) => s.id}
          empty={<EmptyState title={t('sessions.empty')} />}
        />
      )}
    </Dialog>
  );
}
