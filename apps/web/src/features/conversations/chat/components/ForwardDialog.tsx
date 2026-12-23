import { isApiError, errorMessage } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { uuid } from '@/lib/uuid';
import {
  Button,
  Dialog,
  Field,
  Input,
  Refreshing,
  Select,
  SkeletonText,
  Textarea,
  toast,
} from '@/ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClientSearch, useForwardMessage, useForwardTarget } from '../queries';
import type { ChatMessage, InterventionReason } from '../types';
import { messageSnippet } from '../utils';

// «Boshqa mijozga yuborish» (2.7.6, manba 2.2): mijoz va kanal tanlanadi; boshqa mas'ulning
// mijozi bo'lsa sabab (2.8). `INTERNAL` xabarlar forward qilinmaydi (tugma ko'rsatilmaydi).

type Props = {
  message: ChatMessage | null;
  locale: string;
  fallbackReasons: readonly InterventionReason[];
  onClose: () => void;
};

export function ForwardDialog(p: Props) {
  const { t } = useTranslation(['chat', 'common']);
  const segment = useSegment();
  const [raw, setRaw] = useState('');
  const { term, enabled } = useSearchTerm(raw);
  const search = useClientSearch(segment, enabled ? term : '');
  const [toId, setToId] = useState<string | null>(null);
  const dest = useForwardTarget(toId);
  const [targetKey, setTargetKey] = useState('');
  const [reasonCode, setReasonCode] = useState('');
  const [comment, setComment] = useState('');
  const [askReason, setAskReason] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cmid] = useState(uuid);
  const forward = useForwardMessage();
  // Kiritilgan narsa bo'lsa yopishdan oldin tasdiq (ui/Dialog `dirty`).
  const closeRef = useRef<(() => void) | null>(null);
  const dirty = !!raw.trim() || !!toId || !!comment.trim() || !!reasonCode;

  const compose = dest.data?.compose;
  const target =
    compose?.targets.find((x) => x.key === (targetKey || compose.defaultTargetKey)) ??
    compose?.targets[0];
  const reasons = compose?.reasons.length ? compose.reasons : p.fallbackReasons;
  const needReason = askReason || (!!compose?.reason.required && !compose.reason.givenToday);
  const reason = reasons.find((r) => r.code === reasonCode);

  const close = () => {
    setRaw('');
    setToId(null);
    setTargetKey('');
    setReasonCode('');
    setComment('');
    setAskReason(false);
    setError(null);
    p.onClose();
  };

  const submit = () => {
    if (!p.message || !toId || !target) return;
    if (needReason && (!reason || (reason.requiresComment && !comment.trim()))) {
      setError(t('chat:reason.commentRequired'));
      return;
    }
    setError(null);
    forward.mutate(
      {
        messageId: p.message.id,
        body: {
          toClientId: toId,
          clientMessageId: cmid,
          expectedOwnerId: dest.data?.owner?.id ?? null,
          target: {
            channel: target.channel,
            accountId: target.accountId,
            ...(target.identityId
              ? { identityId: target.identityId }
              : { address: target.address }),
          },
          ...(needReason && reason
            ? {
                interventionReason: {
                  code: reason.code,
                  ...(comment.trim() ? { comment: comment.trim() } : {}),
                },
              }
            : {}),
        },
      },
      {
        onSuccess: () => {
          toast.success(t('chat:forward.done'));
          close();
        },
        onError: (e) => {
          if (isApiError(e) && e.code === 'MESSAGE_REASON_REQUIRED') setAskReason(true);
          setError(errorMessage(e));
        },
      },
    );
  };

  const label = (r: InterventionReason) => (p.locale === 'ru' && r.nameRu ? r.nameRu : r.nameUz);

  return (
    <Dialog
      open={!!p.message}
      onClose={close}
      dirty={dirty}
      closeRef={closeRef}
      title={t('chat:forward.title')}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('common:cancel')}</Button>
          <Button
            variant="primary"
            loading={forward.isPending}
            disabled={!toId || !target}
            onClick={submit}
          >
            {t('chat:forward.submit')}
          </Button>
        </>
      }
    >
      <div className="chat-forward">
        {p.message && (
          <blockquote className="chat-forward-quote">{messageSnippet(p.message) ?? ''}</blockquote>
        )}
        {error && (
          <p role="alert" className="chat-forward-error">
            {error}
          </p>
        )}
        {!toId ? (
          <>
            <Field label={t('chat:forward.search')}>
              <Input type="search" value={raw} onChange={(e) => setRaw(e.target.value)} />
            </Field>
            {/* Qidiruv paytida natijalar joyida (ustida chiziq) — ro'yxat pastga sakramaydi. */}
            <Refreshing busy={search.isFetching}>
              <ul className="chat-pick" aria-label={t('chat:forward.results')}>
                {(search.data ?? []).map((c) => (
                  <li key={c.id}>
                    <Button variant="ghost" onClick={() => setToId(c.id)}>
                      {c.name ?? `#${c.number ?? ''}`}
                    </Button>
                  </li>
                ))}
              </ul>
            </Refreshing>
          </>
        ) : dest.isPending ? (
          <SkeletonText lines={2} />
        ) : dest.isError ? (
          <p role="alert">{errorMessage(dest.error)}</p>
        ) : (
          <>
            <div className="chat-forward-to">
              <span className="chat-forward-name">{dest.data.client.name}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setToId(null);
                  setTargetKey('');
                  setAskReason(false);
                  setError(null);
                }}
              >
                {t('chat:forward.change')}
              </Button>
            </div>
            {compose && compose.targets.length === 0 ? (
              <p className="chat-forward-error">{t('chat:target.none')}</p>
            ) : (
              <Field label={t('chat:target.label')}>
                <Select
                  value={target?.key ?? ''}
                  onChange={(e) => setTargetKey(e.target.value)}
                  options={(compose?.targets ?? []).map((x) => ({
                    value: x.key,
                    label: `${t(`chat:channel.${x.channel}`, x.channel)} · ${x.accountName} → ${x.address}`,
                  }))}
                />
              </Field>
            )}
            {needReason && (
              <>
                <Field label={t('chat:reason.label')} required>
                  <Select
                    value={reasonCode}
                    onChange={(e) => setReasonCode(e.target.value)}
                    placeholder={t('chat:reason.placeholder')}
                    options={reasons.map((r) => ({ value: r.code, label: label(r) }))}
                  />
                </Field>
                <Field label={t('chat:reason.comment')} required={!!reason?.requiresComment}>
                  <Textarea value={comment} onChange={(e) => setComment(e.target.value)} />
                </Field>
              </>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
