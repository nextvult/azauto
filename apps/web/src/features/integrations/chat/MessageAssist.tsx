import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { useAuthStore } from '@/auth/authStore';
import { usePermission } from '@/auth/usePermission';
import { Button, Dialog, toast } from '@/ui';
import { integrationsKeys } from '../keys';
import { evaluateCall, fetchCallEvaluation, transcribeMessage, type CallEvaluation } from './api';
import '../integrations.css';

export type MessageAssistProps = {
  messageId: string;
  type: string;
  /** Yozuv yoki ovoz fayli bormi (o'girish faqat fayl bilan, 2.15.4). */
  hasFile: boolean;
  /** `CALL` xabarining `payload.callId` (9-modul `Call.id`). */
  callId: string | null;
  /** Qo'ng'iroqda gaplashgan xodim (`payload.answeredById`). */
  ownerId: string | null;
  transcript: {
    status: 'PENDING' | 'DONE' | 'FAILED';
    text: string | null;
    analysis: string | null;
    error: string | null;
  } | null;
  /** `compose.transcriber.available` (2.15.4). */
  transcriberAvailable: boolean;
};

const TRANSCRIBABLE = new Set(['VOICE', 'AUDIO', 'CALL']);

/**
 * Ovozli xabar va qo'ng'iroq ostidagi bloklar (manba 03-6, 06-2; tz/04 2.15.4, tz/11 9.11, 9.13):
 * «📝 Matnga o'girish va tahlil» tugmasi, «🤖 AI tahlil» va ochiladigan «📝 Matni», xato sababi;
 * qo'ng'iroqda «🎯 Suhbat bahosi» (80+ yashil, < 60 qizil) yoki «🎯 Suhbatni baholash»
 * (qo'ng'iroq egasi yoki admin).
 */
export function MessageAssist(p: MessageAssistProps) {
  if (!TRANSCRIBABLE.has(p.type)) return null;
  return (
    <div className="int-assist">
      <Transcript {...p} />
      {p.type === 'CALL' && p.callId && p.transcript?.status === 'DONE' && (
        <CoachScore callId={p.callId} ownerId={p.ownerId} />
      )}
    </div>
  );
}

function Transcript(p: MessageAssistProps) {
  const { t } = useTranslation('integrations');
  const canTranscribe = usePermission('stt.transcribe');
  const [requested, setRequested] = useState(false);
  const run = useMutation({
    meta: { silent: true },
    mutationFn: () => transcribeMessage(p.messageId),
    onSuccess: () => setRequested(true),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const tr = p.transcript;
  const canRun = canTranscribe && p.transcriberAvailable && p.hasFile;
  const button = (
    <Button size="sm" variant="ghost" loading={run.isPending} onClick={() => run.mutate()}>
      {t('transcript.run')}
    </Button>
  );

  if (!tr) {
    if (requested) return <p className="int-muted">{t('transcript.pending')}</p>;
    return canRun ? button : null;
  }
  if (tr.status === 'PENDING') return <p className="int-muted">{t('transcript.pending')}</p>;
  if (tr.status === 'FAILED') {
    return (
      <div className="int-actions">
        <p className="int-error" role="status">
          {t(`transcript.error.${tr.error ?? 'UNKNOWN'}`, {
            defaultValue: t('transcript.error.UNKNOWN'),
          })}
        </p>
        {canRun && tr.error !== 'NO_SPEECH' && button}
      </div>
    );
  }
  return (
    <>
      {tr.analysis && (
        <div className="int-analysis">
          <strong>{t('transcript.analysis')}</strong>
          <p className="int-pre">{tr.analysis}</p>
        </div>
      )}
      {tr.text && (
        <details className="int-transcript">
          <summary>{t('transcript.text')}</summary>
          <p className="int-pre">{tr.text}</p>
        </details>
      )}
    </>
  );
}

function CoachScore({ callId, ownerId }: { callId: string; ownerId: string | null }) {
  const { t } = useTranslation('integrations');
  const qc = useQueryClient();
  const me = useAuthStore((s) => s.user?.id);
  const all = usePermission('coach.readAll');
  const allowed = all || (!!ownerId && ownerId === me);
  const [open, setOpen] = useState(false);
  const key = integrationsKeys.callEvaluation(callId);
  const ev = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      try {
        return await fetchCallEvaluation(callId, signal);
      } catch (e) {
        if (isApiError(e) && e.status === 404) return null;
        throw e;
      }
    },
    enabled: allowed,
    meta: { silent: true },
    retry: false,
    staleTime: 5 * 60_000,
  });
  const run = useMutation({
    meta: { silent: true },
    mutationFn: () => evaluateCall(callId),
    onSuccess: (r) => {
      if (r.status === 'DONE') void qc.invalidateQueries({ queryKey: key });
      else
        toast.info(
          t(`coach.evaluate.${r.reason ?? r.status}`, {
            defaultValue: t('coach.evaluate.SKIPPED'),
          }),
        );
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!allowed || ev.isPending || ev.isError) return null;
  const e = ev.data;
  if (!e) {
    return (
      <Button size="sm" variant="ghost" loading={run.isPending} onClick={() => run.mutate()}>
        {t('coach.evaluateCall')}
      </Button>
    );
  }
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="int-score"
        data-tone={tone(e.score)}
        onClick={() => setOpen(true)}
      >
        {t('coach.callScore', { score: e.score })}
      </Button>
      <EvaluationDialog e={e} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

const tone = (score: number) => (score >= 80 ? 'good' : score < 60 ? 'low' : undefined);

function EvaluationDialog({
  e,
  open,
  onClose,
}: {
  e: CallEvaluation;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation('integrations');
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('coach.callScore', { score: e.score })}
      footer={<Button onClick={onClose}>{t('action.close')}</Button>}
    >
      <dl className="int-eval">
        <dt>{t('coach.tone')}</dt>
        <dd>{e.tone}</dd>
        <dt>{t('coach.clarity')}</dt>
        <dd>{e.clarity}</dd>
        <dt>{t('coach.talkShare')}</dt>
        <dd>
          {e.talkShareStaff}% / {e.talkShareClient}%
        </dd>
        <dt>{t('coach.outcome')}</dt>
        <dd>{t(`coach.outcomes.${e.outcome}`, { defaultValue: e.outcome })}</dd>
      </dl>
      <p className="int-pre">{e.summary}</p>
      {e.strengths.length > 0 && (
        <>
          <strong>{t('coach.strengths')}</strong>
          <ul className="int-list">
            {e.strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </>
      )}
      {e.improvements.length > 0 && (
        <>
          <strong>{t('coach.improvements')}</strong>
          <ul className="int-list">
            {e.improvements.map((s) => {
              const text = typeof s === 'string' ? s : s.text;
              const example = typeof s === 'string' ? null : s.example;
              return (
                <li key={text}>
                  {text}
                  {example && <q className="int-muted"> {example}</q>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Dialog>
  );
}
