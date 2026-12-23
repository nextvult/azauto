import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { TASK_TYPES, type TaskType } from '@azauto/shared';
import { errorMessage } from '@/api/errors';
import { useLocale } from '@/app/preferences';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { Button, Dialog, Field, Input, Select, Textarea, toast } from '@/ui';
import type { DashboardDemo, DemoCheck } from '../demo';
import { groupDigits } from '../format';
import { DashIcon } from '../icons';
import { useClientSearch, useCreateTask } from '../queries';
import type { DashClientOption } from '../types';

const CHECK_TONE: Record<DemoCheck['status'], string> = {
  confirmed: 'db-badge db-badge--success',
  pending: 'db-badge',
  mismatch: 'db-badge db-badge--danger',
};

/** «Chekni topish» (maket `modal-chek-topish`): summa bo'yicha namuna cheklar. */
export function CheckFinderDialog({
  open,
  onClose,
  checks,
}: {
  open: boolean;
  onClose: () => void;
  checks: DemoCheck[];
}) {
  const { t } = useTranslation('dashboard');
  const navigate = useNavigate();
  const [raw, setRaw] = useState('300 000');
  const amount = Number(raw.replace(/\D/g, '')) || 0;
  const found = amount ? checks.filter((c) => c.amount === amount) : [];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('check.title')}
      description={t('check.description')}
      footer={
        <>
          <Button onClick={onClose}>{t('check.close')}</Button>
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              void navigate('/payments');
            }}
          >
            {t('check.toPayments')}
          </Button>
        </>
      }
    >
      <div className="db-form">
        <Field label={t('check.amount')}>
          <Input inputMode="numeric" value={raw} onChange={(e) => setRaw(e.target.value)} />
        </Field>
        <div>
          <div className="db-form__label">{t('check.found')}</div>
          <div className="db-list" aria-live="polite">
            {found.length === 0 ? (
              <div className="db-empty db-empty--sm">
                <h3>{t(amount ? 'check.notFound' : 'check.enterAmount')}</h3>
              </div>
            ) : (
              found.map((c) => (
                <div key={c.id} className="db-row db-row--flush">
                  <span className="db-avatar">{c.initials}</span>
                  <div className="db-row__main">
                    <div className="db-row__name">{c.client}</div>
                    <div className="db-row__note db-num">
                      {c.time} · {c.service} · {c.card} · {groupDigits(c.amount)}
                    </div>
                  </div>
                  <span className={CHECK_TONE[c.status]}>{t(`check.status.${c.status}`)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/** «Tizim holati» (maket `modal-tizim-holati`) — namuna ma'lumot. */
export function SystemStatusDialog({
  open,
  onClose,
  system,
}: {
  open: boolean;
  onClose: () => void;
  system: DashboardDemo['system'];
}) {
  const { t } = useTranslation('dashboard');
  const { locale } = useLocale();
  const all = system.groups.flatMap((g) => g.items);
  const warn = all.filter((i) => i.status === 'warning').length;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('system.title')}
      description={t('system.description', {
        ok: all.length - warn,
        warn,
        checked: system.checkedAt,
        next: system.nextAt,
      })}
      footer={
        <>
          <Button variant="ghost" className="db-foot-left" onClick={onClose}>
            {t('system.close')}
          </Button>
          {/* Namuna holat: qayta tekshiruv server ulanganda — soxta «tekshirildi» xabari yo'q. */}
          <span title={t('system.recheckSoon')}>
            <Button variant="primary" disabled aria-describedby="db-recheck-soon">
              <DashIcon name="refresh" className="ui-icon" />
              {t('system.recheck')}
            </Button>
            <span id="db-recheck-soon" className="ui-visually-hidden">
              {t('system.recheckSoon')}
            </span>
          </span>
        </>
      }
    >
      <div className="db-sys">
        {system.groups.map((g) => {
          const isWarn = g.items.some((i) => i.status === 'warning');
          return (
            <div key={g.id} className="db-sys__group">
              <div className="db-sys__head" data-warn={isWarn || undefined}>
                <b>{g.title[locale]}</b>
                <span className="db-sys__count">{g.items.length}</span>
                <span className="db-sys__note">{g.note[locale]}</span>
              </div>
              {g.items.map((i) => (
                <div
                  key={i.id}
                  className="db-sys__row"
                  data-warn={i.status === 'warning' || undefined}
                >
                  <span className="db-sys__icon">
                    <DashIcon name={i.status === 'warning' ? 'warning' : 'check'} />
                  </span>
                  <div className="db-sys__main">
                    <b>{i.name[locale]}</b>
                    <span>{i.detail[locale]}</span>
                  </div>
                  <span
                    className={i.status === 'warning' ? 'db-badge db-badge--warning' : 'db-badge'}
                  >
                    {t(i.status === 'warning' ? 'system.warning' : 'system.ok')}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}
function tomorrowDefaults(): { date: string; time: string } {
  const d = new Date(Date.now() + 86_400_000);
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: '10:00' };
}

/** «Yangi vazifa» (maket `modal-yangi-vazifa`): haqiqiy `POST /tasks`. */
export function NewTaskDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation('dashboard');
  const listId = useId();
  const create = useCreateTask();
  const [q, setQ] = useState('');
  const [client, setClient] = useState<DashClientOption | null>(null);
  const [type, setType] = useState<TaskType>('FOLLOW_UP');
  const [text, setText] = useState('');
  const [def] = useState(tomorrowDefaults);
  const [date, setDate] = useState(def.date);
  const [time, setTime] = useState(def.time);
  const [tried, setTried] = useState(false);
  const term = useDebouncedValue(q.trim(), 250);
  const search = useClientSearch(client ? '' : term);

  const reset = () => {
    setQ('');
    setClient(null);
    setType('FOLLOW_UP');
    setText('');
    setDate(def.date);
    setTime(def.time);
    setTried(false);
  };
  const close = () => {
    reset();
    onClose();
  };

  const submit = () => {
    setTried(true);
    if (!client || !date || !time) return;
    create.mutate(
      {
        clientId: client.id,
        type,
        ...(text.trim() ? { text: text.trim() } : {}),
        dueAt: new Date(`${date}T${time}`).toISOString(),
      },
      {
        onSuccess: () => {
          toast.success(t('newTask.saved'));
          close();
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  const results = search.data?.items ?? [];
  // Biror maydon to'ldirilgan bo'lsa Esc/fon/«×»/«Bekor qilish» avval tasdiq so'raydi.
  const dirty =
    !!client ||
    q.trim() !== '' ||
    text.trim() !== '' ||
    type !== 'FOLLOW_UP' ||
    date !== def.date ||
    time !== def.time;
  const closeRef = useRef<(() => void) | null>(null);

  return (
    <Dialog
      open={open}
      onClose={close}
      dirty={dirty}
      closeRef={closeRef}
      width={520}
      title={t('newTask.title')}
      description={t('newTask.description')}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('newTask.cancel')}
          </Button>
          <Button variant="primary" loading={create.isPending} onClick={submit}>
            <DashIcon name="check" className="ui-icon" />
            {t('newTask.save')}
          </Button>
        </>
      }
    >
      <form
        className="db-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="db-form__section">
          <DashIcon name="tasks" />
          {t('newTask.what')}
        </div>
        <Field
          label={t('newTask.client')}
          required
          error={tried && !client ? t('newTask.required') : undefined}
        >
          <Input
            value={client ? client.name : q}
            placeholder={t('newTask.clientPlaceholder')}
            autoComplete="off"
            aria-controls={listId}
            onChange={(e) => {
              setClient(null);
              setQ(e.target.value);
            }}
          />
        </Field>
        {!client && term.length >= 2 && (
          <ul className="db-picker" id={listId} aria-label={t('newTask.client')}>
            {search.isSuccess && results.length === 0 && (
              <li className="db-picker__none">{t('newTask.clientNone')}</li>
            )}
            {results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => {
                    setClient(c);
                    setQ('');
                  }}
                >
                  <span>{c.name}</span>
                  <span className="db-faint">{c.primaryPhone ?? `#${c.number}`}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Field label={t('newTask.type')} required>
          <Select
            value={type}
            onChange={(e) => setType(e.target.value as TaskType)}
            options={TASK_TYPES.map((v) => ({ value: v, label: t(`tasks.types.${v}`) }))}
          />
        </Field>
        <Field label={t('newTask.text')}>
          <Textarea
            rows={3}
            value={text}
            placeholder={t('newTask.textPlaceholder')}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <div className="db-form__section">
          <DashIcon name="clock" />
          {t('newTask.when')}
        </div>
        <div className="db-form__two">
          <Field
            label={t('newTask.date')}
            required
            error={tried && !date ? t('newTask.required') : undefined}
          >
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field
            label={t('newTask.time')}
            required
            error={tried && !time ? t('newTask.required') : undefined}
          >
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        <p className="db-form__note">{t('newTask.note')}</p>
      </form>
    </Dialog>
  );
}
