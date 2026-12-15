import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { formatDate } from '@/lib/format';
import { Button, Menu, type MenuItem } from '@/ui';
import type { MessageFile } from '../../types';
import type { ChatMessage } from '../types';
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
  if (file.mime.startsWith('image/')) {
    return (
      <a href={file.url} target="_blank" rel="noreferrer">
        <img
          className="chat-image"
          src={file.previewUrl ?? file.url}
          alt={file.name}
          loading="lazy"
        />
      </a>
    );
  }
  if (file.mime.startsWith('video/')) {
    return <video className="chat-media" src={file.url} controls preload="metadata" />;
  }
  if (file.mime.startsWith('audio/')) {
    return <audio src={file.url} controls preload="metadata" aria-label={file.name} />;
  }
  return (
    <a className="chat-file" href={file.url} download={file.name}>
      {file.name} · {formatBytes(file.size, locale)}
    </a>
  );
}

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
    return (
      <>
        <p>{t(`event.${code}`, { ...params, defaultValue: m.text ?? code })}</p>
        {fields.map((f) => (
          <p key={f.label}>
            {f.label}: {f.value}
          </p>
        ))}
      </>
    );
  }
  if (m.clientDeleted && m.text === null && !m.file) {
    return <p className="chat-deleted">{t('clientDeletedHidden')}</p>;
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
        📍 {label} · {t('location.open')}
      </a>,
    );
  }
  if (m.type === 'CONTACT' && typeof payload.name === 'string') {
    const phones = Array.isArray(payload.phones) ? (payload.phones as string[]).join(', ') : '';
    parts.push(
      <p key="contact">
        👤 {payload.name} {phones}
      </p>,
    );
  }
  if (m.type === 'CALL') {
    const result = typeof payload.result === 'string' ? payload.result : '';
    const sec = typeof payload.durationSec === 'number' ? payload.durationSec : null;
    parts.push(
      <p key="call">
        📞 {t(`call.${m.direction === 'IN' ? 'in' : 'out'}`)} · {t(`callResult.${result}`, result)}
        {sec !== null && ` · ${t('call.duration', { min: Math.floor(sec / 60), sec: sec % 60 })}`}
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
          <span className="chat-muted" title={t('edited')}>
            {' '}
            ✎
          </span>
        )}
      </p>,
    );
  }
  return <>{parts}</>;
}

function authorLabel(m: ChatMessage, t: TFunction<'chat'>): string | null {
  switch (m.authorType) {
    case 'USER':
      return `👤 ${m.author?.name ?? ''}`;
    case 'AI':
      return `🤖 ${t('author.ai')}`;
    case 'AUTO':
      return `🤖 ${t('author.auto')}`;
    case 'EXTERNAL':
      return `📱 ${t('author.external')}`;
    default:
      return null;
  }
}

function Status({
  m,
  now,
  uncertainMs,
  onRetry,
}: {
  m: ChatMessage;
  now: number;
  uncertainMs: number;
  onRetry: () => void;
}) {
  const { t } = useTranslation('chat');
  const retry = (
    <Button variant="ghost" onClick={onRetry}>
      {t('status.retry')}
    </Button>
  );
  if (m.local) {
    if (m.local.status === 'sending') return <span>⏳ {t('status.sending')}</span>;
    return (
      <span className="chat-failed" role="alert">
        ✖ {t('status.failed')}
        {m.local.error && `: ${m.local.error}`} {retry}
      </span>
    );
  }
  if (m.direction !== 'OUT' || !m.status) return null;
  switch (m.status) {
    case 'QUEUED':
      return now - new Date(m.occurredAt).getTime() > uncertainMs ? (
        <span>⚠ {t('status.uncertain')}</span>
      ) : (
        <span>⏳ {t('status.sending')}</span>
      );
    case 'SENT':
      return <span>✓ {t('status.sent')}</span>;
    case 'DELIVERED':
      return <span>✓✓ {t('status.delivered')}</span>;
    case 'READ':
      return <span>✓✓ {t('status.read')}</span>;
    case 'FAILED':
      return (
        <span className="chat-failed" role="alert">
          ✖ {t('status.failed')}
          {m.failReason && `: ${t(`failReason.${m.failReason}`, m.failReason)}`} {retry}
        </span>
      );
  }
}

function BubbleImpl(p: Props) {
  const { t } = useTranslation('chat');
  const m = p.message;
  const kind = bubbleKind(m);
  const author = authorLabel(m, t);
  const time = formatDate(m.occurredAt, { locale: p.locale, timeZone: p.timeZone, style: 'time' });

  const items: MenuItem[] = [];
  if (!m.local && kind !== 'system') {
    items.push({ key: 'reply', label: t('action.reply'), onSelect: () => p.onReply(m) });
  }
  if (!m.local && m.direction !== 'INTERNAL' && kind !== 'system') {
    items.push({ key: 'forward', label: t('action.forward'), onSelect: () => p.onForward(m) });
  }
  const snippet = messageSnippet(m);
  if (m.text) {
    items.push({
      key: 'copy',
      label: t('action.copy'),
      onSelect: () => void navigator.clipboard?.writeText(m.text ?? ''),
    });
  }

  return (
    <article
      className="chat-bubble"
      data-kind={kind}
      data-highlighted={p.highlighted || undefined}
      aria-label={snippet ?? undefined}
    >
      {kind === 'note' && <p className="chat-note-label">🔒 {t('note.label')}</p>}
      {kind === 'admin-note' && <p className="chat-note-label">🔒 {t('note.adminLabel')}</p>}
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
      {m.warnings.length > 0 && (
        <ul className="chat-warnings">
          {m.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {kind !== 'system' && (
        <footer className="chat-meta">
          {author && <span>{author}</span>}
          <time dateTime={m.occurredAt}>{time}</time>
          {m.channel && <span>{t(`channel.${m.channel}`, m.channel)}</span>}
          {m.direction === 'OUT' && m.address && <span>→ {m.address}</span>}
          <Status m={m} now={p.now} uncertainMs={p.uncertainMs} onRetry={() => p.onRetry(m)} />
          {m.ownerAtSend && <span>↪ {t('ownerAtSend', { name: m.ownerAtSend.name ?? '' })}</span>}
          {items.length > 0 && <Menu trigger="⋯" label={t('action.menu')} items={items} />}
        </footer>
      )}
    </article>
  );
}

export const MessageBubble = memo(BubbleImpl);
