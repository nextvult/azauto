import { ROLES, type Role } from '@azauto/shared';
import { useMemo } from 'react';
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
  Refreshing,
  Reveal,
  SkeletonTable,
  Table,
  toast,
  usePresenceValue,
  type TableColumn,
} from '@/ui';
import { DeleteUserDialog } from '../components/DeleteUserDialog';
import { UserFormDialog } from '../components/UserFormDialog';
import { UserSessionsDialog } from '../components/UserSessionsDialog';
import { UsersIcon } from '../icons';
import { initials } from '../initials';
import { SettingsSlot } from '../settingsSlots';
import type { StaffUser } from '../schemas';
import { useUsersPage, type StatusFilter } from '../useUsersPage';
import '../users.css';

/** «+998901234567» → «+998 90 123 45 67» (maket); boshqa ko'rinish o'zgarmaydi. */
function displayPhone(phone: string): string {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(phone);
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone;
}

/** F.8.1 `/settings/users` — «Xodimlar va loginlar» (manba 4.11, `users.manage`). */
/** Jadval qatori balandligi (avatar + ism/login) — skelet qatori shunga teng. */
const USER_ROW_PX = 49;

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
          <span className="users-person__name" title={u.name}>
            {u.name}
          </span>
          {u.id === me?.id && <Badge>{t('list.you')}</Badge>}
        </span>
      ),
    },
    {
      key: 'login',
      header: t('columns.login'),
      cell: (u) => (
        <span className="users-login" title={u.login}>
          {u.login}
        </span>
      ),
    },
    {
      key: 'role',
      header: t('columns.role'),
      cell: (u) => <Badge>{t(`shell:roles.${u.role}`)}</Badge>,
    },
    {
      key: 'phone',
      header: t('columns.phone'),
      cell: (u) => (u.phone ? <span className="users-phone">{displayPhone(u.phone)}</span> : '—'),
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
          '—'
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
      header: <span className="users-sr">{t('columns.actions')}</span>,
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
    if (list.isPending) {
      return (
        <SkeletonTable rows={8} columns={7} rowHeight={USER_ROW_PX} label={t('list.loading')} />
      );
    }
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
        <EmptyState
          title={t('list.emptyFiltered')}
          action={<Button onClick={p.resetFilters}>{t('filters.reset')}</Button>}
        />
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
      // Qidiruv/rol/holat almashganda eski ro'yxat qoladi (`keepPreviousData`), ustida yengil belgi.
      <Refreshing busy={list.isPlaceholderData}>
        <Reveal className="users-scroll">
          <Table
            aria-label={t('list.caption')}
            columns={columns}
            rows={p.users}
            rowKey={(u) => u.id}
          />
        </Reveal>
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
      </Refreshing>
    );
  }

  // Yopilgan oyna chiqish animatsiyasi davomida oxirgi holat bilan chiziladi (`open={false}`).
  const live = useMemo(
    () => (p.dialog ? { d: p.dialog, du: p.dialogUser } : null),
    [p.dialog, p.dialogUser],
  );
  const shown = usePresenceValue(live);
  const d = shown.value?.d;
  const du = shown.value?.du;
  const open = shown.open;

  return (
    <div className="users-page settings-stack">
      <SettingsSlot name="headActions">
        <Button onClick={() => p.open({ kind: 'create' })}>
          <UsersIcon name="plus" />
          {t('add')}
        </Button>
      </SettingsSlot>
      <section className="settings-card users-card" aria-labelledby="users-list-title">
        <header className="settings-card__head">
          <div className="settings-card__heading">
            <h2 id="users-list-title" className="settings-card__title">
              <UsersIcon name="staff" />
              {t('list.caption')}
              {!list.hasNextPage && list.data && <Badge>{p.users.length}</Badge>}
            </h2>
            <p className="settings-card__hint">{t('list.hint')}</p>
          </div>
        </header>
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
        {renderList()}
      </section>

      {d?.kind === 'create' && (
        <UserFormDialog
          open={open}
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
          open={open}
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
          open={open}
          user={du}
          onClose={p.close}
          onDeleted={() => {
            toast.success(t('toast.deleted'));
            p.close();
          }}
        />
      )}
      {d?.kind === 'sessions' && du && (
        <UserSessionsDialog open={open} user={du} onClose={p.close} />
      )}
    </div>
  );
}
