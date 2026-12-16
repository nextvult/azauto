import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useLocale } from '@/app/preferences';
import { Button, SkeletonList } from '@/ui';
import type { DashboardDemo } from '../demo';
import { hhmm, zonedParts } from '../format';
import { channelIcon } from '../channel';
import { DashIcon } from '../icons';
import type { DashComplaintClient, DashDealCard } from '../types';

type Clock = { timeZone: string; now: number };

const MIN = 60_000;
/** Kutish belgisi rangi (maket: 52 daq — qizil, 35 daq — sariq, qolgani neytral). */
const DANGER_MIN = 45;
const WARNING_MIN = 30;

function waitText(since: string, now: number, t: TFunction): { text: string; minutes: number } {
  const minutes = Math.max(0, Math.floor((now - new Date(since).getTime()) / MIN));
  if (minutes < 1) return { text: t('attention.now'), minutes };
  if (minutes < 60) return { text: t('attention.minutes', { count: minutes }), minutes };
  if (minutes < 1440)
    return { text: t('attention.hours', { count: Math.floor(minutes / 60) }), minutes };
  return { text: t('attention.days', { count: Math.floor(minutes / 1440) }), minutes };
}

function GroupHead({
  title,
  count,
  accent,
  children,
}: {
  title: string;
  count: number | undefined;
  accent?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="db-group">
      <span className="db-group__name">
        {title}
        {count !== undefined && (
          <span className="db-tab-count" data-accent={accent || undefined}>
            {count}
          </span>
        )}
      </span>
      {children}
    </div>
  );
}

export type AttentionProps = {
  unsorted: DashDealCard[] | undefined;
  unsortedCount: number | undefined;
  complaints: DashComplaintClient[] | undefined;
  complaintsCount: number | undefined;
  system: DashboardDemo['system'];
  clock: Clock;
  onSystemDetails: () => void;
};

/** «Hozir e'tibor kerak» (maket `.is-etibor`): olinmagan murojaatlar, ochiq shikoyatlar, tizim holati. */
export function Attention({
  unsorted,
  unsortedCount,
  complaints,
  complaintsCount,
  system,
  clock,
  onSystemDetails,
}: AttentionProps) {
  const { t } = useTranslation('dashboard');
  const months = t('monthsShort', { returnObjects: true }) as string[];
  const { locale } = useLocale();
  const warnings = system.groups.flatMap((g) => g.items).filter((i) => i.status === 'warning');
  const okCount = system.groups.flatMap((g) => g.items).length - warnings.length;

  return (
    <section className="db-card db-attention db-span-4" aria-labelledby="db-attention-title">
      <div className="db-card__head">
        <span className="db-card__icon">
          <DashIcon name="warning" />
        </span>
        <div className="db-card__title">
          <h3 id="db-attention-title">{t('attention.title')}</h3>
          <div className="db-card__hint">{t('attention.hint')}</div>
        </div>
      </div>

      <GroupHead title={t('attention.unsorted')} count={unsortedCount} accent>
        <Link className="db-link" to="/deals/unsorted">
          {t('attention.openInDeals')}
          <DashIcon name="chevronRight" />
        </Link>
      </GroupHead>
      <div className="db-list">
        {!unsorted && <SkeletonList rows={3} rowHeight={39} label={t('attention.unsorted')} />}
        {unsorted?.length === 0 && (
          <p className="db-row db-row--empty">{t('attention.unsortedEmpty')}</p>
        )}
        {unsorted?.map((d) => {
          const since = d.lastInboundAt ?? d.lastActivityAt;
          const w = waitText(since, clock.now, t);
          const tone =
            w.minutes >= DANGER_MIN ? 'danger' : w.minutes >= WARNING_MIN ? 'warning' : '';
          return (
            <Link key={d.dealId} className="db-row db-row--compact" to="/deals/unsorted">
              <span className="db-channel">
                <DashIcon name={channelIcon(d.channel)} />
              </span>
              <span className="db-row__main">
                <span className="db-row__name" title={d.lastInboundText ?? undefined}>
                  {d.clientName}
                  {d.lastInboundText && <span className="db-faint">{d.lastInboundText}</span>}
                </span>
              </span>
              <span
                className={tone ? `db-badge db-badge--${tone}` : 'db-badge'}
                title={t('attention.wroteAt', {
                  time: hhmm(zonedParts(new Date(since), clock.timeZone)),
                })}
              >
                {w.text}
              </span>
            </Link>
          );
        })}
      </div>

      <GroupHead title={t('attention.complaints')} count={complaintsCount} accent>
        <Link className="db-link" to="/clients?tab=COMPLAINTS_OPEN">
          {t('attention.inClients')}
          <DashIcon name="chevronRight" />
        </Link>
      </GroupHead>
      <div className="db-list">
        {!complaints && <SkeletonList rows={2} rowHeight={39} label={t('attention.complaints')} />}
        {complaints?.length === 0 && (
          <p className="db-row db-row--empty">{t('attention.complaintsEmpty')}</p>
        )}
        {complaints?.map((c) => {
          const p = c.lastMessageAt ? zonedParts(new Date(c.lastMessageAt), clock.timeZone) : null;
          const date = p ? `${String(p.day).padStart(2, '0')}-${months[p.month - 1] ?? ''}` : '';
          return (
            <Link key={c.id} className="db-row db-row--compact" to={`/clients/${c.id}`}>
              <span className="db-dot" data-tone="danger" aria-hidden="true" />
              <span className="db-row__main">
                <span className="db-row__name" title={c.text ?? undefined}>
                  {c.name}
                  {c.text && <span className="db-faint">{c.text}</span>}
                </span>
              </span>
              {date && (
                <span
                  className="db-faint db-row__date"
                  title={t('attention.lastMessage', { date })}
                >
                  {date}
                </span>
              )}
            </Link>
          );
        })}
      </div>

      <div id="system-status" className="db-system" tabIndex={-1}>
        <GroupHead title={t('attention.system')} count={warnings.length}>
          <span
            className="db-faint"
            title={t('attention.systemChecked', { time: system.checkedAt })}
          >
            {t('attention.systemOk', { count: okCount })}
          </span>
          <Button size="sm" variant="ghost" className="db-group__btn" onClick={onSystemDetails}>
            {t('attention.details')}
          </Button>
        </GroupHead>
        <div className="db-list">
          {warnings.map((w) => (
            <div key={w.id} className="db-row db-row--compact">
              <span className="db-dot" data-tone="warning" aria-hidden="true" />
              <span className="db-row__main">
                <span className="db-row__name" title={w.detail[locale]}>
                  {w.name[locale]}
                  <span className="db-faint">{w.detail[locale]}</span>
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
