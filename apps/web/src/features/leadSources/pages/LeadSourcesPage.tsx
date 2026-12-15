import { settingDefault } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePipelineStagesQuery, usePublicSettingsQuery } from '@/app/bootQueries';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { formatDate } from '@/lib/format';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Spinner,
  Table,
  toast,
  type TableColumn,
} from '@/ui';
import { DeleteSourceDialog } from '../components/DeleteSourceDialog';
import { LeadSourceEditor } from '../components/LeadSourceEditor';
import { LeadToggles } from '../components/LeadToggles';
import { copyText, publicFormUrl } from '../formUrl';
import { useLeadOwners, useLeadSources, useUpdateLeadSource } from '../queries';
import type { LeadSource } from '../schemas';
import { stageLabel } from '../stageLabel';
import '../leadSources.css';

type Editing = { source?: LeadSource } | null;

/**
 * `/settings/lead-sources` (F.8.1, manba 4.9): umumiy tumblerlar, kanallar va formalar ro'yxati
 * (nomi, turi, arizalar soni, oxirgi ariza, qayerga/kimga tushadi), 🔗 nusxalash, ochish ↗,
 * ▶/❚❚, ✎ tahrirlash (forma konstruktori), o'chirish. Ruxsat — marshrutda (`settings.manage`).
 */
export default function LeadSourcesPage() {
  const { t, i18n } = useTranslation('leadSources');
  const segment = useSegment();
  const sources = useLeadSources();
  const stages = usePipelineStagesQuery(segment);
  const settings = usePublicSettingsQuery();
  const canReadSettings = usePermission('settings.read');
  const canManage = usePermission('settings.manage');
  const canReadUsers = usePermission('users.read');
  const canReadBasic = usePermission('users.readBasic');
  const owners = useLeadOwners(canReadUsers || canReadBasic);
  const toggle = useUpdateLeadSource();
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<LeadSource | null>(null);

  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const lang = i18n.language;

  const targetText = (s: LeadSource): string => {
    let stage: string;
    if (s.targetStage === 'DEFAULT' || s.targetStage === 'UNSORTED') {
      stage = t(`target.${s.targetStage}`);
    } else {
      const found = stages.data?.find((x) => x.id === s.targetStage);
      stage = found ? stageLabel(found, lang) : t('target.deletedStage');
    }
    const owner = s.defaultOwnerId
      ? (owners.data?.find((o) => o.id === s.defaultOwnerId)?.name ?? t('target.unknownOwner'))
      : t('target.autoOwner');
    return t('target.summary', { stage, owner });
  };

  const copy = async (s: LeadSource) => {
    const url = publicFormUrl(s.slug);
    if (await copyText(url)) toast.success(t('actions.copied'));
    else toast.error(t('actions.copyFailed', { url }));
  };

  const setActive = (s: LeadSource, isActive: boolean) =>
    toggle.mutate(
      { id: s.id, patch: { isActive } },
      {
        onSuccess: (row) =>
          toast.success(t(isActive ? 'actions.resumed' : 'actions.paused', { name: row.name })),
        onError: (err) => toast.error(errorMessage(err)),
      },
    );

  const columns: TableColumn<LeadSource>[] = [
    {
      key: 'name',
      header: t('table.name'),
      cell: (s) => (
        <div className="ls-name">
          <span>{s.name}</span>
          <span className="ls-hint">
            {s.kind ? `${t(`type.${s.type}`)} · ${t(`kind.${s.kind}`)}` : t(`type.${s.type}`)}
          </span>
        </div>
      ),
    },
    { key: 'submissions', header: t('table.submissions'), cell: (s) => s.submissionsCount },
    {
      key: 'last',
      header: t('table.lastSubmission'),
      cell: (s) =>
        s.lastSubmissionAt
          ? formatDate(s.lastSubmissionAt, { locale: lang, timeZone, style: 'datetime' })
          : t('table.never'),
    },
    { key: 'target', header: t('table.target'), cell: targetText },
    {
      key: 'status',
      header: t('table.status'),
      cell: (s) => (
        <Badge tone={s.isActive ? 'success' : 'neutral'}>
          {t(s.isActive ? 'status.active' : 'status.paused')}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t('table.actions'),
      cell: (s) => {
        const busy = toggle.isPending && toggle.variables.id === s.id;
        const hasLink = s.type === 'FORM';
        return (
          <div className="ls-actions">
            {hasLink && (
              <>
                <Button
                  variant="ghost"
                  aria-label={t('actions.copyLabel', { name: s.name })}
                  onClick={() => void copy(s)}
                >
                  {t('actions.copy')}
                </Button>
                <a
                  className="ls-link"
                  href={publicFormUrl(s.slug)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('actions.openLabel', { name: s.name })}
                >
                  {t('actions.open')}
                </a>
              </>
            )}
            {canManage && (
              <>
                <Button
                  variant="ghost"
                  loading={busy}
                  aria-label={t(s.isActive ? 'actions.pauseLabel' : 'actions.resumeLabel', {
                    name: s.name,
                  })}
                  onClick={() => setActive(s, !s.isActive)}
                >
                  {t(s.isActive ? 'actions.pause' : 'actions.resume')}
                </Button>
                <Button
                  variant="ghost"
                  aria-label={t('actions.editLabel', { name: s.name })}
                  onClick={() => setEditing({ source: s })}
                >
                  {t('actions.edit')}
                </Button>
                <Button
                  variant="ghost"
                  aria-label={t('actions.deleteLabel', { name: s.name })}
                  onClick={() => setDeleting(s)}
                >
                  {t('actions.delete')}
                </Button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  let body;
  if (sources.isPending) {
    body = <Spinner label={t('common:loading')} />;
  } else if (sources.isError) {
    body = (
      <ErrorState
        message={errorMessage(sources.error)}
        requestId={sources.error.requestId}
        onRetry={() => void sources.refetch()}
      />
    );
  } else {
    const channels = sources.data.filter((s) => s.type === 'CHANNEL');
    const forms = sources.data.filter((s) => s.type !== 'CHANNEL');
    body = (
      <>
        {channels.length > 0 && (
          <section className="ls-section" aria-labelledby="ls-channels-title">
            <h2 id="ls-channels-title">{t('channels.title')}</h2>
            <div className="ls-table">
              <Table columns={columns} rows={channels} rowKey={(s) => s.id} />
            </div>
          </section>
        )}
        <section className="ls-section" aria-labelledby="ls-forms-title">
          <div className="ls-section__head">
            <h2 id="ls-forms-title">{t('forms.title')}</h2>
            {canManage && (
              <Button variant="primary" onClick={() => setEditing({})}>
                {t('forms.add')}
              </Button>
            )}
          </div>
          {forms.length === 0 ? (
            <EmptyState title={t('forms.empty')} description={t('forms.emptyHint')} />
          ) : (
            <div className="ls-table">
              <Table
                columns={columns}
                rows={forms}
                rowKey={(s) => s.id}
                caption={t('forms.title')}
              />
            </div>
          )}
        </section>
      </>
    );
  }

  return (
    <div className="ls-page">
      <header className="ls-page__head">
        <p className="ls-hint">{t('intro')}</p>
      </header>
      {canReadSettings && <LeadToggles canEdit={canManage} />}
      {body}
      {editing && (
        <LeadSourceEditor
          source={editing.source}
          segment={segment}
          onClose={() => setEditing(null)}
        />
      )}
      <DeleteSourceDialog source={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}
