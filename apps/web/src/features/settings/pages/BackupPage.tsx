import { settingDefault, type BackupRun } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { Can } from '@/auth/Can';
import { usePermission } from '@/auth/usePermission';
import { formatDate } from '@/lib/format';
import { NEXT_PAGE_ONCE, useFlatItems } from '@/lib/infinite';
import {
  Banner,
  Button,
  ErrorState,
  Section,
  SkeletonTable,
  SkeletonText,
  Table,
  type TableColumn,
  toast,
} from '@/ui';
import { DataTransfer } from '../components/DataTransfer';
import { formatBytes } from '../opsFormat';
import { useBackupDownload, useBackupRuns, useBackupStatus, useRunBackup } from '../opsQueries';
import '../ops.css';

/**
 * `/settings/backup` — «Ma'lumot va tiklash» (manba 01: 4.7 va 6, 06: 3.3 va 3.8; tz/09 7.2.5).
 * Server zaxirasi holati va «Hozir zaxira olish», zaxira tarixi (yuklab olish), CSV import/eksport
 * (7.9), Savat va Oxirgi o'zgarishlar havolalari. Zaxiradan tiklash — faqat serverda (7.8.6).
 */

function useTz() {
  return usePublicSettingsQuery().data?.['company.timezone'] ?? settingDefault('company.timezone');
}

function BackupStatusBlock() {
  const { t, i18n } = useTranslation(['settings', 'monitor', 'errors']);
  const status = useBackupStatus();
  const run = useRunBackup();
  const timeZone = useTz();
  const date = (iso: string | null | undefined) =>
    iso ? formatDate(iso, { locale: i18n.language, timeZone, style: 'datetime' }) : '—';

  const onRun = () =>
    run.mutate(undefined, {
      onSuccess: () => toast.success(t('settings:backup.started')),
      onError: (e) => toast.error(errorMessage(e)),
    });

  return (
    <Section
      title={t('settings:backup.serverTitle')}
      titleId="backup-server"
      actions={
        <Can permission="backup.run">
          <Button
            variant="primary"
            size="sm"
            loading={run.isPending}
            disabled={!status.data || status.data.running}
            onClick={onRun}
          >
            {status.data?.running ? t('settings:backup.running') : t('settings:backup.runNow')}
          </Button>
        </Can>
      }
    >
      {status.isPending ? (
        <SkeletonText lines={3} />
      ) : status.isError ? (
        <ErrorState message={errorMessage(status.error)} onRetry={() => void status.refetch()} />
      ) : (
        <div className="ops-stack">
          {status.data.warnings.map((w) => (
            <Banner key={w} tone={w === 'BACKUP_DISABLED' ? 'info' : 'warning'} role="status">
              {t(`monitor:codes.${w}`, { defaultValue: w, ageMin: '—', errors: '—' })}
            </Banner>
          ))}
          <dl className="ops-facts">
            <dt>{t('settings:backup.lastOk')}</dt>
            <dd>
              {status.data.lastOk
                ? [
                    date(status.data.lastOk.finishedAt),
                    status.data.lastOk.dbBytes !== null
                      ? formatBytes(status.data.lastOk.dbBytes, i18n.language)
                      : null,
                    t(`settings:backup.remote.${status.data.lastOk.remoteStatus}`),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : t('settings:backup.never')}
            </dd>
            {status.data.lastRun?.status === 'FAILED' && (
              <>
                <dt>{t('settings:backup.lastError')}</dt>
                <dd className="ops-error">
                  {date(status.data.lastRun.finishedAt)} ·{' '}
                  {t(`errors:${status.data.lastRun.error ?? 'UNKNOWN'}`, {
                    defaultValue: status.data.lastRun.error ?? '—',
                  })}
                </dd>
              </>
            )}
            <dt>{t('settings:backup.interval')}</dt>
            <dd>
              {status.data.enabled
                ? t('settings:backup.everyMin', { n: status.data.intervalMinutes })
                : t('settings:backup.disabled')}
            </dd>
            <dt>{t('settings:backup.remoteTitle')}</dt>
            <dd>
              {status.data.remote.configured
                ? status.data.remote.encrypted
                  ? t('settings:backup.remoteEncrypted')
                  : t('settings:backup.remoteOn')
                : t('settings:backup.remoteOff')}
            </dd>
            <dt>{t('settings:backup.localCount')}</dt>
            <dd>{status.data.localCount}</dd>
            {status.data.preRestore.length > 0 && (
              <>
                <dt>{t('settings:backup.preRestore')}</dt>
                <dd>
                  <ul className="ops-plain">
                    {status.data.preRestore.map((n) => (
                      <li key={n}>
                        <code>{n}</code>
                      </li>
                    ))}
                  </ul>
                </dd>
              </>
            )}
          </dl>
        </div>
      )}
    </Section>
  );
}

function BackupHistory() {
  const { t, i18n } = useTranslation('settings');
  const runs = useBackupRuns();
  const items = useFlatItems(runs.data);
  const download = useBackupDownload();
  const canDownload = usePermission('backup.download');
  const timeZone = useTz();

  const onDownload = (r: BackupRun) =>
    download.mutate(r.id, {
      onSuccess: ({ url }) => {
        // Imzolangan havola: brauzer o'zi yuklaydi (`Content-Disposition: attachment`).
        const a = document.createElement('a');
        a.href = url;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
      },
      onError: (e) => toast.error(errorMessage(e)),
    });

  const columns: TableColumn<BackupRun>[] = [
    {
      key: 'at',
      header: t('backup.history.at'),
      cell: (r) =>
        formatDate(r.finishedAt ?? r.startedAt, {
          locale: i18n.language,
          timeZone,
          style: 'datetime',
        }),
    },
    { key: 'kind', header: t('backup.history.kind'), cell: (r) => t(`backup.kind.${r.kind}`) },
    {
      key: 'status',
      header: t('backup.history.status'),
      cell: (r) => (
        <span
          className="ops-status"
          data-status={r.status === 'OK' ? 'OK' : r.status === 'FAILED' ? 'CRIT' : 'WARN'}
        >
          {t(`backup.status.${r.status}`)}
          {r.error ? ` · ${t(`errors:${r.error}`, { defaultValue: r.error })}` : ''}
        </span>
      ),
    },
    {
      key: 'size',
      header: t('backup.history.size'),
      cell: (r) => (r.dbBytes !== null ? formatBytes(r.dbBytes, i18n.language) : '—'),
    },
    {
      key: 'remote',
      header: t('backup.history.remote'),
      cell: (r) => t(`backup.remote.${r.remoteStatus}`),
    },
    ...(canDownload
      ? [
          {
            key: 'dl',
            header: '',
            cell: (r: BackupRun) =>
              r.status === 'OK' && r.fileName ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onDownload(r)}
                  disabled={download.isPending}
                >
                  {t('backup.download')}
                </Button>
              ) : null,
          },
        ]
      : []),
  ];

  return (
    <Section
      title={t('backup.history.title')}
      titleId="backup-history"
      flush
      footer={
        runs.hasNextPage ? (
          <Button
            size="sm"
            variant="ghost"
            loading={runs.isFetchingNextPage}
            onClick={() => void runs.fetchNextPage(NEXT_PAGE_ONCE)}
          >
            {t('backup.history.more')}
          </Button>
        ) : undefined
      }
    >
      {runs.isPending ? (
        <SkeletonTable rows={5} columns={5} />
      ) : runs.isError ? (
        <ErrorState message={errorMessage(runs.error)} onRetry={() => void runs.refetch()} />
      ) : (
        <Table
          columns={columns}
          rows={items}
          rowKey={(r) => r.id}
          aria-label={t('backup.history.title')}
          empty={t('backup.history.empty')}
        />
      )}
    </Section>
  );
}

function Links() {
  const { t } = useTranslation('settings');
  const trash = usePermission('clients.trash');
  const audit = usePermission('audit.read');
  if (!trash && !audit) return null;
  return (
    <nav className="ops-links" aria-label={t('backup.links')}>
      {trash && (
        <Link to="/clients/trash" className="ops-link">
          {t('backup.trash')}
        </Link>
      )}
      {audit && (
        <Link to="/settings/audit" className="ops-link">
          {t('backup.recent')}
        </Link>
      )}
    </nav>
  );
}

export default function BackupPage() {
  return (
    <div className="settings-stack ui-reveal">
      <BackupStatusBlock />
      <BackupHistory />
      <DataTransfer />
      <Links />
    </div>
  );
}
