import { observeElementRect, useVirtualizer, type Virtualizer } from '@tanstack/react-virtual';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { formatDate } from '@/lib/format';
import { Button, EmptyState, ErrorState, toast } from '@/ui';
import { Icon } from '../../icons';
import { flattenMessages } from '../messageCache';
import { useMessages } from '../queries';
import type { ChatMessage } from '../types';
import { buildRows, dayKey, type Row } from '../utils';
import { ChatHistorySkeleton } from './ChatSkeleton';
import { MessageBubble, type BubbleActions } from './MessageBubble';

// Chat tarixi (2.6.2, manba 2.2, F.5.4, F.14.2): virtual ro'yxat, eng yangisi pastda.
// - Yuqoriga aylantirganda (yoki «Eski xabarlar») eski sahifa; aylantirish joyi sakramaydi.
// - Pastda turgan bo'lsa yangi xabarda avtomatik pastga, aks holda «↓ Yangi xabarlar (N)».

/** Pastdan shuncha px ichida bo'lsa «pastda» hisoblanadi. */
const BOTTOM_PX = 80;
/** Tepaga shuncha px qolganda eski sahifa yuklanadi. */
const TOP_PX = 300;
/** Element o'lchami 0 bo'lsa (yashirin, test muhiti) — ko'rinadigan oyna shu deb olinadi. */
const FALLBACK_RECT = { width: 800, height: 4000 };

type Props = Omit<BubbleActions, 'onJumpTo'> & {
  clientId: string;
  /** Chat ochilgandagi qiymat (o'qilmagan chizig'i, 2.5.5). */
  lastReadAt: string | null;
  myUserId: string | undefined;
  timeZone: string;
  locale: string;
  uncertainMs: number;
  /** Yangi kiruvchi xabar keldi (o'qildi belgisi uchun). */
  onNewInbound: () => void;
};

/** Yangi xabar kirish animatsiyasi belgisi turadigan vaqt (conversations.css `cv-msg-in`). */
const ENTER_MS = 600;
/** Bir yo'la shundan ko'p xabar qo'shilsa (qayta ulanish, sinxron) animatsiya yo'q. */
const ENTER_MAX = 3;
const NONE: ReadonlySet<string> = new Set();

const isMine = (m: ChatMessage, me: string | undefined) =>
  !!m.local || (m.authorType === 'USER' && !!me && m.author?.id === me);

export function MessageList(p: Props) {
  const { t } = useTranslation('chat');
  const q = useMessages(p.clientId);
  const messages = useMemo(() => flattenMessages(q.data), [q.data]);
  const rows = useMemo(
    () => buildRows(messages, p.timeZone, p.lastReadAt),
    [messages, p.timeZone, p.lastReadAt],
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [newCount, setNewCount] = useState(0);
  const [highlight, setHighlight] = useState<string | null>(null);
  // Pastdan kirib keladigan yangi xabarlar (qator kaliti). Tarix (birinchi ochilish, eski sahifa) — yo'q.
  const [entering, setEntering] = useState<ReadonlySet<string>>(NONE);
  useEffect(() => {
    if (entering.size === 0) return;
    const timer = setTimeout(() => setEntering(NONE), ENTER_MS);
    return () => clearTimeout(timer);
  }, [entering]);

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual: memo'lanmaydigan hook (rasmiy naqsh).
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (rows[i]?.kind === 'message' ? 72 : 32),
    getItemKey: (i) => rows[i]?.key ?? i,
    overscan: 8,
    observeElementRect: (inst: Virtualizer<HTMLDivElement, Element>, cb) =>
      observeElementRect(inst, (r) => cb(r.height > 0 ? r : FALLBACK_RECT)),
  });

  const scrollToBottom = useCallback(() => {
    if (rows.length) virtualizer.scrollToIndex(rows.length - 1, { align: 'end' });
    atBottom.current = true;
    setNewCount(0);
  }, [rows.length, virtualizer]);

  // Aylantirish holatini saqlash: oldingi birinchi/oxirgi xabar va umumiy balandlik.
  const prev = useRef<{ first?: string; last?: string; total: number; ready: boolean }>({
    total: 0,
    ready: false,
  });
  const rowsRef = useRef<HTMLDivElement>(null);
  /**
   * Yakor (F.5.4): ko'rinadigan oyna tepasidagi qator kaliti va oyna tepasining shu qator boshidan
   * siljishi. Eski sahifa tepaga qo'shilganda shu qator joyiga qaytariladi. Umumiy balandlik farqi
   * yetarli emas: yangi qatorlar taxminiy o'lchamda, «Eski xabarlar» tugmasi esa oxirgi sahifada
   * yo'qoladi — ikkalasi ham ko'rinib turgan xabarni siljitardi.
   */
  const anchor = useRef<{ key: string; offset: number } | null>(null);
  const rowsTop = useCallback((el: HTMLElement) => {
    const r = rowsRef.current;
    return r ? r.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop : 0;
  }, []);
  const captureAnchor = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const top = el.scrollTop - rowsTop(el);
    // `getVirtualItems()` emas: React `onScroll` virtualizer'ning o'z `scroll` tinglovchisidan
    // oldin ishlaydi, ya'ni katta sakrashda u hali ESKI joydagi qatorlarni beradi va yakor
    // o'lchanmagan (taxminiy) qatorlar orqali hisoblanib, xabar o'nlab px siljirdi.
    // Faqat xabar qatori: sana ajratkichining kaliti (`day:…`) eski sahifa shu kunniki bo'lsa
    // eng tepaga ko'chadi — unga yakorlansa, ko'rinib turgan xabar butun sahifaga pastga ketardi.
    const first = virtualizer.measurementsCache.find(
      (v) => v.end > top && rows[v.index]?.kind === 'message',
    );
    anchor.current = first ? { key: String(first.key), offset: top - first.start } : null;
  }, [virtualizer, rowsTop, rows]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const first = messages[0];
    const last = messages.at(-1);
    const total = virtualizer.getTotalSize();
    const before = prev.current;
    if (!before.ready) {
      if (messages.length) {
        scrollToBottom();
        prev.current = { first: first?.id, last: last?.id, total, ready: true };
      }
      return;
    }
    // Tepaga eski sahifa qo'shildi: ko'rinib turgan xabar joyida qoladi (F.5.4).
    if (first && before.first && first.id !== before.first && el) {
      const stillThere = messages.some((m) => m.id === before.first);
      const a = anchor.current;
      const idx = a ? rows.findIndex((r) => r.key === a.key) : -1;
      const item = idx >= 0 ? virtualizer.measurementsCache[idx] : undefined;
      if (a && item) el.scrollTop = rowsTop(el) + item.start + a.offset;
      else if (stillThere) el.scrollTop += total - before.total;
      // Virtualizer o'z joyini `scroll` hodisasidan biladi (keyingi kadrda). Ungacha eski joyni
      // (sahifa tepasi) bilib turadi va shu kadrda o'lchangan yangi qatorlarni «pastda» deb
      // hisoblab, ularning taxmin↔haqiqiy farqini to'g'irlamaydi — ko'rinib turgan xabar
      // shuncha px siljirdi. Shuning uchun yangi joy darhol aytiladi.
      virtualizer.scrollOffset = el.scrollTop;
    }
    // Pastga yangi xabar(lar) qo'shildi.
    if (last && last.id !== before.last) {
      const startIdx = before.last ? messages.findIndex((m) => m.id === before.last) + 1 : 0;
      const added = messages.slice(Math.max(0, startIdx));
      if (added.some((m) => m.direction === 'IN')) p.onNewInbound();
      // O'zimiz yuborganimizning server nusxasi optimistic xabar o'rniga keladi — qayta kirmaydi.
      const fresh = added.filter((m) => m.local || !isMine(m, p.myUserId));
      if (fresh.length > 0 && added.length <= ENTER_MAX)
        setEntering(
          new Set(fresh.map((m) => (m.local ? `local:${m.local.clientMessageId}` : m.id))),
        );
      if (atBottom.current || added.some((m) => isMine(m, p.myUserId))) scrollToBottom();
      else setNewCount((n) => n + added.length);
    }
    prev.current = { first: first?.id, last: last?.id, total, ready: true };
  }, [messages, rows, virtualizer, scrollToBottom, rowsTop, p]);
  // Effektlar «yo'qolib-qaytsa» (StrictMode'ning ikki marta ulashi, `Activity`/`Suspense`) virtualizer
  // scroll elementini qayta ulaydi va o'zi bilgan eski joyga (`scrollOffset`, ko'pincha 0) yozadi —
  // chat tepada ochilib, 0 da darhol eski sahifa yuklanardi (C-01). Shu tozalash bilan qaytishda
  // yuqoridagi effekt (u virtualizer'nikidan keyin ishlaydi) birinchi ochilishdagidek pastga tushiradi.
  useLayoutEffect(
    () => () => {
      prev.current.ready = false;
    },
    [],
  );

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  const loadOlder = useCallback(() => {
    if (!hasNextPage || isFetchingNextPage) return;
    captureAnchor();
    fetchNextPage().catch(() => undefined);
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, captureAnchor]);

  useEffect(() => {
    if (q.isFetchNextPageError && q.error) toast.error(errorMessage(q.error));
  }, [q.isFetchNextPageError, q.error]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_PX;
    if (atBottom.current && newCount) setNewCount(0);
    captureAnchor();
    if (el.scrollTop < TOP_PX) loadOlder();
  };

  // ⚠ belgisi vaqt o'tishi bilan chiqishi uchun: `QUEUED` xabar bo'lsa har 15 s qayta chizish.
  const [now, setNow] = useState(() => Date.now());
  const hasQueued = messages.some((m) => m.status === 'QUEUED');
  useEffect(() => {
    if (!hasQueued) return;
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [hasQueued]);

  const onJumpTo = useCallback(
    (id: string) => {
      const idx = rows.findIndex((r) => r.kind === 'message' && r.message.id === id);
      if (idx < 0) {
        toast.info(t('reply.notLoaded'));
        return;
      }
      virtualizer.scrollToIndex(idx, { align: 'center' });
      setHighlight(id);
      setTimeout(() => setHighlight((h) => (h === id ? null : h)), 2000);
    },
    [rows, virtualizer, t],
  );

  // Yuklanish/xato holati ham tarix o'rnini (`flex: 1`) egallaydi: aks holda yozish maydoni avval
  // tepada chizilib, tarix kelgach pastga sakrardi (jonli o'lchov: CLS 0,07).
  if (q.isPending) return <ChatHistorySkeleton label={t('loading')} />;
  if (q.isError && !q.data) {
    return (
      <div className="chat-history" data-state="error">
        <ErrorState
          message={errorMessage(q.error)}
          requestId={q.error.requestId}
          onRetry={() => void q.refetch()}
        />
      </div>
    );
  }

  const today = dayKey(new Date(now).toISOString(), p.timeZone);
  const yesterday = dayKey(new Date(now - 86_400_000).toISOString(), p.timeZone);
  const dayLabel = (r: Extract<Row, { kind: 'day' }>) =>
    r.day === today
      ? t('day.today')
      : r.day === yesterday
        ? t('day.yesterday')
        : formatDate(r.iso, { locale: p.locale, timeZone: p.timeZone, style: 'date' });

  const items = virtualizer.getVirtualItems();
  return (
    <div className="chat-history">
      <div
        ref={scrollRef}
        className="chat-scroll"
        role="log"
        aria-label={t('history')}
        onScroll={onScroll}
      >
        {hasNextPage && (
          <div className="chat-older">
            <Button variant="ghost" size="sm" loading={isFetchingNextPage} onClick={loadOlder}>
              {!isFetchingNextPage && <Icon name="up" />}
              {t('older')}
            </Button>
          </div>
        )}
        {rows.length === 0 && <EmptyState title={t('empty')} />}
        <div
          ref={rowsRef}
          role="list"
          className="chat-rows"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {items.map((vi) => {
            const r = rows[vi.index]!;
            return (
              <div
                key={vi.key}
                role="listitem"
                data-index={vi.index}
                ref={virtualizer.measureElement}
                className="chat-row"
                data-enter={entering.has(r.key) || undefined}
                style={{ transform: `translateY(${vi.start}px)` }}
              >
                {r.kind === 'day' && (
                  <p className="chat-day" role="separator">
                    {dayLabel(r)}
                  </p>
                )}
                {r.kind === 'unread' && (
                  <p className="chat-unread" role="separator">
                    {t('unreadDivider')}
                  </p>
                )}
                {r.kind === 'message' && (
                  <MessageBubble
                    message={r.message}
                    timeZone={p.timeZone}
                    locale={p.locale}
                    uncertainMs={p.uncertainMs}
                    now={now}
                    highlighted={highlight === r.message.id}
                    onReply={p.onReply}
                    onForward={p.onForward}
                    onRetry={p.onRetry}
                    onJumpTo={onJumpTo}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
      {newCount > 0 && (
        <div className="chat-new">
          <Button size="sm" onClick={scrollToBottom}>
            <Icon name="down" />
            {t('newMessages', { count: newCount })}
          </Button>
        </div>
      )}
    </div>
  );
}
