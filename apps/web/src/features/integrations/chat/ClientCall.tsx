import { settingDefault } from '@azauto/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { usePermission } from '@/auth/usePermission';
import { Button, Dialog, Field, Input, Menu, Select, Textarea, toast } from '@/ui';
import { integrationsKeys } from '../keys';
import {
  CALL_OUTCOMES,
  dial,
  fetchClientPhones,
  postCallResult,
  type CallOutcome,
  type DialResult,
} from './api';
import { prettyPhone } from './phone';
import '../integrations.css';

/** Qo'ng'iroq tugmasi ikonkasi (loyiha uslubi: 24×24, chiziq 1.6; emoji emas). */
function PhoneIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
    </svg>
  );
}

type Reason = { code: string; nameUz: string; nameRu: string; requiresComment: boolean };
type ReasonValue = { code: string; comment?: string };

/**
 * Mijoz kartasi sarlavhasidagi qo'ng'iroq (manba 06-1.5; tz/11 9.10.5, 9.10.6): «Qo'ng'iroq» tugmasi raqamni
 * teradi (`POST /telephony/dial`, `via: AUTO`) va natija xabarini ko'rsatadi; «Qo'ng'iroq natijasi»
 * oynasi — gaplashildi yoki boshqa + keyingi aloqa sanasi. Ruxsat `telephony.dial`.
 */
export function ClientCall({ clientId }: { clientId: string }) {
  const { t, i18n } = useTranslation('integrations');
  const allowed = usePermission('telephony.dial');
  const phones = useQuery({
    queryKey: integrationsKeys.clientPhones(clientId),
    queryFn: ({ signal }) => fetchClientPhones(clientId, signal),
    enabled: allowed,
    meta: { silent: true },
    staleTime: 60_000,
  });
  const settings = usePublicSettingsQuery();
  const reasons = (settings.data?.['messages.interventionReasons'] ??
    settingDefault('messages.interventionReasons')) as Reason[];
  const [ask, setAsk] = useState<string | null>(null);
  const [resultOpen, setResultOpen] = useState(false);

  const run = useMutation({
    meta: { silent: true },
    mutationFn: (v: { phone: string; interventionReason?: ReasonValue }) =>
      dial({
        clientId,
        phone: v.phone,
        ...(v.interventionReason ? { interventionReason: v.interventionReason } : {}),
      }),
    onSuccess: (r, v) => {
      setAsk(null);
      onDialed(r, v.phone);
    },
    onError: (e, v) => {
      if (isApiError(e) && e.code === 'INTERVENTION_REASON_REQUIRED') setAsk(v.phone);
      else toast.error(errorMessage(e));
    },
  });

  const onDialed = (r: DialResult, phone: string) => {
    if (r.mode === 'SOFTPHONE') {
      window.location.href = r.uri;
      toast.info(t('dial.softphone', { phone: prettyPhone(phone) }));
    } else toast.info(t(r.mode === 'DEVICE' ? 'dial.device' : 'dial.pbx'));
  };

  if (!allowed) return null;
  const list = [...(phones.data?.phones ?? [])].sort(
    (a, b) => Number(b.isPrimary) - Number(a.isPrimary),
  );
  const call = (phone: string) => run.mutate({ phone });

  return (
    <>
      {list.length > 1 ? (
        <Menu
          label={t('dial.call')}
          trigger={<PhoneIcon />}
          items={list.map((ph) => ({
            key: ph.e164,
            label: prettyPhone(ph.e164),
            onSelect: () => call(ph.e164),
          }))}
        />
      ) : (
        <Button
          size="sm"
          data-icon-only
          aria-label={t('dial.call')}
          title={t('dial.call')}
          disabled={!list[0]}
          loading={run.isPending}
          onClick={() => list[0] && call(list[0].e164)}
        >
          <PhoneIcon />
        </Button>
      )}
      <Button size="sm" onClick={() => setResultOpen(true)}>
        {t('callResult.open')}
      </Button>
      <ReasonDialog
        open={ask !== null}
        reasons={reasons}
        locale={i18n.resolvedLanguage ?? 'uz'}
        pending={run.isPending}
        onCancel={() => setAsk(null)}
        onConfirm={(r) => ask && run.mutate({ phone: ask, interventionReason: r })}
      />
      {resultOpen && <CallResultDialog clientId={clientId} onClose={() => setResultOpen(false)} />}
    </>
  );
}

function ReasonDialog(p: {
  open: boolean;
  reasons: Reason[];
  locale: string;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (r: ReasonValue) => void;
}) {
  const { t } = useTranslation('integrations');
  const [code, setCode] = useState('');
  const [comment, setComment] = useState('');
  const reason = p.reasons.find((r) => r.code === code);
  const ok = !!reason && (!reason.requiresComment || !!comment.trim());
  return (
    <Dialog
      open={p.open}
      onClose={p.onCancel}
      size="sm"
      title={t('dial.reasonTitle')}
      footer={
        <>
          <Button onClick={p.onCancel}>{t('action.cancel')}</Button>
          <Button
            variant="primary"
            disabled={!ok}
            loading={p.pending}
            onClick={() =>
              p.onConfirm({ code, ...(comment.trim() ? { comment: comment.trim() } : {}) })
            }
          >
            {t('dial.call')}
          </Button>
        </>
      }
    >
      <Field label={t('dial.reason')}>
        <Select
          value={code}
          placeholder={t('dial.reason')}
          options={p.reasons.map((r) => ({
            value: r.code,
            label: p.locale === 'ru' && r.nameRu ? r.nameRu : r.nameUz,
          }))}
          onChange={(e) => setCode(e.currentTarget.value)}
        />
      </Field>
      <Field label={t('callResult.comment')}>
        <Textarea rows={2} value={comment} onChange={(e) => setComment(e.currentTarget.value)} />
      </Field>
    </Dialog>
  );
}

/** «Qo'ng'iroq natijasi» (9.10.6): `TALKED` — sana kerak emas; boshqasi — keyingi aloqa majburiy. */
function CallResultDialog({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const { t } = useTranslation('integrations');
  const [outcome, setOutcome] = useState<CallOutcome>('TALKED');
  const [comment, setComment] = useState('');
  const [next, setNext] = useState('');
  const save = useMutation({
    meta: { silent: true },
    mutationFn: () =>
      postCallResult(clientId, {
        outcome,
        ...(comment.trim() ? { comment: comment.trim() } : {}),
        ...(outcome !== 'TALKED' && next ? { nextContactAt: new Date(next).toISOString() } : {}),
      }),
    onSuccess: () => {
      toast.success(t('callResult.saved'));
      onClose();
    },
  });
  const ok = outcome === 'TALKED' || !!next;
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={t('callResult.title')}
      footer={
        <>
          <Button onClick={onClose}>{t('action.cancel')}</Button>
          <Button
            variant="primary"
            disabled={!ok}
            loading={save.isPending}
            onClick={() => save.mutate()}
          >
            {t('action.save')}
          </Button>
        </>
      }
    >
      <Field label={t('callResult.outcome')}>
        <Select
          value={outcome}
          options={CALL_OUTCOMES.map((o) => ({ value: o, label: t(`callResult.outcomes.${o}`) }))}
          onChange={(e) => setOutcome(e.currentTarget.value as CallOutcome)}
        />
      </Field>
      {outcome !== 'TALKED' && (
        <Field label={t('callResult.nextContactAt')}>
          <Input
            type="datetime-local"
            value={next}
            onChange={(e) => setNext(e.currentTarget.value)}
          />
        </Field>
      )}
      <Field label={t('callResult.comment')}>
        <Textarea rows={2} value={comment} onChange={(e) => setComment(e.currentTarget.value)} />
      </Field>
      {save.error && (
        <p className="int-error" role="alert">
          {errorMessage(save.error)}
        </p>
      )}
    </Dialog>
  );
}
