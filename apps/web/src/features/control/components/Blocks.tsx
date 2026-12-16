import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '@/app/preferences';
import { Badge } from '@/ui';
import type { CoachCall, ControlAlert, ControlReport } from '../demo';
import { num, pick, secondsLabel } from '../helpers';
import { CtIcon } from '../icons';
import { Section } from './Section';
import { Segment } from './Segment';

/** «Ogohlantirishlar» (namuna): 15+ daqiqa javobsiz suhbatlar. */
export function AlertsSection({ alerts }: { alerts: readonly ControlAlert[] }) {
  const { t } = useTranslation('control');
  const { locale } = useLocale();
  return (
    <Section
      icon="warning"
      title={t('alerts.title')}
      count={alerts.length > 0 ? <Badge tone="danger">{alerts.length}</Badge> : undefined}
      description={t('alerts.description')}
    >
      {alerts.length === 0 ? (
        <p className="ct-empty">{t('alerts.empty')}</p>
      ) : (
        <ul className="ct-alerts">
          {alerts.map((a) => (
            <li key={a.id}>
              <span className="ct-alerts__icon" aria-hidden="true">
                <CtIcon name="clock" />
              </span>
              <div>
                <b>{a.minutes > 30 ? t('alerts.over30') : t('alerts.over15')}</b>
                <p>
                  {a.client} ({a.channel}): {pick(a.text, locale)} · {a.staff}
                </p>
                <small>{t('alerts.since', { time: a.since, min: a.minutes })}</small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

type CoachPeriod = 'today' | 'yesterday' | 'month';
const COACH_PERIODS: readonly CoachPeriod[] = ['today', 'yesterday', 'month'];
const WEAK_SCORE = 60;

function CoachRow({ call }: { call: CoachCall }) {
  const { t } = useTranslation('control');
  const { locale } = useLocale();
  const outcomeTone =
    call.outcome === 'won' ? 'success' : call.outcome === 'refused' ? 'danger' : 'neutral';
  return (
    <li className="ct-coach">
      <span
        className="ct-coach__score"
        data-level={call.score < WEAK_SCORE ? 'weak' : undefined}
        aria-label={t('coach.score', { score: call.score })}
      >
        {call.score}
      </span>
      <div>
        <h4>
          {call.staff} · {call.client}
        </h4>
        <div className="ct-coach__meta">
          <span>{call.time}</span>
          <span aria-hidden="true">·</span>
          <span>{secondsLabel(t, call.durationSec)}</span>
          <Badge tone={outcomeTone}>{t(`coach.${call.outcome}`)}</Badge>
          <Badge variant="outline">{t('coach.mood', { value: pick(call.mood, locale) })}</Badge>
          <Badge variant="outline">{t('coach.accuracy', { value: call.accuracy })}</Badge>
        </div>
        <div className="ct-coach__meta">
          <span>
            {t('coach.balance', { staff: call.staffShare, client: 100 - call.staffShare })}
          </span>
        </div>
        <div className="ct-coach__balance" aria-hidden="true">
          <i style={{ width: `${call.staffShare}%` }} />
        </div>
      </div>
      <ul className="ct-coach__feedback">
        {call.feedback.map((f, i) => (
          <li key={i} data-kind={f.kind}>
            <CtIcon name={f.kind === 'good' ? 'check' : f.kind === 'issue' ? 'warning' : 'bolt'} />
            {pick(f.text, locale)}
          </li>
        ))}
      </ul>
    </li>
  );
}

/** «Suhbat murabbiyi» (namuna; AI baholash backendda yo'q). */
export function CoachSection({ coach }: { coach: ControlReport['coach'] }) {
  const { t } = useTranslation('control');
  const { locale } = useLocale();
  const [period, setPeriod] = useState<CoachPeriod>('today');
  const { summary, calls } = coach;
  return (
    <Section
      icon="robot"
      title={t('coach.title')}
      description={t('coach.description')}
      actions={
        <Segment
          small
          label={t('coach.period')}
          items={COACH_PERIODS.map((p) => ({ value: p, label: t(`coach.${p}`) }))}
          value={period}
          onChange={setPeriod}
        />
      }
      footer={
        <div className="ct-legend">
          <span>
            <i className="ct-legend__dot ct-legend__dot--strong" />
            {t('coach.legendGood')}
          </span>
          <span>
            <i className="ct-legend__dot ct-legend__dot--danger" />
            {t('coach.legendWeak')}
          </span>
          <span>
            <i className="ct-legend__dot ct-legend__dot--accent" />
            {t('coach.legendShare')}
          </span>
        </div>
      }
    >
      <dl className="ct-mini">
        <div>
          <dt>{t('coach.rated')}</dt>
          <dd>{num(summary.rated, locale)}</dd>
        </div>
        <div>
          <dt>{t('coach.average')}</dt>
          <dd>{num(summary.average, locale)}</dd>
        </div>
        <div>
          <dt>{t('coach.good')}</dt>
          <dd>{num(summary.good, locale)}</dd>
        </div>
        <div>
          <dt>{t('coach.weak')}</dt>
          <dd className="ct-mini__weak">{num(summary.weak, locale)}</dd>
        </div>
      </dl>
      {calls.length === 0 ? (
        <p className="ct-empty">{t('coach.empty')}</p>
      ) : (
        <ul className="ct-coach-list">
          {calls.map((c) => (
            <CoachRow key={c.id} call={c} />
          ))}
        </ul>
      )}
    </Section>
  );
}
