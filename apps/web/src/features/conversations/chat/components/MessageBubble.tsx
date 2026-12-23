import { createElement, memo, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { formatDate } from '@/lib/format';
import { safeImageUrl } from '@/lib/safeUrl';
import { Button, Menu, toast, type MenuItem } from '@/ui';
import { channelIcon } from '../../iconNames';
import { Icon, type IconName } from '../../icons';
import type { MessageFile } from '../../types';
import { ChatTranscriberContext, useChatMessageExtra } from '../slots';
import type { ChatMessage } from '../types';
import { safeFileUrl } from '@/lib/safeUrl';
import { bubbleKind, formatBytes, messageSnippet, toMessageFile } from '../utils';

// Xabar pufagi (manba 2.2): kiruvchi / chiquvchi / ichki izoh / admin izohi / tizim qatori,
// ostida muallif, vaqt, kanal, manzil va holat (2.3.5).

export type BubbleActions = {
  onReply: (m: ChatMessage) => void;
  onForward: (m: ChatMessage) => void;
  onRetry: (m: ChatMessage) => void;
  onJumpTo: (id: string) => void;
};

type Props = BubbleActions & {
  message: ChatMessage;
  timeZone: string;
  locale: string;
  /** `QUEUED` shuncha ms dan uzoq tursa ⚠ (2.3.5). */
  uncertainMs: number;
  now: number;
  highlighted: boolean;
};

function FileView({ file, locale }: { file: MessageFile; locale: string }) {
  const { t } = useTranslation('chat');
  if (file.status === 'PENDING') return <p className="chat-file-state">{t('file.pending')}</p>;
  if (file.status === 'FAILED') return <p className="chat-file-state">{t('file.failed')}</p>;
  if (!file.url) return <p className="chat-file-state">{t('file.loadingLink')}</p>;
  const url = safeFileUrl(file.url);
  // Xavfsiz bo'lmagan sxema (`javascript:` va h.k.): havola/media chiqmaydi, faqat nom.
  if (!url) {
    return (
      <p className="chat-file-state">
        {file.name} · {formatBytes(file.size, locale)}
      </p>
    );
  }
  const imageSrc = safeImageUrl(file.previewUrl) ?? url;
  if (file.mime.startsWith('image/') && imageSrc) {
    return (
      <a className="chat-image-link" href={url} target="_blank" rel="noreferrer">
        <img className="chat-image" src={imageSrc} alt={file.name} loading="lazy" />
        <span className="chat-image-name" aria-hidden>
          {file.name} · {formatBytes(file.size, locale)}
        </span>
      </a>
    );
  }
  if (file.mime.startsWith('video/')) {
    return <video className="chat-media" src={url} controls preload="metadata" />;
  }
  if (file.mime.startsWith('audio/')) {
    return <audio src={url} controls preload="metadata" aria-label={file.name} />;
  }
  return (
    <a className="chat-file" href={url} download={file.name}>
      <Icon name="file" />
      {file.name} · {formatBytes(file.size, locale)}
    </a>
  );
}

/** Tizim hodisasi belgisi (emoji o'rniga ikonka, maket qoidasi). */
const EVENT_ICON: Partial<Record<string, IconName>> = {
  INTERVENTION: 'reply',
  SEGMENT_MOVED: 'user',
  INVOICE_REFUNDED: 'back',
  FORM_SUBMITTED: 'file',
  COMPLAINT_CREATED: 'alert',
  PRODUCT_REQUEST_CREATED: 'search',
  TASK_COMPLETED: 'check',
  INVOICE_PAID: 'checks',
};

function Body({ m, locale }: { m: ChatMessage; locale: string }) {
  const { t } = useTranslation('chat');
  const payload = m.payload;
  if (m.type === 'EVENT') {
    const code = typeof payload.code === 'string' ? payload.code : '';
    const params = (payload.params ?? {}) as Record<string, unknown>;
    // Matnni frontend tarjima qiladi (shared `MESSAGE_EVENT_CODES`); noma'lum kod — server matni.
    const fields = Array.isArray(params.fields)
      ? (params.fields as Array<{ label: string; value: string }>)
      : [];
    const icon = EVENT_ICON[code];
    return (
      <>
        <p className="chat-event" data-multi={fields.length > 0 || undefined}>
          {icon && <Icon name={icon} />}
          {t(`event.${code}`, { ...params, defaultValue: m.text ?? code })}
        </p>
        {fields.map((f) => (
          <p key={f.label}>
            {f.label}: {f.value}
          </p>
        ))}
      </>
    );
  }
  if (m.clientDeleted && m.text === null && !m.file) {
    return (
      <p className="chat-deleted">
        <Icon name="close" />
        {t('clientDeletedHidden')}
      </p>
    );
  }
  const parts = [];
  if (m.type === 'LOCATION' && typeof payload.lat === 'number' && typeof payload.lng === 'number') {
    const label = typeof payload.label === 'string' ? payload.label : t('location.title');
    parts.push(
      <a
        key="loc"
        className="chat-location"
        href={`https://maps.google.com/?q=${payload.lat},${payload.lng}`}
        target="_blank"
        rel="noreferrer"
      >
        {label} · {t('location.open')}
      </a>,
    );
  }
  if (m.type === 'CONTACT' && typeof payload.name === 'string') {
    const phones = Array.isArray(payload.phones) ? (payload.phones as string[]).join(', ') : '';
    parts.push(
      <p key="contact" className="chat-call">
        <Icon name="user" />
        <span>
          {payload.name} {phones}
        </span>
      </p>,
    );
  }
  if (m.type === 'CALL') {
    const result = typeof payload.result === 'string' ? payload.result : '';
    const sec = typeof payload.durationSec === 'number' ? payload.durationSec : null;
    parts.push(
      <p key="call" className="chat-call">
        <Icon name="phone" />
        <span>
          {t(`call.${m.direction === 'IN' ? 'in' : 'out'}`)} · {t(`callResult.${result}`, result)}
          {sec !== null && ` · ${t('call.duration', { min: Math.floor(sec / 60), sec: sec % 60 })}`}
        </span>
      </p>,
    );
  }
  const files = m.local?.files.length ? m.local.files.map(toMessageFile) : m.file ? [m.file] : [];
  for (const f of files) parts.push(<FileView key={f.id} file={f} locale={locale} />);
  if (m.text) {
    parts.push(
      <p key="text" className="chat-text">
        {m.text}
        {m.clientDeleted && <span className="chat-muted"> {t('clientDeletedMark')}</span>}
        {m.editedAt && (
          <span className="chat-muted chat-edited" title={t('edited')}>
            <Icon name="pencil" />
            <span className="ui-visually-hidden">{t('edited')}</span>
          </span>
        )}
      </p>,
    );
  }
  return <>{parts}</>;
}

/** 9-modul sloti (`slots.ts`): ovozli xabar/qo'ng'iroq ostidagi o'girish, tahlil va baho. */
function MessageExtra({ m }: { m: ChatMessage }) {
  const Extra = useChatMessageExtra();
  const transcriberAvailable = useContext(ChatTranscriberContext);
  return Extra ? createElement(Extra, { message: m, transcriberAvailable }) : null;
}

function authorLabel(m: ChatMessage, t: TFunction<'chat'>): string | null {
  switch (m.authorType) {
    case 'USER':
      return m.author?.name ?? null;
    case 'AI':
      return t('author.ai');
    case 'AUTO':
      return t('author.auto');
    case 'EXTERNAL':
      return t('author.external');
    default:
      return null;
  }
}

/**
 * Holat (2.3.5, maket `msg-meta`): ✓/✓✓ — ikonka (matni `title`da va ekran o'qish moslamasi uchun);
 * «uzoq navbatda» — ogohlantirish matni bilan. Yuborilmagan xabar — alohida `FailedRow`.
 */
function Status({ m, now, uncertainMs }: { m: ChatMessage; now: number; uncertainMs: number }) {
  const { t } = useTranslation('chat');
  const quiet = (icon: 'clock' | 'check' | 'checks', text: string, kind: string) => (
    <span className="chat-status" data-status={kind} title={text}>
      <Icon name={icon} />
      <span className="ui-visually-hidden">{text}</span>
    </span>
  );
  if (m.local) {
    return m.local.status === 'sending' ? quiet('clock', t('status.sending'), 'sending') : null;
  }
  if (m.direction !== 'OUT' || !m.status) return null;
  switch (m.status) {
    case 'QUEUED':
      return now - new Date(m.occurredAt).getTime() > uncertainMs ? (
        <span className="chat-status" data-status="uncertain">
          <Icon name="alert" />
          {t('status.uncertain')}
        </span>
      ) : (
        quiet('clock', t('status.sending'), 'sending')
      );
    case 'SENT':
      return quiet('check', t('status.sent'), 'sent');
    case 'DELIVERED':
      return quiet('checks', t('status.delivered'), 'delivered');
    case 'READ':
      return quiet('checks', t('status.read'), 'read');
    case 'FAILED':
      return null;
  }
}

/** «Yuborilmadi · Qayta yuborish» — pufak ichida bitta qator (maket `sh-xato-qator`). */
function FailedRow({ m, onRetry }: { m: ChatMessage; onRetry: () => void }) {
  const { t } = useTranslation('chat');
  const failed = m.local ? m.local.status === 'failed' : m.status === 'FAILED';
  if (!failed) return null;
  const reason = m.local
    ? m.local.error
    : m.failReason
      ? t(`failReason.${m.failReason}`, m.failReason)
      : null;
  return (
    <p className="chat-failed" role="alert">
      <Icon name="alert" />
      <span>
        {t('status.failed')}
        {reason && `: ${reason}`}
      </span>
      <Button variant="ghost" size="sm" className="chat-retry" onClick={onRetry}>
        {t('status.retry')}
      </Button>
    </p>
  );
}

function BubbleImpl(p: Props) {
  const { t } = useTranslation('chat');
  const m = p.message;
  const kind = bubbleKind(m);
  const author = authorLabel(m, t);
  const time = formatDate(m.occurredAt, { locale: p.locale, timeZone: p.timeZone, style: 'time' });

  const items: Array<MenuItem & { iconName: IconName; text: string }> = [];
  if (!m.local && kind !== 'system') {
    items.push({
      key: 'reply',
      iconName: 'reply',
      icon: <Icon name="reply" />,
      label: t('action.reply'),
      text: t('action.reply'),
      onSelect: () => p.onReply(m),
    });
  }
  const snippet = messageSnippet(m);
  if (m.text) {
    items.push({
      key: 'copy',
      iconName: 'copy',
      icon: <Icon name="copy" />,
      label: t('action.copy'),
      text: t('action.copy'),
      // C-06: natija ko'rinsin — muvaffaqiyat yoki (ruxsat yo'q / HTTP) xato toast'i.
      onSelect: () => {
        // HTTP (secure context emas) sahifada `navigator.clipboard` yo'q — turlarda esa doim bor.
        const clip = navigator.clipboard as Clipboard | undefined;
        if (!clip) {
          toast.error(t('action.copyFailed'));
          return;
        }
        clip.writeText(m.text ?? '').then(
          () => toast.success(t('action.copied')),
          () => toast.error(t('action.copyFailed')),
        );
      },
    });
  }
  if (!m.local && m.direction !== 'INTERNAL' && kind !== 'system') {
    items.push({
      key: 'forward',
      iconName: 'send',
      icon: <Icon name="send" />,
      label: t('action.forward'),
      text: t('action.forward'),
      onSelect: () => p.onForward(m),
    });
  }

  const failed = m.local ? m.local.status === 'failed' : m.status === 'FAILED';
  const channelName = m.channel ? t(`channel.${m.channel}`, m.channel) : null;
  // Maket: manzil ko'rinmaydi, kanal belgisi maslahatida («Telegram → @ali»).
  const channelTitle =
    channelName && m.direction === 'OUT' && m.address
      ? `${channelName} → ${m.address}`
      : channelName;

  return (
    <article
      className="chat-bubble"
      data-kind={kind}
      data-highlighted={p.highlighted || undefined}
      data-failed={failed || undefined}
      data-sending={(m.local ? m.local.status === 'sending' : m.status === 'QUEUED') || undefined}
      aria-label={snippet ?? undefined}
    >
      {kind === 'note' && <p className="chat-note-label">{t('note.bubble')}</p>}
      {kind === 'admin-note' && <p className="chat-note-label">{t('note.adminBubble')}</p>}
      {author && kind !== 'system' && <p className="chat-author">{author}</p>}
      {m.replyTo && (
        <Button
          variant="ghost"
          className="chat-quote"
          onClick={() => p.onJumpTo(m.replyTo!.id)}
          title={t('reply.jump')}
        >
          {m.replyTo.text ?? t('reply.noText')}
        </Button>
      )}
      <Body m={m} locale={p.locale} />
      {!m.local && <MessageExtra m={m} />}
      {m.warnings.length > 0 && (
        <ul className="chat-warnings">
          {m.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {kind !== 'system' && <FailedRow m={m} onRetry={() => p.onRetry(m)} />}
      {kind !== 'system' && (
        <footer className="chat-meta">
          <time dateTime={m.occurredAt}>{time}</time>
          {channelName && (
            <span className="chat-channel" title={channelTitle ?? undefined}>
              <Icon name={channelIcon(m.channel)} />
              <span className="ui-visually-hidden">{channelTitle}</span>
            </span>
          )}
          <Status m={m} now={p.now} uncertainMs={p.uncertainMs} />
          {m.ownerAtSend && <span>{t('ownerAtSend', { name: m.ownerAtSend.name ?? '' })}</span>}
          {items.length > 0 && (
            <span className="chat-bubble-actions">
              <Menu trigger={<Icon name="more" />} label={t('action.menu')} items={items} />
            </span>
          )}
        </footer>
      )}
      {items.length > 0 && (
        <div className="chat-tez" role="group" aria-label={t('action.menu')}>
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              aria-label={it.text}
              title={it.text}
              tabIndex={-1}
              onClick={it.onSelect}
            >
              <Icon name={it.iconName} />
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

export const MessageBubble = memo(BubbleImpl);
