import { settingDefault, type DataJob } from '@azauto/shared';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { formatDate } from '@/lib/format';
import { NEXT_PAGE_ONCE, useFlatItems } from '@/lib/infinite';
import {
  Button,
  ErrorState,
  Field,
  Section,
  Select,
  SkeletonTable,
  Table,
  type TableColumn,
  toast,
} from '@/ui';
import { saveBlob } from '../opsFormat';
import {
  downloadDataFile,
  useDataEntities,
  useDataJobs,
  useJobAction,
  useStartExport,
  useStartImport,
} from '../opsQueries';

/** Mijozlar importida mavjud telefon (7.9.3): bo'sh maydonlarni to'ldirish yoki tegmaslik. */
const ON_EXISTING = {
  CLIENTS: ['FILL_EMPTY', 'SKIP'],
  PRODUCTS: ['UPDATE', 'SKIP'],
} as const;
type OnExisting = 'FILL_EMPTY' | 'UPDATE' | 'SKIP';
const ACTIVE = new Set(['QUEUED', 'RUNNING', 'AWAITING_CONFIRM']);

/**
 * CSV import va eksport (tz/09 7.9): ob'ekt (`GET /data/entities` — ruxsati borlari: mijozlar,
 * tovarlar), shablon, fayl yuklash → tekshiruv natijasi → «Saqlash» (`apply`) yoki bekor qilish;
 * fon eksporti; ishlar ro'yxati (natija va `errors.csv`). Holat `data.job.*` socket bilan yangilanadi.
 */
export function DataTransfer() {
  const { t, i18n } = useTranslation(['settings', 'errors']);
  const entities = useDataEntities();
  const jobs = useDataJobs();
  const items = useFlatItems(jobs.data);
  const startImport = useStartImport();
  const startExport = useStartExport();
  const action = useJobAction();
  const timeZone =
    usePublicSettingsQuery().data?.['company.timezone'] ?? settingDefault('company.timezone');
  const fileRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState('');
  const [onExisting, setOnExisting] = useState<OnExisting | null>(null);

  const list = entities.data?.items ?? [];
  const entity = list.find((e) => e.entity === picked) ?? list[0];
  const existingChoices: readonly OnExisting[] =
    entity?.entity === 'CLIENTS' || entity?.entity === 'PRODUCTS' ? ON_EXISTING[entity.entity] : [];
  const existingValue: OnExisting =
    onExisting && existingChoices.includes(onExisting)
      ? onExisting
      : (existingChoices[0] ?? 'SKIP');
  const entityName = (e: string) => t(`settings:data.entity.${e}`, { defaultValue: e });
  const fail = (e: unknown) => toast.error(errorMessage(e));

  const download = (path: string, filename: string) =>
    void downloadDataFile(path).then((b) => saveBlob(b, filename), fail);

  const onFile = (file: File | undefined) => {
    if (!file || !entity) return;
    startImport.mutate(
      {
        entity: entity.entity,
        options: existingChoices.length ? { onExisting: existingValue } : {},
        file,
      },
      { onSuccess: () => toast.success(t('settings:data.importQueued')), onError: fail },
    );
    if (fileRef.current) fileRef.current.value = '';
  };

  const columns: TableColumn<DataJob>[] = [
    {
      key: 'at',
      header: t('settings:data.jobs.at'),
      cell: (j) => formatDate(j.createdAt, { locale: i18n.language, timeZone, style: 'datetime' }),
    },
    {
      key: 'what',
      header: t('settings:data.jobs.what'),
      cell: (j) => `${t(`settings:data.kind.${j.kind}`)} · ${entityName(j.entity)}`,
    },
    {
      key: 'status',
      header: t('settings:data.jobs.status'),
      cell: (j) => (
        <span
          className="ops-status"
          data-status={
            j.status === 'DONE'
              ? 'OK'
              : j.status === 'FAILED'
                ? 'CRIT'
                : j.status === 'CANCELLED'
                  ? 'OFF'
                  : 'WARN'
          }
        >
          {t(`settings:data.status.${j.status}`)}
          {j.status === 'RUNNING' && j.totalRows
            ? ` · ${Math.min(100, Math.round((j.processed / j.totalRows) * 100))}%`
            : ''}
          {j.error ? ` · ${t(`errors:${j.error}`, { defaultValue: j.error })}` : ''}
        </span>
      ),
    },
    {
      key: 'counts',
      header: t('settings:data.jobs.counts'),
      cell: (j) =>
        j.kind === 'EXPORT'
          ? j.processed > 0
            ? t('settings:data.jobs.rows', { n: j.processed })
            : '—'
          : t('settings:data.jobs.importCounts', {
              total: j.totalRows ?? j.processed,
              created: j.created,
              updated: j.updated,
              skipped: j.skipped,
              failed: j.failed,
            }),
    },
    {
      key: 'actions',
      header: '',
      cell: (j) => (
        <span className="ops-actions">
          {j.status === 'AWAITING_CONFIRM' && (
            <Button
              size="sm"
              variant="primary"
              disabled={action.isPending}
              onClick={() => action.mutate({ id: j.id, action: 'apply' }, { onError: fail })}
            >
              {t('settings:data.apply')}
            </Button>
          )}
          {ACTIVE.has(j.status) && !j.cancelRequested && (
            <Button
              size="sm"
              variant="ghost"
              disabled={action.isPending}
              onClick={() => action.mutate({ id: j.id, action: 'cancel' }, { onError: fail })}
            >
              {t('common:cancel')}
            </Button>
          )}
          {j.hasResult && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                download(
                  `/data/jobs/${j.id}/result`,
                  `${j.entity.toLowerCase()}-${j.createdAt.slice(0, 10)}.csv`,
                )
              }
            >
              {t('settings:data.result')}
            </Button>
          )}
          {j.hasErrors && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                download(`/data/jobs/${j.id}/errors`, `errors-${j.id.slice(0, 8)}.csv`)
              }
            >
              {t('settings:data.errorsFile')}
            </Button>
          )}
        </span>
      ),
    },
  ];

  if (entities.isError) {
    return (
      <Section title={t('settings:data.title')} titleId="data-transfer">
        <ErrorState
          message={errorMessage(entities.error)}
          onRetry={() => void entities.refetch()}
        />
      </Section>
    );
  }
  if (!entities.isPending && list.length === 0) return null;

  return (
    <Section
      title={t('settings:data.title')}
      titleId="data-transfer"
      flush
      footer={
        jobs.hasNextPage ? (
          <Button
            size="sm"
            variant="ghost"
            loading={jobs.isFetchingNextPage}
            onClick={() => void jobs.fetchNextPage(NEXT_PAGE_ONCE)}
          >
            {t('settings:backup.history.more')}
          </Button>
        ) : undefined
      }
    >
      {entity && (
        <div className="ops-toolbar">
          <Field label={t('settings:data.entityLabel')}>
            <Select
              value={entity.entity}
              onChange={(e) => setPicked(e.target.value)}
              options={list.map((e) => ({ value: e.entity, label: entityName(e.entity) }))}
            />
          </Field>
          {entity.canImport && existingChoices.length > 0 && (
            <Field label={t('settings:data.onExisting')}>
              <Select
                value={existingValue}
                onChange={(e) => setOnExisting(e.target.value as OnExisting)}
                options={existingChoices.map((v) => ({
                  value: v,
                  label: t(`settings:data.existing.${v}`),
                }))}
              />
            </Field>
          )}
          <div className="ops-actions ops-toolbar__buttons">
            {entity.canImport && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  hidden
                  aria-label={t('settings:data.import')}
                  onChange={(e) => onFile(e.target.files?.[0])}
                />
                <Button
                  variant="primary"
                  size="sm"
                  loading={startImport.isPending}
                  onClick={() => fileRef.current?.click()}
                >
                  {t('settings:data.import')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    download(
                      `/data/entities/${entity.entity}/template.csv`,
                      `${entity.entity.toLowerCase()}-template.csv`,
                    )
                  }
                >
                  {t('settings:data.template')}
                </Button>
              </>
            )}
            {entity.canExport && (
              <Button
                size="sm"
                loading={startExport.isPending}
                onClick={() =>
                  startExport.mutate(entity.entity, {
                    onSuccess: () => toast.success(t('settings:data.exportQueued')),
                    onError: fail,
                  })
                }
              >
                {t('settings:data.export')}
              </Button>
            )}
          </div>
        </div>
      )}
      {jobs.isPending || entities.isPending ? (
        <SkeletonTable rows={4} columns={5} />
      ) : jobs.isError ? (
        <ErrorState message={errorMessage(jobs.error)} onRetry={() => void jobs.refetch()} />
      ) : (
        <Table
          columns={columns}
          rows={items}
          rowKey={(j) => j.id}
          aria-label={t('settings:data.jobs.title')}
          empty={t('settings:data.jobs.empty')}
        />
      )}
    </Section>
  );
}
