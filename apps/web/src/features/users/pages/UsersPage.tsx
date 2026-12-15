import { ROLES, type Role } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Can } from '@/auth/Can';
import { useAuth } from '@/auth/useAuth';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Select,
  Spinner,
  Table,
  toast,
  type TableColumn,
} from '@/ui';
import { DeleteUserDialog } from '../components/DeleteUserDialog';
import { UserFormDialog } from '../components/UserFormDialog';
import { UserSessionsDialog } from '../components/UserSessionsDialog';
import type { StaffUser } from '../schemas';
import { useUsersPage, type StatusFilter } from '../useUsersPage';

/** F.8.1 `/settings/users` — «Xodimlar va loginlar» (manba 4.11, `users.manage`). */
export default function UsersPage() {
  const { t } = useTranslation(['users', 'shell', 'common']);
  const { user: me } = useAuth();
  const p = useUsersPage();
  const { list } = p;

  const columns: TableColumn<StaffUser>[] = [
    {
      key: 'name',
      header: t('columns.name'),
      cell: (u) => (u.id === me?.id ? t('list.me', { name: u.name }) : u.name),
    },
    { key: 'login', header: t('columns.login'), cell: (u) => u.login },
    {
      key: 'role',
      header: t('columns.role'),
      cell: (u) => <Badge>{t(`shell:roles.${u.role}`)}</Badge>,
    },
    { key: 'extension', header: t('columns.extension'), cell: (u) => u.extension ?? '' },
    {
      key: 'status',
      header: t('columns.status'),
      cell: (u) => (
        <Badge tone={u.isActive ? 'success' : 'neutral'}>
          {u.isActive ? t('status.active') : t('status.inactive')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t('columns.actions'),
      cell: (u) => (
        <>
          <Button
            variant="ghost"
            aria-label={t('actions.editOf', { name: u.name })}
            onClick={() => p.open({ kind: 'edit', id: u.id })}
          >
            {t('actions.edit')}
          </Button>
          <Can permission="sessions.manage">
            <Button
              variant="ghost"
              aria-label={t('actions.sessionsOf', { name: u.name })}
              onClick={() => p.open({ kind: 'sessions', id: u.id })}
            >
              {t('actions.sessions')}
            </Button>
          </Can>
          {/* Manba 4.11: o'chirish tugmasi o'zingiz uchun ko'rinmaydi (server ham rad etadi). */}
          {u.id !== me?.id && (
            <Button
              variant="ghost"
              aria-label={t('actions.deleteOf', { name: u.name })}
              onClick={() => p.open({ kind: 'delete', id: u.id })}
            >
              {t('actions.delete')}
            </Button>
          )}
        </>
      ),
    },
  ];

  const roleOptions = ROLES.map((r) => ({ value: r, label: t(`shell:roles.${r}`) }));
  const statusOptions = [
    { value: 'active', label: t('status.active') },
    { value: 'inactive', label: t('status.inactive') },
  ];

  function renderList() {
    if (list.isPending) return <Spinner label={t('list.loading')} />;
    if (list.isError && !list.data) {
      return (
        <ErrorState
          message={errorMessage(list.error)}
          requestId={list.error.requestId}
          onRetry={() => void list.refetch()}
        />
      );
    }
    if (p.users.length === 0) {
      return p.filtered ? (
        <EmptyState title={t('list.emptyFiltered')} />
      ) : (
        <EmptyState
          title={t('list.empty')}
          action={
            <Button variant="primary" onClick={() => p.open({ kind: 'create' })}>
              {t('add')}
            </Button>
          }
        />
      );
    }
    return (
      <>
        <Table caption={t('list.caption')} columns={columns} rows={p.users} rowKey={(u) => u.id} />
        {list.isFetchNextPageError && (
          <ErrorState message={errorMessage(list.error)} requestId={list.error?.requestId} />
        )}
        {list.hasNextPage && (
          <>
            <div ref={p.sentinelRef} aria-hidden="true" />
            <Button loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
              {t('list.loadMore')}
            </Button>
          </>
        )}
      </>
    );
  }

  const d = p.dialog;
  const du = p.dialogUser;

  return (
    <section aria-labelledby="users-title">
      <header>
        <h1 id="users-title">{t('title')}</h1>
        <Button variant="primary" onClick={() => p.open({ kind: 'create' })}>
          {t('add')}
        </Button>
      </header>

      <div role="search">
        <Field label={t('filters.search')}>
          <Input
            type="search"
            value={p.search}
            placeholder={t('filters.searchPlaceholder')}
            onChange={(e) => p.setSearch(e.target.value)}
          />
        </Field>
        <Field label={t('filters.role')}>
          <Select
            value={p.role}
            options={roleOptions}
            placeholder={t('filters.allRoles')}
            onChange={(e) => p.setRole(e.target.value as Role | '')}
          />
        </Field>
        <Field label={t('filters.status')}>
          <Select
            value={p.status}
            options={statusOptions}
            placeholder={t('filters.allStatuses')}
            onChange={(e) => p.setStatus(e.target.value as StatusFilter)}
          />
        </Field>
      </div>

      {renderList()}

      {d?.kind === 'create' && (
        <UserFormDialog
          user={null}
          onClose={p.close}
          onDone={() => {
            toast.success(t('toast.created'));
            p.close();
          }}
        />
      )}
      {d?.kind === 'edit' && du && (
        <UserFormDialog
          key={du.id}
          user={du}
          onClose={p.close}
          onDone={() => {
            toast.success(t('toast.updated'));
            p.close();
          }}
        />
      )}
      {d?.kind === 'delete' && du && (
        <DeleteUserDialog
          user={du}
          onClose={p.close}
          onDeleted={() => {
            toast.success(t('toast.deleted'));
            p.close();
          }}
        />
      )}
      {d?.kind === 'sessions' && du && <UserSessionsDialog user={du} onClose={p.close} />}
    </section>
  );
}
