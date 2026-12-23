import { settingDefault, type StatusItem, type SystemCleanupResponse } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { Can } from '@/auth/Can';
import { usePermission } from '@/auth/usePermission';
import { formatDate } from '@/lib/format';
import {
  Banner,
  Button,
  ErrorState,
  Field,
  Input,
  Section,
  SkeletonTable,
  Table,
  type TableColumn,
  toast,
} from '@/ui';
import { SettingsCard } from '../components/SettingsCard';
import { ResetToDefault, SettingsForm } from '../components/SettingsForm';
import { errorAt, objectCodec, scalarCodec, type SettingCodec } from '../form';
import { useCheckNow, useIgnoreCheck, useSystemCleanup, useSystemStatus } from '../opsQueries';
import type { SettingsFormApi } from '../useSettingsForm';
import '../ops.css';

/**
 * `/settings/system` — Tizim holati (manba 01: 4.21 va 7, 06: 3.2; tz/09 7.7). Oxirgi tekshiruv
 * vaqti, qatorlar muhimligi bo'yicha (qizil → sariq → yaxshi → o'chiq), «Kuzatmaslik» /
 * «Kuzatishni yoqish», «Hozir tekshirish», nazorat sozlamalari (7.15) va tozalash ishlari (7.11.3).
 */
const MONITOR_CODECS: readonly SettingCodec[] = [
  scalarCodec('monitor.intervalMinutes'),
  scalarCodec('monitor.alertCooldownHours'),
  objectCodec('monitor.disk'),
];

function useTz() {
  return usePublicSettingsQuery().data?.['company.timezone'] ?? settingDefault('company.timezone');
}

function StatusList() {
  const { t, i18n } = useTranslation(['settings', 'monitor']);
  const status = useSystemStatus();
  const check = useCheckNow();
  const ignore = useIgnoreCheck();
  const canManage = usePermission('monitor.manage');
  const timeZone = useTz();

  const onCheck = () =>
    check.mutate(undefined, {
      onSuccess: () => toast.success(t('settings:system.checkQueued')),
      onError: (e) => toast.error(errorMessage(e)),
    });
  const onIgnore = (i: StatusItem) =>
    ignore.mutate(
      { key: i.key, subject: i.subject || undefined, ignored: !i.ignored },
      { onError: (e) => toast.error(errorMessage(e)) },
    );

  const columns: TableColumn<StatusItem>[] = [
    {
      key: 'status',
      header: t('settings:system.status'),
      cell: (i) => (
        <span className="ops-status" data-status={i.status}>
          <span className="ops-dot" data-status={i.status} aria-hidden="true" />
          {t(`monitor:status.${i.status}`)}
        </span>
      ),
    },
    {
      key: 'name',
      header: t('settings:system.check'),
      cell: (i) =>
        `${t(`monitor:checks.${i.key.replace(/\./g, '_')}`, { defaultValue: i.key })}${i.subject ? ` · ${i.subject}` : ''}`,
    },
    {
      key: 'group',
      header: t('settings:system.group'),
      cell: (i) => t(`monitor:groups.${i.group}`, { defaultValue: i.group }),
    },
    {
      key: 'reason',
      header: t('settings:system.reason'),
      cell: (i) => t(`monitor:codes.${i.code}`, { ...(i.params ?? {}), defaultValue: i.code }),
    },
    {
      key: 'since',
      header: t('settings:system.since'),
      cell: (i) =>
        i.status === 'OK' || i.status === 'OFF' || !i.since
          ? '—'
          : formatDate(i.since, { locale: i18n.language, timeZone, style: 'datetime' }),
    },
    ...(canManage
      ? [
          {
            key: 'ignore',
            header: '',
            cell: (i: StatusItem) =>
              i.ignorable ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onIgnore(i)}
                  disabled={ignore.isPending}
                >
                  {i.ignored ? t('settings:system.unignore') : t('settings:system.ignore')}
                </Button>
              ) : null,
          },
        ]
      : []),
  ];

  return (
    <Section
      title={t('settings:system.checks')}
      titleId="system-checks"
      flush
      actions={
        <>
          {status.data?.checkedAt && (
            <span className="ops-muted">
              {t('settings:system.checkedAt', {
                time: formatDate(status.data.checkedAt, {
                  locale: i18n.language,
                  timeZone,
                  style: 'datetime',
                }),
              })}
            </span>
          )}
          <Can permission="monitor.manage">
            <Button size="sm" variant="secondary" loading={check.isPending} onClick={onCheck}>
              {t('settings:system.checkNow')}
            </Button>
          </Can>
        </>
      }
    >
      {status.isPending ? (
        <SkeletonTable rows={8} columns={5} />
      ) : status.isError ? (
        <ErrorState message={errorMessage(status.error)} onRetry={() => void status.refetch()} />
      ) : (
        <>
          {status.data.stale && (
            <Banner tone="danger" role="alert">
              {t('monitor:stale')}
            </Banner>
          )}
          <Table
            columns={columns}
            rows={status.data.items}
            rowKey={(i) => `${i.key}#${i.subject}`}
            aria-label={t('settings:system.checks')}
            empty={t('settings:system.empty')}
          />
        </>
      )}
    </Section>
  );
}

type CleanupRow = SystemCleanupResponse['items'][number];

function CleanupList() {
  const { t, i18n } = useTranslation('settings');
  const cleanup = useSystemCleanup();
  const timeZone = useTz();
  const columns: TableColumn<CleanupRow>[] = [
    { key: 'key', header: t('system.cleanup.job'), cell: (r) => r.description || r.key },
    { key: 'module', header: t('system.cleanup.module'), cell: (r) => String(r.module) },
    {
      key: 'every',
      header: t('system.cleanup.every'),
      cell: (r) => t('system.cleanup.hours', { n: r.everyHours }),
    },
    {
      key: 'last',
      header: t('system.cleanup.lastRun'),
      cell: (r) =>
        r.lastRunAt
          ? formatDate(r.lastRunAt, { locale: i18n.language, timeZone, style: 'datetime' })
          : '—',
    },
    {
      key: 'result',
      header: t('system.cleanup.result'),
      cell: (r) =>
        r.error ? (
          <span className="ops-error">{r.error}</span>
        ) : r.deleted !== null ? (
          t('system.cleanup.deleted', { n: r.deleted })
        ) : (
          '—'
        ),
    },
  ];
  return (
    <Section title={t('system.cleanup.title')} titleId="system-cleanup" flush>
      {cleanup.isPending ? (
        <SkeletonTable rows={5} columns={5} />
      ) : cleanup.isError ? (
        <ErrorState message={errorMessage(cleanup.error)} onRetry={() => void cleanup.refetch()} />
      ) : (
        <Table
          columns={columns}
          rows={cleanup.data.items}
          rowKey={(r) => r.key}
          aria-label={t('system.cleanup.title')}
          empty={t('system.empty')}
        />
      )}
    </Section>
  );
}

function MonitorFields({ api }: { api: SettingsFormApi }) {
  const { t } = useTranslation('settings');
  const { register, formState } = api.form;
  const errors = formState.errors;
  const num = { valueAsNumber: true } as const;
  return (
    <SettingsCard id="settings-monitor" icon="shield" title={t('system.settingsTitle')}>
      <Field label={t('system.intervalMinutes')} error={errorAt(errors, 'monitor.intervalMinutes')}>
        <Input {...register('monitor.intervalMinutes', num)} type="number" inputMode="numeric" />
      </Field>
      <Field
        label={t('system.alertCooldownHours')}
        error={errorAt(errors, 'monitor.alertCooldownHours')}
      >
        <Input {...register('monitor.alertCooldownHours', num)} type="number" inputMode="numeric" />
      </Field>
      <Field label={t('system.diskWarn')} error={errorAt(errors, 'monitor.disk.warnFreePct')}>
        <Input {...register('monitor.disk.warnFreePct', num)} type="number" inputMode="numeric" />
      </Field>
      <Field label={t('system.diskCrit')} error={errorAt(errors, 'monitor.disk.critFreePct')}>
        <Input {...register('monitor.disk.critFreePct', num)} type="number" inputMode="numeric" />
      </Field>
      <div className="settings-field settings-field--full settings-field--reset">
        <ResetToDefault api={api} settingKey="monitor.disk" name={t('system.diskWarn')} />
      </div>
    </SettingsCard>
  );
}

export default function SystemStatusPage() {
  return (
    <div className="settings-stack">
      <StatusList />
      <SettingsForm codecs={MONITOR_CODECS}>{(api) => <MonitorFields api={api} />}</SettingsForm>
      <CleanupList />
    </div>
  );
}
