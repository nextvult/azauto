import type { ComposeMode } from '@azauto/shared';
import {
  createElement,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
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
import { Button, Input, Menu, Spinner, Textarea, toast } from '@/ui';
import { channelIcon } from '../../iconNames';
import { Icon, type IconName } from '../../icons';
import { clearLocalDraft, getLocalDraft, setLocalDraft, type ReplyRef } from '../draftStore';
import { useChatComposerTools } from '../slots';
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

/** Yozish rejimlari tugmalari (manba 2.4): ikonka tor joyda yorliq o'rnini bosadi (C-03). */
const MODES: ReadonlyArray<{ mode: ComposeMode; icon: IconName }> = [
  { mode: 'MESSAGE', icon: 'chat' },
  { mode: 'NOTE', icon: 'lock' },
  { mode: 'ADMIN_NOTE', icon: 'shield' },
];

/**
 * Rejimlar guruhi sig'masa ixcham (faqat ikonka) ko'rinish (C-03). Chegara tilga va panel kengligiga
 * bog'liq, shuning uchun o'lchab topiladi: to'liq yorliqlar toshsa kerakli kenglik eslab qolinadi va
 * panel shunchalik kengaygandagina to'liq ko'rinishga qaytiladi (sakrab-qaytish bo'lmaydi).
 */
function useCompactModes(key: string) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const modesRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const state = useRef({ compact: false, need: 0, key });
  useLayoutEffect(() => {
    const tb = toolbarRef.current;
    const g = modesRef.current;
    if (!tb || !g) return;
    const set = (v: boolean) => {
      state.current.compact = v;
      setCompact(v);
    };
    // Til yoki rejimlar soni o'zgardi: avvalgi o'lchov eskirgan — to'liq ko'rinishdan qayta o'lchanadi.
    if (state.current.key !== key) {
      const was = state.current.compact;
      state.current = { compact: false, need: 0, key };
      if (was) {
        setCompact(false);
        return;
      }
    }
    const check = () => {
      const s = state.current;
      if (!s.compact) {
        const over = g.scrollWidth - g.clientWidth;
        if (over > 1) {
          s.need = tb.clientWidth + over;
          set(true);
        }
      } else if (s.need && tb.clientWidth >= s.need) set(false);
    };
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(tb);
    return () => ro.disconnect();
  }, [key, compact]);
  return { toolbarRef, modesRef, compact };
}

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
  // 9-modul AI tugmalari ✨ 📝 🔎 (2.15.1): faqat `compose.ai.available` bo'lsa (slot, `slots.ts`).
  const AiTools = useChatComposerTools();
  const modeOptions = MODES.filter((m) => m.mode !== 'ADMIN_NOTE' || canAdminNotes);
  const { toolbarRef, modesRef, compact } = useCompactModes(`${locale}:${modeOptions.length}`);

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
  // «/» va «@» ro'yxatlari faqat maydon fokusda bo'lsa: «/» bilan boshlangan qoralama tiklanganda
  // ro'yxat chat ochilishi bilan (fokussiz) ochilib qolardi.
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { schedule: scheduleDraft, cancel: cancelDraft } = useDraftSaver(p.clientId);
  const upload = useUploadFile(p.clientId);
  const render = useRenderQuickReply(p.clientId);

  const target =
    mode === 'MESSAGE' ? (compose.targets.find((x) => x.key === targetKey) ?? null) : null;

  // --- Qoralama: xotiradagi nusxa darhol, server 1 s dan keyin (2.13.2) ---
  // Oxirgi saqlangan (yoki saqlashga qo'yilgan) qoralama izi: o'zgarmagan qiymat qayta yuborilmaydi
  // (dev StrictMode'da effekt ikki marta ishlaydi).
  const savedSig = useRef<string | null>(null);
  const skipSave = useRef(false);
  const doneFiles = files.filter((f) => f.status === 'done' && f.file).map((f) => f.file!);
  const doneIds = doneFiles.map((f) => f.id).join(',');
  useEffect(() => {
    const draft = {
      mode,
      text,
      replyToId: p.replyTo?.id ?? null,
      fileIds: doneIds ? doneIds.split(',') : [],
      targetKey,
    };
    const sig = JSON.stringify(draft);
    if (savedSig.current === null) {
      savedSig.current = sig;
      return;
    }
    if (skipSave.current) {
      skipSave.current = false;
      savedSig.current = sig;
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
    if (sig === savedSig.current) return;
    savedSig.current = sig;
    scheduleDraft(draft);
    // `doneFiles` — `doneIds` bilan ifodalangan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, text, targetKey, p.replyTo, doneIds, mentions, templateId, p.clientId, scheduleDraft]);

  // Tiklangan qoralamada kursor matn oxirida turadi (textarea `value` bilan boshida qoladi).
  useEffect(() => {
    const el = inputRef.current;
    if (el) el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  // Pufak menyusidan «Javob berish» tanlanganda darhol yozish mumkin bo'lsin: fokus maydonga
  // (menyu yopilgach u yo'qolib, `body`da qolardi). Ochilishda tiklangan iqtibos fokus olmaydi.
  const replyId = p.replyTo?.id ?? null;
  const prevReplyId = useRef(replyId);
  useEffect(() => {
    if (replyId && replyId !== prevReplyId.current) inputRef.current?.focus();
    prevReplyId.current = replyId;
  }, [replyId]);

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
  const quickOpen = focused && qrQuery !== null && dismissed !== text;
  const mentionOpen = focused && !quickOpen && mention !== null && canStaff && dismissed !== text;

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

  // Ism-familiya yozilganda mos xodim qolmasa ro'yxat yopiladi (bo'sh «@» da — «xodim yo'q» yozuvi).
  const mentionVisible =
    mentionOpen && (mentionItems.length > 0 || mentionQ === '' || staff.isPending);
  const popupKind = quickOpen ? 'quick' : mentionVisible ? 'mention' : null;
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
    setDismissed(next);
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
      // `mutateAsync`: `mutate(…, { onSuccess })` chaqiruv callback'lari faqat OXIRGI chaqiruvda
      // ishlaydi (TanStack Query) — bir nechta fayl tanlansa, oldingilari «yuklanmoqda»da qolib,
      // yuborish tugmasi abadiy bloklanardi.
      upload
        .mutateAsync(f)
        .then((up) =>
          setFiles((cur) =>
            cur.map((a) => (a.localId === localId ? { ...a, status: 'done', file: up } : a)),
          ),
        )
        .catch((e: unknown) =>
          setFiles((cur) =>
            cur.map((a) =>
              a.localId === localId ? { ...a, status: 'error', error: errorMessage(e) } : a,
            ),
          ),
        );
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

  // AI taklifi (✨) maydonga qo'yiladi — yuborilmaydi (2.15.1).
  const setTextFromAi = (v: string) => {
    setText(v);
    setCaret(v.length);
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
  const sendLabel = mode !== 'MESSAGE' ? t('send.note') : t('send.message');
  const targetTitle = target
    ? `${t(`channel.${target.channel}`, target.channel)} → ${target.address}`
    : '';
  const sendTitle = mode === 'MESSAGE' && target ? targetTitle : undefined;

  // Maket 03 `sh-yozish`: tepada bitta kontekst chizig'i (qayerga ketadi / javob), pastda ramkali
  // maydon — ichida matn va asboblar qatori (fayl, «/», rejim, yuborish).
  return (
    <div
      className="chat-composer"
      data-mode={mode}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      {mode === 'MESSAGE' &&
        (compose.targets.length === 0 ? (
          <p className="chat-context">
            <Icon name="alert" />
            <span>{t('target.none')}</span>
          </p>
        ) : target?.window.state === 'CLOSED' ? (
          <p className="chat-context" role="status">
            <Icon name="alert" />
            <span>
              <b>{t(`channel.${target.channel}`, target.channel)}:</b> {t('target.windowClosed')}
            </span>
          </p>
        ) : null)}

      {p.replyTo && (
        <div className="chat-reply">
          <Icon name="reply" />
          <span>
            {p.replyTo.authorLabel}
            {p.replyTo.authorLabel && ': '}
            {p.replyTo.text ?? t('reply.noText')}
          </span>
          <Button
            variant="ghost"
            size="sm"
            data-icon-only
            aria-label={t('reply.cancel')}
            onClick={() => p.onReplyChange(null)}
          >
            <Icon name="close" />
          </Button>
        </div>
      )}

      <div className="chat-box">
        {popupKind && (
          <div className="chat-popup">
            <p className="chat-popup-head" aria-hidden>
              {t(popupKind === 'quick' ? 'quickReply.list' : 'mention.list')}
            </p>
            <ul
              className="chat-popup-list"
              role="listbox"
              aria-label={t(popupKind === 'quick' ? 'quickReply.list' : 'mention.list')}
            >
              {popupKind === 'quick' && quick.isPending && (
                <li>
                  <Spinner size="sm" />
                </li>
              )}
              {popupCount === 0 && !(popupKind === 'quick' && quick.isPending) && (
                <li className="chat-popup-empty">
                  {t(popupKind === 'quick' ? 'quickReply.empty' : 'mention.empty')}
                </li>
              )}
              {popupKind === 'quick' &&
                quickItems.map((x, i) => (
                  <li
                    key={x.id}
                    role="option"
                    aria-selected={i === active}
                    aria-label={`/${x.command} ${x.name}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pickQuick(i);
                    }}
                  >
                    <code>/{x.command}</code>
                    <span>{x.name}</span>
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
          </div>
        )}

        {mode !== 'MESSAGE' && (
          <p className="chat-note-label">
            <Icon name="lock" />
            {t(mode === 'NOTE' ? 'note.label' : 'note.adminLabel')}
          </p>
        )}

        {files.length > 0 && (
          <ul className="chat-attachments" aria-label={t('file.list')}>
            {files.map((a) => (
              <li key={a.localId} data-status={a.status}>
                {a.status === 'done' && a.file?.previewUrl ? (
                  <img className="chat-thumb" src={a.file.previewUrl} alt={a.name} />
                ) : (
                  <Icon name="file" />
                )}
                <span className="chat-attachment-name">
                  {a.name} · {formatBytes(a.size, locale)}
                </span>
                {a.status === 'uploading' && (
                  <Spinner size="sm" label={t('file.uploading', { name: a.name })} />
                )}
                {a.status === 'error' && <span role="alert">{a.error}</span>}
                <Button
                  variant="ghost"
                  size="sm"
                  data-icon-only
                  aria-label={t('file.remove', { name: a.name })}
                  onClick={() => setFiles((cur) => cur.filter((x) => x.localId !== a.localId))}
                >
                  <Icon name="close" />
                </Button>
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
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
          onPaste={onPaste}
        />

        <div ref={toolbarRef} className="chat-toolbar" data-compact={compact || undefined}>
          {mode === 'MESSAGE' && compose.targets.length > 0 && (
            <>
              <span className="chat-target-menu" title={targetTitle || undefined}>
                <Menu
                  label={target ? t('target.pick', { target: targetTitle }) : t('target.label')}
                  trigger={
                    <>
                      <Icon name={channelIcon(target?.channel)} />
                      <span className="chat-target-name">
                        {target
                          ? t(`channel.${target.channel}`, target.channel)
                          : t('target.label')}
                      </span>
                      <Icon name="chevronDown" className="chat-target-chev" />
                    </>
                  }
                  items={compose.targets.map((x) => ({
                    key: x.key,
                    checked: x.key === target?.key,
                    group: t('target.group'),
                    icon: <Icon name={channelIcon(x.channel)} />,
                    label: (
                      <span>
                        {t(`channel.${x.channel}`, x.channel)} · {x.accountName} → {x.address}
                        {x.isNewChat && ` · ${t('target.newChat')}`}
                      </span>
                    ),
                    onSelect: () => setTargetKey(x.key),
                  }))}
                />
              </span>
              <span className="chat-divider" aria-hidden />
            </>
          )}
          <Button
            variant="ghost"
            size="sm"
            data-icon-only
            aria-label={t('file.attach')}
            title={t('file.attach')}
            onClick={() => fileRef.current?.click()}
          >
            <Icon name="attach" />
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
            size="sm"
            data-icon-only
            className="chat-slash"
            aria-label={t('quickReply.open')}
            title={t('quickReply.open')}
            data-active={popupKind === 'quick' || undefined}
            onClick={() => {
              setText('/');
              setCaret(1);
              setDismissed(null);
              inputRef.current?.focus();
            }}
          >
            /
          </Button>
          {AiTools &&
            compose.ai.available &&
            mode === 'MESSAGE' &&
            createElement(AiTools, {
              clientId: p.clientId,
              targetKey: target?.key ?? null,
              text,
              onText: setTextFromAi,
            })}
          {/* Sig'masa (C-03) yorliqlar yashirinadi va faqat ikonka qoladi: matn ekran o'quvchi va
              testlar uchun nom bo'lib qoladi, `title` sichqoncha ostida ko'rsatadi. */}
          <div ref={modesRef} role="group" aria-label={t('mode.label')} className="chat-modes">
            {modeOptions.map((m) => (
              <button
                key={m.mode}
                type="button"
                aria-pressed={mode === m.mode}
                className="chat-mode"
                data-mode={m.mode}
                title={t(`mode.${m.mode}`)}
                onClick={() => setMode(m.mode)}
              >
                <Icon name={m.icon} />
                <span className="chat-mode-text">{t(`mode.${m.mode}`)}</span>
              </button>
            ))}
          </div>
          <Button
            variant="primary"
            size="sm"
            className="chat-send"
            title={sendTitle}
            disabled={!canSend}
            onClick={submit}
          >
            <Icon name="send" />
            <span className="chat-send-label">{sendLabel}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
