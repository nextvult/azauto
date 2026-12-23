import { DISTRIBUTION_MODES } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import {
  Badge,
  Checkbox,
  EmptyState,
  ErrorState,
  Reveal,
  SkeletonGroup,
  SkeletonSection,
  toast,
} from '@/ui';
import { SegmentTabs } from '../components/SegmentTabs';
import { PipelineIcon } from '../icons';
import { useDistribution, useSaveDistribution, type DistributionChange } from '../queries';
import { SettingsSlot } from '../settingsSlots';
import type { DistributionMember } from '../types';
import { useSettingsSegment } from '../useSettingsSegment';
import '../pipeline.css';

const MODE_ICONS = { ROUND_ROBIN: 'refresh', FIRST_REPLY: 'bolt' } as const;

/** Ism bosh harflari (avatar, faqat bezak): «Aziz Nurmatov» → «AN». */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return (parts[0] ?? '').slice(0, 2).toLocaleUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toLocaleUpperCase();
}

/**
 * F.8.1 `/settings/distribution` — Murojaatlarni taqsimlash (`settings.manage`), manba 4.2.
 * Maket `taqsimlash` bo'limi: rejim radio-kartalari va xodim kartochkalari (tumbler bilan).
 * Har o'zgarish darhol saqlanadi («Darhol saqlanadi» belgisi, muvaffaqiyatda toast).
 */
export default function DistributionPage() {
  const { t } = useTranslation(['pipeline', 'shell']);
  const { segment, canSwitch, setSegment } = useSettingsSegment();
  const query = useDistribution(segment);
  const save = useSaveDistribution(segment);
  const canManageUsers = usePermission('users.manage');

  const change = (c: DistributionChange) => {
    save.mutate(c, {
      onSuccess: () => toast.success(t('distribution.saved')),
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  const data = query.data;
  const lastAssigned = data?.members.find((m) => m.userId === data.lastAssignedUserId);
  const memberName = (m: DistributionMember) => m.name ?? t('members.unknown');

  return (
    <section className="pipeline-page settings-stack" aria-label={t('distribution.title')}>
      {canSwitch && (
        <SettingsSlot name="headerActions">
          <SegmentTabs value={segment} onChange={setSegment} />
        </SettingsSlot>
      )}
      <SettingsSlot name="headBadge">
        <Badge tone="info">{t('segmentBadge', { name: t(`shell:segment.${segment}`) })}</Badge>
      </SettingsSlot>
      <SettingsSlot name="headActions">
        <span className="distribution-instant" title={t('distribution.instantHint')}>
          <Badge>
            <PipelineIcon name="check" />
            {t('distribution.instant')}
          </Badge>
        </span>
      </SettingsSlot>

      {query.isPending ? (
        <SkeletonGroup label={t('loading')} gap={16}>
          <SkeletonSection className="settings-card" body={145} />
          {/* A'zolar kartochkalari to'ri (2 ustun, 110 px) */}
          <SkeletonSection className="settings-card" body={370} />
        </SkeletonGroup>
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (
        data && (
          <Reveal className="settings-stack">
            <section className="settings-card" aria-labelledby="distribution-mode-title">
              <header className="settings-card__head">
                <div className="settings-card__heading">
                  <h2 id="distribution-mode-title" className="settings-card__title">
                    <PipelineIcon name="sort" />
                    {t('distribution.modeTitle')}
                  </h2>
                  <p className="settings-card__hint">{t('distribution.modeHintShort')}</p>
                </div>
              </header>
              <div className="distribution-mode">
                <div
                  className="distribution-modes"
                  role="radiogroup"
                  aria-labelledby="distribution-mode-title"
                >
                  {DISTRIBUTION_MODES.map((m) => (
                    <label key={m} className="distribution-mode__card">
                      <input
                        type="radio"
                        name="distribution-mode"
                        value={m}
                        checked={data.mode === m}
                        aria-describedby={`distribution-mode-${m}`}
                        onChange={() => change({ mode: m })}
                      />
                      <span className="distribution-mode__text">
                        <span className="distribution-mode__name">
                          <PipelineIcon name={MODE_ICONS[m]} />
                          {t(`distribution.modes.${m}`)}
                        </span>
                        <span id={`distribution-mode-${m}`} className="distribution-mode__hint">
                          {t(`distribution.modeHint.${m}`)}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                {data.mode === 'ROUND_ROBIN' && lastAssigned && (
                  <p className="settings-hint">
                    {t('distribution.lastAssigned', { name: memberName(lastAssigned) })}
                  </p>
                )}
              </div>
            </section>

            <section className="settings-card" aria-labelledby="distribution-members-title">
              <header className="settings-card__head">
                <div className="settings-card__heading">
                  <h2 id="distribution-members-title" className="settings-card__title">
                    <PipelineIcon name="staff" />
                    {t('members.title')}
                  </h2>
                  <p className="settings-card__hint">
                    {data.mode === 'FIRST_REPLY' ? t('members.firstReplyNote') : t('members.hint')}
                  </p>
                </div>
                {canManageUsers && (
                  <Link to="/settings/users" className="distribution-link">
                    {t('members.openUsers')}
                    <PipelineIcon name="arrowRight" />
                  </Link>
                )}
              </header>
              {data.members.length === 0 ? (
                <EmptyState title={t('members.empty')} />
              ) : (
                <ul className="distribution-members" aria-label={t('members.title')}>
                  {data.members.map((m) => (
                    <li
                      key={m.userId}
                      className="distribution-member"
                      data-excluded={!m.receivesLeads || undefined}
                    >
                      <div className="distribution-member__head">
                        <span
                          className="distribution-member__avatar"
                          data-online={m.onShiftNow}
                          aria-hidden="true"
                        >
                          {initials(memberName(m))}
                        </span>
                        <span className="distribution-member__who">
                          <span className="distribution-member__name">{memberName(m)}</span>
                          <span className="distribution-member__sub">
                            {t(m.receivesLeads ? 'members.receivesOn' : 'members.receivesOff')}
                          </span>
                        </span>
                        <Checkbox
                          appearance="switch"
                          aria-label={t('members.receivesFor', { name: memberName(m) })}
                          checked={m.receivesLeads}
                          onChange={(e) =>
                            change({ userId: m.userId, receivesLeads: e.target.checked })
                          }
                        />
                      </div>
                      <div className="distribution-member__foot">
                        {!m.receivesLeads ? (
                          <Badge>{t('members.excluded')}</Badge>
                        ) : m.onShiftNow ? (
                          <Badge>
                            <PipelineIcon name="check" />
                            {t('members.onShift')}
                          </Badge>
                        ) : (
                          <Badge>{t('members.offShift')}</Badge>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </Reveal>
        )
      )}
    </section>
  );
}
