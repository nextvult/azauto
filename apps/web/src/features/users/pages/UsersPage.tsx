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
import { UsersIcon } from '../icons';
import { initials } from '../initials';
import type { StaffUser } from '../schemas';
import { useUsersPage, type StatusFilter } from '../useUsersPage';
import '../users.css';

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
      cell: (u) => (
        <span className="users-person">
          <span className="users-avatar" aria-hidden="true">
            {initials(u.name)}
          </span>
          <span className="users-person__name">
            {u.id === me?.id ? t('list.me', { name: u.name }) : u.name}
          </span>
        </span>
      ),
    },
    {
      key: 'login',
      header: t('columns.login'),
      cell: (u) => <span className="users-login">{u.login}</span>,
    },
    {
      key: 'role',
      header: t('columns.role'),
      cell: (u) => <Badge>{t(`shell:roles.${u.role}`)}</Badge>,
    },
    {
      key: 'extension',
      header: t('columns.extension'),
      cell: (u) =>
        u.extension ? (
          <span className="users-ext">
            <UsersIcon name="phone" />
            <span>{u.extension}</span>
          </span>
        ) : (
          ''
        ),
    },
    {
      key: 'status',
      header: t('columns.status'),
      cell: (u) => (
        <span className="users-status" data-active={u.isActive}>
          <Badge tone={u.isActive ? 'success' : 'neutral'}>
            {u.isActive ? t('status.active') : t('status.inactive')}
          </Badge>
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('columns.actions'),
      cell: (u) => (
        <span className="users-actions">
          <Button
            variant="ghost"
            data-size="sm"
            data-icon-only=""
            title={t('actions.edit')}
            aria-label={t('actions.editOf', { name: u.name })}
            onClick={() => p.open({ kind: 'edit', id: u.id })}
          >
            <UsersIcon name="pencil" />
          </Button>
          <Can permission="sessions.manage">
            <Button
              variant="ghost"
              data-size="sm"
              data-icon-only=""
              title={t('actions.sessions')}
              aria-label={t('actions.sessionsOf', { name: u.name })}
              onClick={() => p.open({ kind: 'sessions', id: u.id })}
            >
              <UsersIcon name="devices" />
            </Button>
          </Can>
          {/* Manba 4.11: o'chirish tugmasi o'zingiz uchun ko'rinmaydi (server ham rad etadi). */}
          {u.id !== me?.id && (
            <Button
              variant="ghost"
              data-size="sm"
              data-icon-only=""
              className="users-delete"
              title={t('actions.delete')}
              aria-label={t('actions.deleteOf', { name: u.name })}
              onClick={() => p.open({ kind: 'delete', id: u.id })}
            >
              <UsersIcon name="trash" />
            </Button>
          )}
        </span>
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
        <div className="users-scroll">
          <Table
            caption={t('list.caption')}
            columns={columns}
            rows={p.users}
            rowKey={(u) => u.id}
          />
        </div>
        {list.isFetchNextPageError && (
          <ErrorState message={errorMessage(list.error)} requestId={list.error?.requestId} />
        )}
        {list.hasNextPage && (
          <div className="users-more">
            <div ref={p.sentinelRef} aria-hidden="true" />
            <Button loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
              {t('list.loadMore')}
            </Button>
          </div>
        )}
      </>
    );
  }

  const d = p.dialog;
  const du = p.dialogUser;

  return (
    <section aria-label={t('title')} className="users-page settings-stack">
      <div className="users-toolbar">
        <div role="search" className="users-filters">
          <Field label={t('filters.search')}>
            {(control) => (
              <span className="users-search">
                <UsersIcon name="search" className="users-search__icon" />
                <Input
                  {...control}
                  type="search"
                  value={p.search}
                  placeholder={t('filters.searchPlaceholder')}
                  onChange={(e) => p.setSearch(e.target.value)}
                />
              </span>
            )}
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
        <Button variant="primary" onClick={() => p.open({ kind: 'create' })}>
          <UsersIcon name="plus" />
          {t('add')}
        </Button>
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
