import type { ComposeMode } from '@azauto/shared';
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type Ref,
} from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { useEscStack } from '@/lib/hotkeys';
import { uuid } from '@/lib/uuid';
import { Banner, Button, Input, Select, Spinner, Textarea, toast } from '@/ui';
import { clearLocalDraft, getLocalDraft, setLocalDraft, type ReplyRef } from '../draftStore';
import {
  useDraftSaver,
  useQuickReplies,
  useRenderQuickReply,
  useStaffBasic,
  useUploadFile,
} from '../queries';
import type { ComposeTarget, ConversationDetail, UploadedFile } from '../types';
import {
  checkFile,
  collectMentions,
  formatBytes,
  mentionQuery,
  quickReplyQuery,
  uploadLimit,
} from '../utils';

// Yozish maydoni (manba 2.3–2.4, 2.10–2.11; TZ 2.7, 2.9, 2.12, 2.13).

/** 2.7.1: bitta yuborishda ko'pi bilan 10 ta fayl. */
export const MAX_FILES = 10;

type Attachment = {
  localId: string;
  name: string;
  size: number;
  status: 'uploading' | 'done' | 'error';
  error?: string;
  file?: UploadedFile;
};

export type ComposeOutput = {
  mode: ComposeMode;
  text: string;
  target: ComposeTarget | null;
  files: UploadedFile[];
  mentions: string[];
  templateId: string | null;
  replyTo: ReplyRef | null;
};

export type ComposerHandle = {
  /** Yuborilmagan xabarni maydonga qaytarish (409 CLIENT_TAKEN, sabab oynasi bekor qilindi, 4xx). */
  restore: (o: { text: string; files: UploadedFile[]; mode: ComposeMode }) => void;
};

type Props = {
  clientId: string;
  detail: ConversationDetail;
  myUserId: string | undefined;
  maxUploadBytes: number;
  replyTo: ReplyRef | null;
  onReplyChange: (r: ReplyRef | null) => void;
  onSend: (o: ComposeOutput) => void;
  /** `usePresence().setTyping` — 3 s throttle va 5 s jimlik o'sha yerda (2.14.1). */
  setTyping: (typing: boolean) => void;
  ref?: Ref<ComposerHandle>;
};

type Popup = { kind: 'quick' | 'mention'; active: number } | null;

export function Composer({ ref, ...p }: Props) {
  const { t, i18n } = useTranslation('chat');
  const locale = i18n.resolvedLanguage ?? 'uz';
  const segment = useSegment();
  const canAdminNotes = usePermission('messages.adminNotes');
  const canReadBasic = usePermission('users.readBasic');
  const canReadUsers = usePermission('users.read');
  const canStaff = canReadBasic || canReadUsers;
  const { compose } = p.detail;

  // Boshlang'ich holat: shu tabdagi nusxa, bo'lmasa serverdagi qoralama (2.13.2).
  const [initial] = useState(() => {
    const local = getLocalDraft(p.clientId);
    const server = p.detail.draft;
    let mode: ComposeMode = local?.mode ?? server?.mode ?? 'MESSAGE';
    if (mode === 'ADMIN_NOTE' && !canAdminNotes) mode = 'MESSAGE';
    const wanted = local?.targetKey ?? server?.targetKey ?? compose.defaultTargetKey;
    const targetKey = compose.targets.some((x) => x.key === wanted)
      ? wanted
      : (compose.defaultTargetKey ?? compose.targets[0]?.key ?? null);
    return {
      mode,
      text: local?.text ?? server?.text ?? '',
      targetKey,
      files: (local?.files ?? []).map<Attachment>((f) => ({
        localId: f.id,
        name: f.name,
        size: f.size,
        status: 'done',
        file: f,
      })),
      mentions: local?.mentions ?? [],
      templateId: local?.templateId ?? null,
    };
  });

  const [mode, setMode] = useState<ComposeMode>(initial.mode);
  const [text, setText] = useState(initial.text);
  const [targetKey, setTargetKey] = useState<string | null>(initial.targetKey);
  const [files, setFiles] = useState<Attachment[]>(initial.files);
  const [mentions, setMentions] = useState(initial.mentions);
  const [templateId, setTemplateId] = useState<string | null>(initial.templateId);
  const [caret, setCaret] = useState(initial.text.length);
  const [popup, setPopup] = useState<Popup>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { schedule: scheduleDraft, cancel: cancelDraft } = useDraftSaver(p.clientId);
  const upload = useUploadFile(p.clientId);
  const render = useRenderQuickReply(p.clientId);

  const target =
    mode === 'MESSAGE' ? (compose.targets.find((x) => x.key === targetKey) ?? null) : null;

  // --- Qoralama: xotiradagi nusxa darhol, server 1 s dan keyin (2.13.2) ---
  const first = useRef(true);
  const skipSave = useRef(false);
  const doneFiles = files.filter((f) => f.status === 'done' && f.file).map((f) => f.file!);
  const doneIds = doneFiles.map((f) => f.id).join(',');
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    setLocalDraft(p.clientId, {
      mode,
      text,
      targetKey,
      replyTo: p.replyTo,
      files: doneFiles,
      mentions,
      templateId,
    });
    scheduleDraft({
      mode,
      text,
      replyToId: p.replyTo?.id ?? null,
      fileIds: doneIds ? doneIds.split(',') : [],
      targetKey,
    });
    // `doneFiles` — `doneIds` bilan ifodalangan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, text, targetKey, p.replyTo, doneIds, mentions, templateId, p.clientId, scheduleDraft]);

  useImperativeHandle(
    ref,
    () => ({
      restore(o) {
        setMode(o.mode);
        setText((cur) => (cur.trim() ? cur : o.text));
        if (o.files.length) {
          setFiles((cur) => [
            ...cur,
            ...o.files.map<Attachment>((f) => ({
              localId: f.id,
              name: f.name,
              size: f.size,
              status: 'done',
              file: f,
            })),
          ]);
        }
        inputRef.current?.focus();
      },
    }),
    [],
  );

  // --- Tayyor javoblar («/», 2.12) va @mention (2.9.3) ---
  const qrQuery = quickReplyQuery(text);
  const mention = mode === 'MESSAGE' ? null : mentionQuery(text, caret);
  const quickOpen = qrQuery !== null && dismissed !== text;
  const mentionOpen = !quickOpen && mention !== null && canStaff && dismissed !== text;

  const quick = useQuickReplies(segment, quickOpen);
  const staff = useStaffBasic(mentionOpen);

  // Kanalga mos shablonlar (2.12: `channels` bo'sh — hamma kanal).
  const quickItems = quickOpen
    ? (quick.data ?? []).filter(
        (x) =>
          (x.command.startsWith(qrQuery ?? '') || x.name.toLowerCase().includes(qrQuery ?? '')) &&
          (!target || !x.channels.length || x.channels.includes(target.channel)),
      )
    : [];

  const mentionQ = mention?.query.toLowerCase() ?? '';
  const mentionItems = mentionOpen
    ? (staff.data ?? []).filter(
        (u) => u.isActive && u.id !== p.myUserId && u.name.toLowerCase().includes(mentionQ),
      )
    : [];

  const popupKind = quickOpen ? 'quick' : mentionOpen ? 'mention' : null;
  const popupCount = popupKind === 'quick' ? quickItems.length : mentionItems.length;
  const active = popup && popup.kind === popupKind ? Math.min(popup.active, popupCount - 1) : 0;
  const closePopup = () => setDismissed(text);
  useEscStack(closePopup, popupKind !== null);

  const pickQuick = (i: number) => {
    const tpl = quickItems[i];
    if (!tpl) return;
    render.mutate(tpl.id, {
      onSuccess: (r) => {
        setText(r.text);
        setCaret(r.text.length);
        setTemplateId(tpl.id);
        if (r.missing.length) toast.info(t('quickReply.missing', { names: r.missing.join(', ') }));
        inputRef.current?.focus();
      },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  const pickMention = (i: number) => {
    const u = mentionItems[i];
    if (!u || !mention) return;
    const before = text.slice(0, mention.start);
    const after = text.slice(caret);
    const insert = `@${u.name} `;
    const next = before + insert + after;
    setText(next);
    setCaret(before.length + insert.length);
    setMentions((m) => (m.some((x) => x.id === u.id) ? m : [...m, { id: u.id, name: u.name }]));
    inputRef.current?.focus();
  };

  // --- Fayllar (2.11.3, manba 2.6) ---
  const maxBytes = uploadLimit(p.maxUploadBytes, target);
  const addFiles = (list: readonly File[]) => {
    let room = MAX_FILES - files.length;
    for (const f of list) {
      const rejection = room <= 0 ? 'tooMany' : checkFile(f, { maxBytes, target });
      if (rejection) {
        toast.error(
          t(`file.reject.${rejection}`, {
            name: f.name,
            max: formatBytes(maxBytes, locale),
            count: MAX_FILES,
          }),
        );
        continue;
      }
      room--;
      const localId = uuid();
      setFiles((cur) => [...cur, { localId, name: f.name, size: f.size, status: 'uploading' }]);
      upload.mutate(f, {
        onSuccess: (up) =>
          setFiles((cur) =>
            cur.map((a) => (a.localId === localId ? { ...a, status: 'done', file: up } : a)),
          ),
        onError: (e) =>
          setFiles((cur) =>
            cur.map((a) =>
              a.localId === localId ? { ...a, status: 'error', error: errorMessage(e) } : a,
            ),
          ),
      });
    }
  };

  const onFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    addFiles([...(e.target.files ?? [])]);
    e.target.value = '';
  };
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const list = [...e.clipboardData.files];
    if (!list.length) return;
    e.preventDefault();
    addFiles(list);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    addFiles([...e.dataTransfer.files]);
  };

  // --- Yuborish (manba 2.4) ---
  const uploading = files.some((f) => f.status === 'uploading');
  const trimmed = text.trim();
  const canSend =
    !uploading && (!!trimmed || doneFiles.length > 0) && (mode !== 'MESSAGE' || !!target);

  const submit = () => {
    if (!canSend) return;
    p.onSend({
      mode,
      text: trimmed,
      target,
      files: doneFiles,
      mentions: mode === 'MESSAGE' ? [] : collectMentions(text, mentions),
      templateId,
      replyTo: p.replyTo,
    });
    skipSave.current = true;
    setText('');
    setCaret(0);
    setFiles([]);
    setMentions([]);
    setTemplateId(null);
    p.onReplyChange(null);
    clearLocalDraft(p.clientId);
    cancelDraft();
    p.setTyping(false);
  };

  const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const v = e.target.value;
    setText(v);
    setCaret(e.target.selectionStart ?? v.length);
    if (templateId && !v.trim()) setTemplateId(null);
    if (mode === 'MESSAGE') p.setTyping(!!v);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (popupKind && popupCount > 0) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const d = e.key === 'ArrowDown' ? 1 : -1;
        setPopup({ kind: popupKind, active: (active + d + popupCount) % popupCount });
        return;
      }
      // «/» rejimida Enter tanlangan shablonni qo'yadi, yubormaydi (manba 2.4).
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (popupKind === 'quick') pickQuick(active);
        else pickMention(active);
        return;
      }
    }
    if (popupKind === 'quick' && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const placeholder =
    mode === 'MESSAGE'
      ? t('placeholder.message')
      : t(`placeholder.${mode === 'NOTE' ? 'note' : 'adminNote'}`);
  const sendLabel =
    mode !== 'MESSAGE'
      ? t('send.note')
      : target
        ? t('send.to', { channel: t(`channel.${target.channel}`, target.channel) })
        : t('send.message');

  return (
    <div
      className="chat-composer"
      data-mode={mode}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      {mode === 'MESSAGE' && (
        <div className="chat-target">
          {compose.targets.length === 0 ? (
            <p>{t('target.none')}</p>
          ) : (
            <>
              {target && (
                <p>
                  {t('target.goesTo', {
                    channel: t(`channel.${target.channel}`, target.channel),
                    address: target.address,
                  })}
                  {target.isNewChat && ` · ${t('target.newChat')}`}
                </p>
              )}
              {compose.targets.length > 1 && (
                <Select
                  aria-label={t('target.label')}
                  value={targetKey ?? ''}
                  onChange={(e) => setTargetKey(e.target.value)}
                  options={compose.targets.map((x) => ({
                    value: x.key,
                    label: `${t(`channel.${x.channel}`, x.channel)} · ${x.accountName} → ${x.address}`,
                  }))}
                />
              )}
              {target?.window.state === 'CLOSED' && (
                <Banner tone="warning">{t('target.windowClosed')}</Banner>
              )}
            </>
          )}
        </div>
      )}
      {mode !== 'MESSAGE' && (
        <p className="chat-note-label">
          🔒 {t(mode === 'NOTE' ? 'note.label' : 'note.adminLabel')}
        </p>
      )}

      {p.replyTo && (
        <div className="chat-reply">
          <span>
            ↩ {p.replyTo.authorLabel}
            {p.replyTo.authorLabel && ': '}
            {p.replyTo.text ?? t('reply.noText')}
          </span>
          <Button
            variant="ghost"
            aria-label={t('reply.cancel')}
            onClick={() => p.onReplyChange(null)}
          >
            ✕
          </Button>
        </div>
      )}

      {files.length > 0 && (
        <ul className="chat-attachments" aria-label={t('file.list')}>
          {files.map((a) => (
            <li key={a.localId}>
              {a.status === 'done' && a.file?.previewUrl && (
                <img className="chat-thumb" src={a.file.previewUrl} alt={a.name} />
              )}
              <span>
                {a.name} · {formatBytes(a.size, locale)}
              </span>
              {a.status === 'uploading' && (
                <Spinner size="sm" label={t('file.uploading', { name: a.name })} />
              )}
              {a.status === 'error' && <span role="alert">{a.error}</span>}
              <Button
                variant="ghost"
                aria-label={t('file.remove', { name: a.name })}
                onClick={() => setFiles((cur) => cur.filter((x) => x.localId !== a.localId))}
              >
                ✕
              </Button>
            </li>
          ))}
        </ul>
      )}

      {popupKind && (
        <ul
          className="chat-popup"
          role="listbox"
          aria-label={t(popupKind === 'quick' ? 'quickReply.list' : 'mention.list')}
        >
          {popupKind === 'quick' && quick.isPending && (
            <li>
              <Spinner size="sm" />
            </li>
          )}
          {popupCount === 0 && !(popupKind === 'quick' && quick.isPending) && (
            <li>{t(popupKind === 'quick' ? 'quickReply.empty' : 'mention.empty')}</li>
          )}
          {popupKind === 'quick' &&
            quickItems.map((x, i) => (
              <li
                key={x.id}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pickQuick(i);
                }}
              >
                /{x.command} — {x.name}
              </li>
            ))}
          {popupKind === 'mention' &&
            mentionItems.map((u, i) => (
              <li
                key={u.id}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pickMention(i);
                }}
              >
                @{u.name}
              </li>
            ))}
        </ul>
      )}

      <Textarea
        ref={inputRef}
        className="chat-input"
        aria-label={t('input')}
        placeholder={placeholder}
        value={text}
        rows={2}
        onChange={onChange}
        onKeyDown={onKeyDown}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
        onPaste={onPaste}
      />

      <div className="chat-toolbar">
        <div role="group" aria-label={t('mode.label')} className="chat-modes">
          <Button aria-pressed={mode === 'MESSAGE'} onClick={() => setMode('MESSAGE')}>
            {t('mode.MESSAGE')}
          </Button>
          <Button aria-pressed={mode === 'NOTE'} onClick={() => setMode('NOTE')}>
            🔒 {t('mode.NOTE')}
          </Button>
          {canAdminNotes && (
            <Button aria-pressed={mode === 'ADMIN_NOTE'} onClick={() => setMode('ADMIN_NOTE')}>
              🔒 {t('mode.ADMIN_NOTE')}
            </Button>
          )}
        </div>
        <Button
          variant="ghost"
          aria-label={t('file.attach')}
          onClick={() => fileRef.current?.click()}
        >
          📎
        </Button>
        <Input
          ref={fileRef}
          type="file"
          multiple
          hidden
          aria-label={t('file.input')}
          onChange={onFileInput}
        />
        <Button
          variant="ghost"
          aria-label={t('quickReply.open')}
          onClick={() => {
            setText('/');
            setCaret(1);
            setDismissed(null);
            inputRef.current?.focus();
          }}
        >
          /
        </Button>
        <Button variant="primary" disabled={!canSend} onClick={submit}>
          {sendLabel}
        </Button>
      </div>
    </div>
  );
}
