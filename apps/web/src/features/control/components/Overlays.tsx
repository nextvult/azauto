import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useLocale } from '@/app/preferences';
import { Badge, Button, toast } from '@/ui';
import type { ControlReport } from '../demo';
import { initials, pick } from '../helpers';
import { CtIcon } from '../icons';
import { Section } from './Section';

/** «Tizim holati» (namuna): guruhlar, har tekshiruv holati — `/control/system` sahifasida. */
export function SystemStatusSection({ system }: { system: ControlReport['system'] }) {
  const { t } = useTranslation('control');
  const { locale } = useLocale();
  const all = system.groups.flatMap((g) => g.checks);
  const warn = all.filter((c) => c.status === 'warning').length;
  return (
    <Section
      icon="shield"
      title={t('system.title')}
      count={
        warn > 0 ? (
          <Badge tone="warning" label={t('actions.systemCount', { count: warn })}>
            {warn}
          </Badge>
        ) : undefined
      }
      footer={
        <span className="cn-faint">
          {t('system.description', {
            last: system.lastCheck,
            next: system.nextCheck,
          })}
        </span>
      }
      actions={
        <Button variant="primary" onClick={() => toast.success(t('system.rechecked'))}>
          <CtIcon name="refresh" />
          {t('system.recheck')}
        </Button>
      }
    >
      <div className="cn-system cn-system--page">
        {system.groups.map((g) => (
          <section key={g.id} aria-label={pick(g.name, locale)}>
            <div className="cn-system__group" data-attention={g.attention || undefined}>
              <b>{pick(g.name, locale)}</b>
              <span className="cn-system__count">{g.checks.length}</span>
              <span className="cn-system__hint">{pick(g.hint, locale)}</span>
            </div>
            <ul>
              {g.checks.map((c) => (
                <li key={c.id} className="cn-system__row" data-status={c.status}>
                  <span className="cn-system__icon" aria-hidden="true">
                    <CtIcon name={c.status === 'warning' ? 'warning' : 'check'} />
                  </span>
                  <div className="cn-system__text">
                    <b>{pick(c.name, locale)}</b>
                    <span>{pick(c.detail, locale)}</span>
                  </div>
                  {c.status === 'warning' ? (
                    <Badge tone="warning">{t('system.warning')}</Badge>
                  ) : (
                    <Badge>{t('system.ok')}</Badge>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Section>
  );
}

/** «Qo'ng'iroq namunasi»: kiruvchi qo'ng'iroq suzuvchi oynasi (jiringlash → gaplashish). */
export function IncomingCallDemo({
  call,
  onClose,
}: {
  call: ControlReport['incomingCall'];
  onClose: () => void;
}) {
  const { t } = useTranslation('control');
  const { locale } = useLocale();
  const navigate = useNavigate();
  const [talkingSec, setTalkingSec] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const firstButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstButton.current?.focus();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  const answer = () => {
    setTalkingSec(5);
    timer.current = setInterval(() => setTalkingSec((s) => (s ?? 0) + 1), 1000);
    toast.success(t('call.answered'));
  };
  const mmss = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div
      className="cn-call"
      role="dialog"
      aria-modal="false"
      aria-labelledby="cn-call-title"
      data-talking={talkingSec !== null || undefined}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="cn-call__head" id="cn-call-title">
        <CtIcon name="phoneIncoming" className="cn-call__ring" />
        {t('call.title')}
        <Button
          variant="ghost"
          size="sm"
          className="cn-call__close"
          aria-label={t('call.close')}
          onClick={onClose}
        >
          <CtIcon name="x" />
        </Button>
      </div>
      <div className="cn-call__body">
        <span className="cn-call__avatar" aria-hidden="true">
          {initials(call.name)}
        </span>
        <div>
          <b>{call.name}</b>
          <span>{call.phone}</span>
          <span>{call.car}</span>
          <span>{pick(call.last, locale)}</span>
        </div>
      </div>
      {talkingSec === null ? (
        <div className="cn-call__foot">
          <Button
            ref={firstButton}
            variant="primary"
            size="sm"
            className="cn-call__open"
            onClick={() => {
              onClose();
              void navigate('/clients');
            }}
          >
            {t('call.open')}
          </Button>
          <Button
            size="sm"
            className="cn-call__answer"
            aria-label={t('call.answer')}
            title={t('call.answer')}
            onClick={answer}
          >
            <CtIcon name="phone" />
          </Button>
          <Button
            size="sm"
            className="cn-call__decline"
            aria-label={t('call.decline')}
            title={t('call.decline')}
            onClick={onClose}
          >
            <CtIcon name="x" />
          </Button>
        </div>
      ) : (
        <div className="cn-call__foot cn-call__foot--talking">
          <span className="cn-call__timer" role="timer">
            <span className="cn-call__live" aria-hidden="true" />
            {t('call.talking')} <b>{mmss(talkingSec)}</b>
          </span>
          <Button size="sm" className="cn-call__decline" onClick={onClose}>
            <CtIcon name="phone" />
            {t('call.end')}
          </Button>
        </div>
      )}
    </div>
  );
}
