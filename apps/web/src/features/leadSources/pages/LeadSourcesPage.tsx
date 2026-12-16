import { settingDefault, type Channel } from '@azauto/shared';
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
  SkeletonGroup,
  SkeletonSection,
  toast,
  usePresenceValue,
} from '@/ui';
import { DeleteSourceDialog } from '../components/DeleteSourceDialog';
import { LeadSourceEditor } from '../components/LeadSourceEditor';
import { LeadToggles } from '../components/LeadToggles';
import { PauseSourceDialog } from '../components/PauseSourceDialog';
import { SegmentSwitch } from '../components/SegmentSwitch';
import { copyText, publicFormUrl } from '../formUrl';
import { LsIcon } from '../icons';
import { useLeadOwners, useLeadSources, useUpdateLeadSource } from '../queries';
import type { LeadSource } from '../schemas';
import { SettingsSlot } from '../settingsSlots';
import { stageLabel } from '../stageLabel';
import '../leadSources.css';

type Editing = { source?: LeadSource } | null;

/** Kanal belgisi (maket .kanal — brend rangsiz, neytral). */
function channelIcon(channel: Channel | null) {
  switch (channel) {
    case 'TELEGRAM':
    case 'TELEGRAM_BUSINESS':
      return 'telegram' as const;
    case 'INSTAGRAM':
      return 'instagram' as const;
    case 'WHATSAPP':
      return 'whatsapp' as const;
    case 'MESSENGER':
      return 'messenger' as const;
    case 'PHONE':
      return 'phone' as const;
    default:
      return 'chat' as const;
  }
}

/**
 * `/settings/lead-sources` (F.8.1, manba 4.9): umumiy tumblerlar, kanallar va formalar ro'yxati
 * (nomi, turi, arizalar soni, oxirgi ariza, qayerga/kimga tushadi), havolani nusxalash, ochish,
 * yoqish/to'xtatish (to'xtatish — tasdiq bilan), tahrirlash (forma konstruktori), o'chirish. Ruxsat — marshrutda (`settings.manage`).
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
  // Muharrir yopilayotganda (chiqish animatsiyasi) oxirgi manba bilan qoladi.
  const { value: editingShown, open: editingOpen } = usePresenceValue(editing);
  const [deleting, setDeleting] = useState<LeadSource | null>(null);
  const [pausing, setPausing] = useState<LeadSource | null>(null);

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

  // Yoqish — darhol; to'xtatish — tasdiq oynasi orqali (tasodifiy bosish manbani o'chirmasin).
  const resume = (s: LeadSource) =>
    toggle.mutate(
      { id: s.id, patch: { isActive: true } },
      {
        onSuccess: (row) => toast.success(t('actions.resumed', { name: row.name })),
        onError: (err) => toast.error(errorMessage(err)),
      },
    );

  const actions = (s: LeadSource) => {
    const busy = toggle.isPending && toggle.variables.id === s.id;
    const hasLink = s.type === 'FORM';
    return (
      <div className="ls-actions settings-icon-actions">
        {hasLink && (
          <>
            <Button
              variant="ghost"
              data-size="sm"
              data-icon-only=""
              title={t('actions.copy')}
              aria-label={t('actions.copyLabel', { name: s.name })}
              onClick={() => void copy(s)}
            >
              <LsIcon name="link" />
            </Button>
            <a
              className="ls-link"
              href={publicFormUrl(s.slug)}
              target="_blank"
              rel="noopener noreferrer"
              title={t('actions.open')}
              aria-label={t('actions.openLabel', { name: s.name })}
            >
              <LsIcon name="external" />
            </a>
          </>
        )}
        {canManage && (
          <>
            <Button
              variant="ghost"
              data-size="sm"
              data-icon-only=""
              loading={busy}
              title={t(s.isActive ? 'actions.pause' : 'actions.resume')}
              aria-label={t(s.isActive ? 'actions.pauseLabel' : 'actions.resumeLabel', {
                name: s.name,
              })}
              onClick={() => (s.isActive ? setPausing(s) : resume(s))}
            >
              {!busy && <LsIcon name={s.isActive ? 'minus' : 'chevronRight'} />}
            </Button>
            <Button
              variant="ghost"
              data-size="sm"
              data-icon-only=""
              title={t('actions.edit')}
              aria-label={t('actions.editLabel', { name: s.name })}
              onClick={() => setEditing({ source: s })}
            >
              <LsIcon name="pencil" />
            </Button>
            <Button
              variant="ghost"
              data-size="sm"
              data-icon-only=""
              className="settings-danger-icon"
              title={t('actions.delete')}
              aria-label={t('actions.deleteLabel', { name: s.name })}
              onClick={() => setDeleting(s)}
            >
              <LsIcon name="trash" />
            </Button>
          </>
        )}
      </div>
    );
  };

  /** Statistika qatori (maket .list-izoh): «N ariza · oxirgisi … · → qayerga». */
  const stats = (s: LeadSource) => {
    const parts = [
      t('list.submissions', { count: s.submissionsCount }),
      s.lastSubmissionAt
        ? t('list.last', {
            date: formatDate(s.lastSubmissionAt, { locale: lang, timeZone, style: 'datetime' }),
          })
        : t('list.noSubmissions'),
      targetText(s),
    ];
    // E-05: tor ekranda qator ellipsis bilan kesiladi — to'liq matn `title` da (sichqoncha ustida).
    return (
      <span className="ls-row__meta" title={`${parts[0]} · ${parts[1]} · → ${parts[2]}`}>
        <span>{parts[0]}</span>
        <span>{parts[1]}</span>
        <span>
          <span aria-hidden="true">→ </span>
          {parts[2]}
        </span>
      </span>
    );
  };

  let body;
  if (sources.isPending) {
    // Ikki ustun (kanallar | formalar) shaklida — ma'lumot kelganda siljimaydi.
    body = (
      <SkeletonGroup label={t('common:loading')} gap={16} className="ls-columns">
        <SkeletonSection className="settings-card" rows={1} rowHeight={58} />
        <SkeletonSection className="settings-card" rows={3} rowHeight={61} />
      </SkeletonGroup>
    );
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
      <div className="ls-columns ui-reveal" data-single={channels.length === 0 || undefined}>
        {channels.length > 0 && (
          <section className="ls-section settings-card" aria-labelledby="ls-channels-title">
            <header className="settings-card__head">
              <div className="settings-card__heading">
                <h2 id="ls-channels-title" className="settings-card__title">
                  <LsIcon name="chat" />
                  {t('channels.title')}
                </h2>
                <p className="settings-card__hint">{t('channels.hint')}</p>
              </div>
            </header>
            <ul className="ls-list" aria-label={t('channels.title')}>
              {channels.map((s) => (
                <li key={s.id} className="ls-row" data-paused={!s.isActive || undefined}>
                  <span className="ls-row__icon">
                    <LsIcon name={channelIcon(s.channel)} />
                  </span>
                  <span className="ls-row__main">
                    <span className="ls-row__name">{s.name}</span>
                    {stats(s)}
                  </span>
                  <Badge tone={s.isActive ? 'success' : 'neutral'}>
                    {t(s.isActive ? 'status.active' : 'status.paused')}
                  </Badge>
                  {actions(s)}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="ls-section settings-card" aria-labelledby="ls-forms-title">
          <header className="settings-card__head">
            <div className="settings-card__heading">
              <h2 id="ls-forms-title" className="settings-card__title">
                <LsIcon name="file" />
                {t('forms.title')}
              </h2>
            </div>
            {canManage && (
              <div className="settings-card__actions">
                <Button variant="soft" data-size="sm" onClick={() => setEditing({})}>
                  <LsIcon name="plus" />
                  {t('forms.add')}
                </Button>
              </div>
            )}
          </header>
          {forms.length === 0 ? (
            <EmptyState title={t('forms.empty')} description={t('forms.emptyHint')} />
          ) : (
            <ul className="ls-list" aria-label={t('forms.title')}>
              {forms.map((s) => (
                <li key={s.id} className="ls-row" data-paused={!s.isActive || undefined}>
                  <span className="ls-row__main">
                    <span className="ls-row__name">
                      <span>{s.name}</span>
                      <Badge>
                        {s.kind
                          ? `${t(`type.${s.type}`)} · ${t(`kind.${s.kind}`)}`
                          : t(`type.${s.type}`)}
                      </Badge>
                      {!s.isActive && <Badge>{t('status.paused')}</Badge>}
                    </span>
                    {stats(s)}
                  </span>
                  {actions(s)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="ls-page settings-stack">
      <SettingsSlot name="headerActions">
        <SegmentSwitch />
      </SettingsSlot>
      <SettingsSlot name="headActions">
        <span title={t('instantHint')}>
          <Badge>
            <LsIcon name="check" />
            {t('instant')}
          </Badge>
        </span>
        {canManage && (
          <Button variant="primary" onClick={() => setEditing({})}>
            <LsIcon name="plus" />
            {t('addSource')}
          </Button>
        )}
      </SettingsSlot>
      {canReadSettings && <LeadToggles canEdit={canManage} />}
      {body}
      {editingShown && (
        <LeadSourceEditor
          key={editingShown.source?.id ?? 'new'}
          open={editingOpen}
          source={editingShown.source}
          segment={segment}
          onClose={() => setEditing(null)}
        />
      )}
      <DeleteSourceDialog source={deleting} onClose={() => setDeleting(null)} />
      <PauseSourceDialog source={pausing} onClose={() => setPausing(null)} />
    </div>
  );
}
