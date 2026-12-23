import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { errorMessage, isApiError, isTransientError, type ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { useAuth } from '@/auth/useAuth';
import { useOnline } from '@/lib/useOnline';
import { uuid } from '@/lib/uuid';
import { EmptyState, ErrorState, toast } from '@/ui';
import { ChatHeader } from './components/ChatHeader';
import { ChatSkeleton } from './components/ChatSkeleton';
import { Composer, type ComposeOutput, type ComposerHandle } from './components/Composer';
import { ForwardDialog } from './components/ForwardDialog';
import { InterventionDialog, type ReasonValue } from './components/InterventionDialog';
import { MessageList } from './components/MessageList';
import { getLocalDraft, type ReplyRef } from './draftStore';
import { flattenMessages, type MessagesData } from './messageCache';
import { takeReadSlot } from './readThrottle';
import { ChatTranscriberContext } from './slots';
import {
  dropOptimistic,
  failOptimistic,
  invalidateDetail,
  markReasonGiven,
  useConversationDetail,
  useMessages,
  useMarkRead,
  useResendMessage,
  useSendMessage,
} from './queries';
import { Icon } from '../icons';
import { conversationKeys } from '../keys';
import { PresenceBadge } from '../presence/PresenceBadge';
import { usePresence } from '../presence/usePresence';
import type {
  ChatMessage,
  ConversationDetail,
  InterventionReason,
  ReasonRequiredDetails,
  SendBody,
} from './types';
import { toMessageFile, typeForFile } from './utils';
import { useChatSettings } from './useChatSettings';
import './chat.css';

// Suhbat oynasi (F.8.2, TZ 2.6–2.9, manba 2). Marshrut `conversations/:id` — F5-Inbox ulaydi.

/** O'qildi so'rovlari orasidagi eng kam oraliq (yangi xabarlar ketma-ket kelsa). */

export default function ChatPane() {
  const { id } = useParams();
  if (!id) return null;
  return <ChatView key={id} clientId={id} />;
}

type ReasonAsk = {
  ownerName: string | null;
  reasons: InterventionReason[];
  onConfirm: (r: ReasonValue) => void;
  onCancel: () => void;
};

export type ChatViewProps = {
  clientId: string;
  dealActions?: ReactNode;
  /**
   * Boshqa sahifa ichida (mijoz kartasi, manba 6.8): sarlavhada «Karta» havolasi va ✕ yo'q,
   * «O'qilmagan» dan keyin sahifadan chiqilmaydi.
   */
  embedded?: boolean;
};

export function ChatView({ clientId, dealActions, embedded = false }: ChatViewProps) {
  const { t } = useTranslation('chat');
  const detail = useConversationDetail(clientId);
  const location = useLocation();
  // Tarix suhbat ma'lumoti bilan PARALLEL so'raladi (avval detal, keyin tarix — sharshara edi).
  // `useMessages` da `gcTime: 0`: kuzatuvchi shu yerda turadi, `MessageList` o'sha keshni oladi.
  useMessages(clientId);

  if (detail.isPending) return <ChatSkeleton embedded={embedded} label={t('loading')} />;
  // C-07: 404 — boshqa bo'lim yoki o'chirilgan suhbat. «Qayta urinish» ma'nosiz: aniq holat va ro'yxatga qaytish.
  if (detail.isError && detail.error.status === 404) {
    return (
      <div className="chat chat--missing">
        <EmptyState
          title={t('notFound.title')}
          action={
            embedded ? undefined : (
              <Link
                className="ui-button"
                data-size="sm"
                to={{ pathname: '..', search: location.search }}
                relative="path"
              >
                <Icon name="back" />
                {t('notFound.back')}
              </Link>
            )
          }
        />
      </div>
    );
  }
  if (detail.isError) {
    return (
      <ErrorState
        message={errorMessage(detail.error)}
        requestId={detail.error.requestId}
        onRetry={() => void detail.refetch()}
      />
    );
  }
  return (
    <ChatBody
      clientId={clientId}
      detail={detail.data}
      dealActions={dealActions}
      embedded={embedded}
    />
  );
}

function ChatBody({
  clientId,
  detail,
  dealActions,
  embedded,
}: {
  clientId: string;
  detail: ConversationDetail;
  dealActions?: ReactNode;
  embedded: boolean;
}) {
  const { t, i18n } = useTranslation('chat');
  const locale = i18n.resolvedLanguage ?? 'uz';
  const segment = useSegment();
  const { user } = useAuth();
  const me = user?.id;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const settings = useChatSettings();
  const send = useSendMessage(clientId);
  const resend = useResendMessage(clientId);
  const markRead = useMarkRead(clientId);
  const composer = useRef<ComposerHandle>(null);
  // F.6.3: join/leave/ping va «yozyapti» — F5-Inbox `presence/` moduli.
  const presence = usePresence(clientId);

  // Chat ochilgandagi qiymat: «o'qilmagan» chizig'i shu bo'yicha (2.5.5), o'qilgach siljimaydi.
  const [lastReadAt] = useState(detail.lastReadAt);
  const [replyTo, setReplyTo] = useState<ReplyRef | null>(
    () =>
      getLocalDraft(clientId)?.replyTo ??
      (detail.draft?.replyToId
        ? { id: detail.draft.replyToId, text: null, authorLabel: '' }
        : null),
  );
  const [forwarding, setForwarding] = useState<ChatMessage | null>(null);
  const [reasonAsk, setReasonAsk] = useState<ReasonAsk | null>(null);

  const close = useCallback(() => {
    if (!embedded) void navigate('..', { relative: 'path' });
  }, [navigate, embedded]);

  // --- O'qildi (2.5.5): chat ochiq va oyna faol bo'lganda; server o'zi hal qiladi (mas'ul/mas'ulsiz) ---
  const readPending = useRef(false);
  const { mutate: markReadMutate } = markRead;
  const requestRead = useCallback(() => {
    if (document.visibilityState !== 'visible') {
      readPending.current = true;
      return;
    }
    if (!takeReadSlot(clientId)) return;
    readPending.current = false;
    markReadMutate();
  }, [markReadMutate, clientId]);

  useEffect(() => {
    requestRead();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && readPending.current) requestRead();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [requestRead]);

  // --- Yuborish (2.7, F.5.5) ---
  const fallbackReasons = detail.compose.reasons.length ? detail.compose.reasons : settings.reasons;

  const restore = useCallback((m: ChatMessage) => {
    if (!m.local) return;
    composer.current?.restore({
      text: m.local.body.text ?? '',
      files: m.local.files,
      mode: m.local.body.mode,
    });
  }, []);

  // Sabab oynasidan keyin qayta yuborish uchun (o'ziga murojaat — ref orqali).
  const sendAgain = useRef<(body: SendBody, optimistic: ChatMessage) => void>(() => undefined);

  const doSend = useCallback(
    (body: SendBody, optimistic: ChatMessage) => {
      const cmid = body.clientMessageId;
      send.mutate(
        { body, optimistic },
        {
          onSuccess: () => {
            if (body.interventionReason) markReasonGiven(qc, clientId);
          },
          onError: (e: ApiError) => {
            if (isApiError(e) && e.code === 'MESSAGE_REASON_REQUIRED') {
              // 2.8.3: oyna ochiladi, o'sha `clientMessageId` bilan sabab qo'shib qayta yuboriladi.
              dropOptimistic(qc, clientId, cmid);
              const d = e.details as ReasonRequiredDetails | undefined;
              setReasonAsk({
                ownerName: d?.ownerName ?? detail.owner?.name ?? null,
                reasons: d?.reasons?.length ? d.reasons : fallbackReasons,
                onConfirm: (r) => {
                  setReasonAsk(null);
                  sendAgain.current({ ...body, interventionReason: r }, optimistic);
                },
                onCancel: () => {
                  setReasonAsk(null);
                  restore(optimistic);
                },
              });
              return;
            }
            if (isApiError(e) && e.code === 'MESSAGE_CLIENT_TAKEN') {
              // 2.7.2-4: xabar saqlanmagan va mijozga ketmagan — matn maydonga qaytadi.
              dropOptimistic(qc, clientId, cmid);
              restore(optimistic);
              const d = e.details as ReasonRequiredDetails | undefined;
              toast.error(t('clientTaken', { name: d?.ownerName ?? '' }));
              void invalidateDetail(qc, clientId);
              return;
            }
            if (isTransientError(e)) {
              // Tarmoq/server xatosi: pufakda «Qayta yuborish» (o'sha `clientMessageId`, 2.13.4).
              failOptimistic(qc, clientId, cmid, errorMessage(e));
              return;
            }
            // 400/403/404/409 (kanal, mazmun, uzunlik): xabar saqlanmagan, matn maydonda qoladi.
            dropOptimistic(qc, clientId, cmid);
            restore(optimistic);
            toast.error(errorMessage(e));
          },
        },
      );
    },
    // `send` mutatsiya obyekti har renderda yangi; `mutate` barqaror.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [send.mutate, qc, clientId, detail.owner, fallbackReasons, restore, t],
  );
  useEffect(() => {
    sendAgain.current = doSend;
  }, [doSend]);

  const onSend = useCallback(
    (o: ComposeOutput) => {
      const cmid = uuid();
      const target = o.target;
      const body: SendBody = {
        clientMessageId: cmid,
        mode: o.mode,
        ...(o.text ? { text: o.text } : {}),
        ...(o.files.length ? { fileIds: o.files.map((f) => f.id) } : {}),
        ...(o.replyTo ? { replyToId: o.replyTo.id } : {}),
        ...(o.mentions.length ? { mentions: o.mentions } : {}),
        ...(o.templateId ? { templateId: o.templateId } : {}),
        ...(o.mode === 'MESSAGE' && target
          ? {
              target: {
                channel: target.channel,
                accountId: target.accountId,
                ...(target.identityId
                  ? { identityId: target.identityId }
                  : { address: target.address }),
              },
              // 2.7.2-4: ekranda ko'rib turgan mas'ul (eskirgan nusxa himoyasi).
              expectedOwnerId: detail.owner?.id ?? null,
            }
          : {}),
      };
      const first = o.files[0];
      const optimistic: ChatMessage = {
        id: `local:${cmid}`,
        clientId,
        dealId: detail.activeDeal?.id ?? null,
        direction: o.mode === 'MESSAGE' ? 'OUT' : 'INTERNAL',
        type: o.mode !== 'MESSAGE' ? o.mode : first ? typeForFile(first.kind) : 'TEXT',
        authorType: 'USER',
        author: me ? { id: me, name: user?.name ?? null } : null,
        channel: target?.channel ?? null,
        account: target ? { id: target.accountId, name: target.accountName } : null,
        address: target?.address ?? null,
        text: o.text || null,
        payload: {},
        clientDeleted: false,
        editedAt: null,
        file: first ? toMessageFile(first) : null,
        replyTo: o.replyTo
          ? { id: o.replyTo.id, type: 'TEXT', text: o.replyTo.text, authorType: 'CLIENT' }
          : null,
        forwardedFromId: null,
        mentions: o.mentions,
        status: null,
        failReason: null,
        attempts: 0,
        purpose: null,
        sentAt: null,
        deliveredAt: null,
        readAt: null,
        failedAt: null,
        occurredAt: new Date().toISOString(),
        batchId: null,
        starred: false,
        ownerAtSend: null,
        transcript: null,
        warnings: [],
        local: { clientMessageId: cmid, status: 'sending', body, files: o.files },
      };
      // 2.8.1–2.8.3: sabab kerak va bugun berilmagan — yuborishdan OLDIN oyna (faqat xabar rejimi).
      const { reason } = detail.compose;
      if (o.mode === 'MESSAGE' && reason.required && !reason.givenToday) {
        setReasonAsk({
          ownerName: detail.owner?.name ?? null,
          reasons: fallbackReasons,
          onConfirm: (r) => {
            setReasonAsk(null);
            doSend({ ...body, interventionReason: r }, optimistic);
          },
          onCancel: () => {
            setReasonAsk(null);
            restore(optimistic);
          },
        });
        return;
      }
      doSend(body, optimistic);
    },
    [clientId, detail, me, user?.name, fallbackReasons, doSend, restore],
  );

  const { mutate: resendMutate } = resend;
  const onRetry = useCallback(
    (m: ChatMessage) => {
      if (m.local) {
        doSend(m.local.body, m);
        return;
      }
      const run = (interventionReason?: ReasonValue) =>
        resendMutate(
          { messageId: m.id, ...(interventionReason ? { interventionReason } : {}) },
          {
            onError: (e) => {
              if (isApiError(e) && e.code === 'MESSAGE_REASON_REQUIRED') {
                const d = e.details as ReasonRequiredDetails | undefined;
                setReasonAsk({
                  ownerName: d?.ownerName ?? null,
                  reasons: d?.reasons?.length ? d.reasons : fallbackReasons,
                  onConfirm: (r) => {
                    setReasonAsk(null);
                    run(r);
                  },
                  onCancel: () => setReasonAsk(null),
                });
                return;
              }
              toast.error(errorMessage(e));
            },
          },
        );
      run();
    },
    [doSend, resendMutate, fallbackReasons],
  );

  // 2.13.4: aloqa tiklangach tarmoq sabab yuborilmagan xabarlar qayta yuboriladi.
  const online = useOnline();
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current) {
      const data = qc.getQueryData<MessagesData>(conversationKeys.messages(clientId));
      for (const m of flattenMessages(data)) {
        if (m.local?.status === 'failed') doSend(m.local.body, m);
      }
    }
    wasOnline.current = online;
  }, [online, qc, clientId, doSend]);

  const onReply = useCallback(
    (m: ChatMessage) =>
      setReplyTo({
        id: m.id,
        text: m.text ?? m.file?.name ?? null,
        authorLabel:
          m.authorType === 'CLIENT' ? (detail.client.name ?? '') : (m.author?.name ?? ''),
      }),
    [detail.client.name],
  );

  return (
    <section className="chat" aria-label={t('title', { name: detail.client.name ?? '' })}>
      <ChatHeader
        detail={detail}
        segment={segment}
        onClose={close}
        dealActions={dealActions}
        embedded={embedded}
      />
      <ChatTranscriberContext value={detail.compose.transcriber.available}>
        <MessageList
          clientId={clientId}
          lastReadAt={lastReadAt}
          myUserId={me}
          timeZone={settings.timeZone}
          locale={locale}
          uncertainMs={settings.uncertainMs}
          onNewInbound={requestRead}
          onReply={onReply}
          onForward={setForwarding}
          onRetry={onRetry}
        />
      </ChatTranscriberContext>
      <p className="chat-presence">
        <PresenceBadge viewers={presence.viewers} typers={presence.typers} variant="full" />
      </p>
      <Composer
        ref={composer}
        clientId={clientId}
        detail={detail}
        myUserId={me}
        maxUploadBytes={settings.maxUploadBytes}
        replyTo={replyTo}
        onReplyChange={setReplyTo}
        onSend={onSend}
        setTyping={presence.setTyping}
      />
      <InterventionDialog
        open={!!reasonAsk}
        ownerName={reasonAsk?.ownerName ?? null}
        reasons={reasonAsk?.reasons ?? []}
        locale={locale}
        onConfirm={(r) => reasonAsk?.onConfirm(r)}
        onCancel={() => reasonAsk?.onCancel()}
      />
      <ForwardDialog
        message={forwarding}
        locale={locale}
        fallbackReasons={fallbackReasons}
        onClose={() => setForwarding(null)}
      />
    </section>
  );
}
