import type { Segment } from '@azauto/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { errorMessage, isApiError, type ApiError } from '@/api/errors';
import { useCustomFieldsQuery, type CustomField } from '@/app/bootQueries';
import { keepRouteOnNextSegmentSwitch } from '@/app/guards/keepRoute';
import { useSegmentSwitch } from '@/app/segmentStore';
import { useDocumentTitleOverride } from '@/app/useDocumentMeta';
import { usePermission } from '@/auth/usePermission';
import { useIsMobile } from '@/lib/useIsMobile';
import { registerRealtimeHandlers } from '@/realtime/registry';
import {
  Banner,
  Button,
  EmptyState,
  ErrorState,
  Tabs,
  toast,
  usePresence,
  type TabItem,
} from '@/ui';
import { ClientsIcon } from '../icons';
import { channelIcon } from '../iconUtils';
import { formatPhone } from '../list/format';
import type { ClientCard as ClientCardData } from '../types';
import { ConflictDialog, PendingChangesBanner, SaveStatus } from './components/AutosaveUi';
import { CardSkeleton } from './components/CardSkeleton';
import { ComplaintsTab } from './components/ComplaintsTab';
import { DealBlock } from './components/DealBlock';
import { ExtraTab } from './components/ExtraTab';
import { HistoryTab } from './components/HistoryTab';
import { MainTab } from './components/MainTab';
import { PurchasesTab } from './components/PurchasesTab';
import { ProductRequestDialog, RequestsTab } from './components/RequestsTab';
import { ShopTab } from './components/ShopTab';
import { VehiclesTab } from './components/VehiclesTab';
import { useCardFormat } from './format';
import {
  isClientId,
  refetchClientCard,
  useCardWhereabouts,
  useClientCardQuery,
  useStarMutation,
} from './queries';
import { serverFieldErrors } from './serverErrors';
import { cardTabPath, opensChat, type CardTab } from './tabs';
import { useHasClientCardSlot } from './slotRegistry';
import { ClientCardSlot } from './slots';
import type { ClientFormValues } from './types';
import { CLIENT_ENTITY, useClientForm, visibleCustomFields } from './useClientForm';
import { usePendingChanges } from './usePendingChanges';
import './card.css';

export type ClientCardProps = {
  clientId: string;
  /** Modal/panel rejimida yopish (F.8.3 «modal-route»); sahifada berilmaydi. */
  onClose?: () => void;
  /** Sahifa rejimida tab URL'dan (`/clients/:id/:tab?`); berilmasa — mahalliy holat (oyna). */
  tab?: CardTab;
  onTabChange?: (tab: CardTab) => void;
};

type TabValue = CardTab;
type Gone = { reason: 'moved' | 'trashed'; to?: Segment };

const LIST_PATH = '/clients';
const NO_DEFS: readonly CustomField[] = [];

function show(value: unknown, t: (k: string) => string): string {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) return value.map((v) => show(v, t)).join(', ');
  if (typeof value === 'boolean') return value ? t('common:yes') : t('common:no');
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return JSON.stringify(value);
}

/** Holat sahifasi: topilmadi / ruxsat yo'q / boshqa bo'lim / ko'chirildi (F.8.3, F.9.5.3). */
function CardState({ title, action }: { title: string; action?: ReactNode }) {
  const { t } = useTranslation('clientCard');
  return (
    <EmptyState
      title={title}
      action={
        <>
          {action}
          <Link to={LIST_PATH}>{t('state.backToList')}</Link>
        </>
      }
    />
  );
}

/** Mijoz kartasi (manba 6, F.8.3): ma'lumot yuklash, holatlar va jonli hodisalar. */
export function ClientCard({ clientId, onClose, tab, onTabChange }: ClientCardProps) {
  const { t } = useTranslation('clientCard');
  const navigate = useNavigate();
  const query = useClientCardQuery(clientId);
  const { segment, canSwitch, setSegment } = useSegmentSwitch();
  const { data: defs = NO_DEFS } = useCustomFieldsQuery();
  const [gone, setGone] = useState<Gone | null>(null);
  // «Optom bo'limida qidirish»: segment almashadi, lekin aynan shu karta ochiq qoladi (ro'yxatga qaytmaydi).
  const switchHere = (to: Segment) => {
    keepRouteOnNextSegmentSwitch();
    setSegment(to);
    // `detail` kaliti segmentsiz: eski segmentdagi 404 keshda qolmasin — yangi `X-Segment` bilan qayta so'raladi.
    if (query.isError) void query.refetch();
  };

  // F.6.2: kartaning o'zi uchun muhim hodisalar (kesh qoidalari — realtime.ts).
  useEffect(
    () =>
      registerRealtimeHandlers({
        'client.segment_moved': (p) => {
          if (p.clientId === clientId && p.to !== segment) setGone({ reason: 'moved', to: p.to });
        },
        'client.trashed': (p) => {
          if (p.clientIds.includes(clientId)) setGone({ reason: 'trashed' });
        },
        'client.restored': (p) => {
          if (p.clientIds.includes(clientId)) setGone(null);
        },
        'client.merged': (p) => {
          if (p.secondaryId !== clientId) return;
          toast.info(t('state.merged'));
          void navigate(`/clients/${p.primaryId}`, { replace: true });
        },
      }),
    [clientId, segment, navigate, t],
  );

  const onMoved = useCallback(() => {
    if (onClose) onClose();
    else void navigate(LIST_PATH);
  }, [onClose, navigate]);

  if (gone?.reason === 'trashed') return <CardState title={t('state.trashed')} />;
  if (gone?.reason === 'moved' && gone.to) {
    return <CardState title={t('state.moved', { segment: t(`segment.${gone.to}`) })} />;
  }
  // Buzuq id (`/clients/abc`) — so'rovsiz darhol «topilmadi» (B-07: chat/vazifa slotlari ham so'ramaydi).
  if (!isClientId(clientId)) {
    return <CardState title={t('state.notFound')} />;
  }
  if (query.isPending) return <CardSkeleton clientId={clientId} tab={tab} />;
  if (query.isError) {
    const e = query.error;
    if (isApiError(e) && e.status === 404) {
      return <NotFoundState clientId={clientId} error={e} onSwitch={switchHere} />;
    }
    // Eski backend buzuq id'ga 400 VALIDATION_ERROR qaytaradi: foydalanuvchi uchun bu ham «topilmadi».
    if (isApiError(e) && e.status === 400 && e.code === 'VALIDATION_ERROR') {
      return <CardState title={t('state.notFound')} />;
    }
    if (isApiError(e) && e.status === 403) return <CardState title={t('state.forbidden')} />;
    return (
      <ErrorState
        message={errorMessage(e)}
        requestId={e.requestId}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const card = query.data;
  if (card.segment !== segment) {
    // F.9.5.3: boshqa bo'lim kartasi ochilmaydi; almashtira oladigan admin uchun tugma.
    return (
      <CardState
        title={t('state.otherSegment', { segment: t(`segment.${card.segment}`) })}
        action={
          canSwitch ? (
            <Button onClick={() => switchHere(card.segment)}>
              {t('state.switchSegment', { segment: t(`segment.${card.segment}`) })}
            </Button>
          ) : undefined
        }
      />
    );
  }
  return (
    <CardView
      key={card.id}
      card={card}
      defs={visibleCustomFields(defs, card)}
      onClose={onClose}
      onMoved={onMoved}
      tab={tab}
      onTabChange={onTabChange}
    />
  );
}

/**
 * B-05: 404 karta — birlashtirilgan bo'lsa asosiy kartaga yo'naltiriladi, savatda bo'lsa shu aytiladi,
 * boshqa bo'limda topilsa o'tish tugmasi; aniqlanmasa — tugmasiz «topilmadi».
 */
function NotFoundState({
  clientId,
  error,
  onSwitch,
}: {
  clientId: string;
  error: ApiError;
  onSwitch: (to: Segment) => void;
}) {
  const { t } = useTranslation('clientCard');
  const navigate = useNavigate();
  const { search } = useLocation();
  const { segment, canSwitch } = useSegmentSwitch();
  const canTrash = usePermission('clients.trash');
  const other: Segment = segment === 'RETAIL' ? 'WHOLESALE' : 'RETAIL';
  const where = useCardWhereabouts(clientId, error, {
    canTrash,
    otherSegment: canSwitch ? other : null,
  });
  const mergedTo = where.data?.kind === 'merged' ? where.data.to : null;
  useEffect(() => {
    if (!mergedTo) return;
    toast.info(t('state.merged'));
    void navigate({ pathname: `/clients/${mergedTo}`, search }, { replace: true });
  }, [mergedTo, navigate, search, t]);

  if (where.isPending || mergedTo) return <CardSkeleton clientId={clientId} tab={undefined} bare />;
  const w = where.data ?? { kind: 'none' as const };
  if (w.kind === 'trashed') {
    return (
      <CardState
        title={t('state.inTrash')}
        action={<Link to="/clients/trash">{t('state.openTrash')}</Link>}
      />
    );
  }
  if (w.kind === 'otherSegment') {
    return (
      <CardState
        title={t('state.otherSegment', { segment: t(`segment.${w.segment}`) })}
        action={
          <Button onClick={() => onSwitch(w.segment)}>
            {t('state.switchSegment', { segment: t(`segment.${w.segment}`) })}
          </Button>
        }
      />
    );
  }
  return <CardState title={t('state.notFound')} />;
}

type CardViewProps = {
  card: ClientCardData;
  defs: readonly CustomField[];
  onClose: (() => void) | undefined;
  onMoved: () => void;
  tab: CardTab | undefined;
  onTabChange: ((tab: CardTab) => void) | undefined;
};

function CardView({ card, defs, onClose, onMoved, tab: routeTab, onTabChange }: CardViewProps) {
  const { t } = useTranslation(['clientCard', 'common']);
  const qc = useQueryClient();
  const isMobile = useIsMobile();
  const canHistory = usePermission('clients.history');
  const { form, isOwnEcho } = useClientForm(card, defs);
  const serverErrors = useMemo(() => serverFieldErrors(form.serverError), [form.serverError]);
  const pending = usePendingChanges<ClientFormValues>(CLIENT_ENTITY, card.id, form.apply);
  const star = useStarMutation(card.id);
  const fmt = useCardFormat();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [localTab, setLocalTab] = useState<TabValue>('main');
  const tab = routeTab ?? localTab;
  const setTab = onTabChange ?? setLocalTab;
  // Telefonda ichki sahifa (masalan `/cars`) havola bilan ochilsa — chat emas, ma'lumot ustuni;
  // `?open=chat` (bildirishnoma havolasi, B-11) esa har doim chatni ochadi.
  const [infoOpen, setInfoOpen] = useState(() => tab !== 'main' && !opensChat(search));
  const [requesting, setRequesting] = useState(false);
  const requestPresence = usePresence(requesting);
  const [external, setExternal] = useState(false);
  const hasSide = useHasClientCardSlot('orders');

  // F.6.2.6: boshqa xodim o'zgartirsa tahrirlanayotgan maydon ustidan yozilmaydi — faqat xabar.
  const dirtyRef = useRef(form.isDirty);
  useEffect(() => {
    dirtyRef.current = form.isDirty;
  }, [form.isDirty]);
  useEffect(
    () =>
      registerRealtimeHandlers({
        'client.updated': (p) => {
          if (p.clientId !== card.id || !dirtyRef.current || isOwnEcho(p.fields)) return;
          setExternal(true);
        },
      }),
    [card.id, isOwnEcho],
  );
  const { discardDraft } = form;
  const reload = useCallback(async () => {
    setExternal(false);
    await discardDraft();
    await refetchClientCard(qc, card.id).catch(() => undefined);
  }, [discardDraft, qc, card.id]);

  const defsById = useMemo(() => new Map(defs.map((d) => [d.id, d])), [defs]);
  const fieldLabel = (field: keyof ClientFormValues): string => {
    const f = String(field);
    if (f.startsWith('cf.')) return defsById.get(f.slice(3))?.name ?? f;
    if (f.startsWith('wp.')) return t(`shop.${f.slice(3)}`);
    return t(`field.${f === 'telegramUsername' ? 'telegram' : f === 'sourceCode' ? 'source' : f}`);
  };

  const slotProps = {
    clientId: card.id,
    segment: card.segment,
    dealId: card.activeDeal?.id ?? null,
  };
  const formProps = { form, serverErrors };
  const wholesale = card.segment === 'WHOLESALE';
  const tabs: Array<TabItem<TabValue>> = [
    { value: 'main', label: t('tab.main') },
    wholesale
      ? { value: 'shop', label: t('tab.shop') }
      : { value: 'vehicles', label: t('tab.vehicles'), badge: card.vehicles.length || undefined },
    { value: 'purchases', label: t('tab.purchases'), badge: card.counts.purchases || undefined },
    {
      value: 'complaints',
      label: t('tab.complaints'),
      badge: card.counts.openComplaints ? (
        <span className="clients-tab-attention">{card.counts.openComplaints}</span>
      ) : undefined,
    },
    {
      value: 'requests',
      label: t('tab.requests'),
      badge: card.counts.pendingRequests || undefined,
    },
  ];
  // Manba 6.9: «Tarix» faqat `clients.history` ruxsati bilan (1.14.6).
  if (canHistory) tabs.push({ value: 'history', label: t('tab.history') });
  // Kompaniya maydonlari (1.10) — alohida «Qo'shimcha» ichki sahifasi: «Mijoz» tabi yengil qolsin.
  if (defs.length > 0) {
    tabs.splice(1, 0, { value: 'extra', label: t('tab.extra') });
  }
  const available = tabs.some((i) => i.value === tab);
  const current: TabValue = available ? tab : 'main';
  // Bu mijozda yo'q tab URL'da bo'lsa (`/shop` chakana mijozda, `/history` ruxsatsiz) — asosiyga.
  useEffect(() => {
    if (routeTab && !available) {
      void navigate({ pathname: cardTabPath(card.id, 'main'), search }, { replace: true });
    }
  }, [routeTab, available, navigate, card.id, search]);

  const panel = (value: TabValue) => {
    switch (value) {
      case 'main':
        return <MainTab card={card} onMoved={onMoved} {...formProps} />;
      case 'vehicles':
        return <VehiclesTab card={card} />;
      case 'shop':
        return (
          <>
            <ShopTab card={card} {...formProps} />
            <ClientCardSlot name="shopAccount" {...slotProps} />
          </>
        );
      case 'purchases':
        return <PurchasesTab card={card} />;
      case 'complaints':
        return <ComplaintsTab clientId={card.id} />;
      case 'requests':
        return <RequestsTab card={card} />;
      case 'history':
        return <HistoryTab clientId={card.id} />;
      case 'extra':
        return <ExtraTab defs={defs} {...formProps} />;
    }
  };

  // Brauzer tabi: «<mijoz ismi> — <kompaniya>» (marshrut nomi «Mijozlar» o'rniga).
  useDocumentTitleOverride(card.name);

  const showInfo = !isMobile || infoOpen;
  const showChat = !isMobile || !infoOpen;
  const channels = [...new Set(card.identities.map((i) => i.channel))];

  const primaryPhone = card.phones.find((p) => p.isPrimary) ?? card.phones[0];

  // Kimligi: ism, telefon, ID — kompyuterda chap panel tepasida, telefonda sahifa tepasida (Pipedrive/Attio).
  const head = (
    <header className="client-card__header">
      <div className="client-card__who">
        <div className="client-card__title">
          {/* Sahifaning yagona `<h1>` i — TopBar'da (RouteHandle.title); bu yerda `<h2>`. */}
          <h2>{card.name}</h2>
          <Button
            variant="ghost"
            size="sm"
            data-icon-only=""
            className="client-card__star"
            aria-pressed={card.starred}
            aria-label={card.starred ? t('star.remove') : t('star.add')}
            disabled={star.isPending}
            onClick={() =>
              star.mutate(!card.starred, {
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            <ClientsIcon name="star" />
          </Button>
          <span className="client-card__title-end">
            {isMobile && (
              <Button
                variant="ghost"
                size="sm"
                data-icon-only=""
                aria-label={infoOpen ? t('mobile.chat') : t('mobile.info')}
                aria-expanded={infoOpen}
                onClick={() => setInfoOpen((v) => !v)}
              >
                <ClientsIcon name={infoOpen ? 'chat' : 'info'} />
              </Button>
            )}
            {onClose && (
              <Button
                variant="ghost"
                size="sm"
                data-icon-only=""
                aria-label={t('common:close')}
                onClick={onClose}
              >
                <ClientsIcon name="close" />
              </Button>
            )}
          </span>
        </div>
        <div className="client-card__meta">
          {primaryPhone && (
            <span className="client-card__phone-main">{formatPhone(primaryPhone.e164)}</span>
          )}
          <span className="client-card__number">{t('header.number', { number: card.number })}</span>
          <span className="client-card__since">
            {t('header.since', { date: fmt.date(card.createdAt, 'date') })}
          </span>
          {channels.length > 0 && (
            <span className="client-card__channels" aria-hidden="true">
              {channels.map((c) => (
                <span key={c} className="client-card__channel" title={t(`channel.${c}`)}>
                  <ClientsIcon name={channelIcon(c)} size="sm" />
                </span>
              ))}
            </span>
          )}
        </div>
      </div>
      <div className="client-card__header-actions">
        <Button variant="secondary" size="sm" onClick={() => setRequesting(true)}>
          <ClientsIcon name="search" />
          {t('request.short')}
        </Button>
        <ClientCardSlot name="telephony" {...slotProps} />
        <ClientCardSlot name="headerActions" {...slotProps} />
        <ClientCardSlot name="presence" {...slotProps} />
        <SaveStatus status={form.status} serverError={form.serverError} onRetry={form.flush} />
      </div>
    </header>
  );

  return (
    <article
      className="client-card"
      aria-label={card.name}
      data-layout="full"
      // Telefonda chat ko'rinadi: pastki tab panel yashiriladi — yozish paneli ekran pastida to'liq.
      data-hide-tabbar={isMobile && showChat ? '' : undefined}
    >
      {isMobile && head}

      {(pending.fields || (external && form.isDirty) || form.conflicts.length > 0) && (
        <div className="client-card__banners">
          {pending.fields && (
            <PendingChangesBanner onApply={pending.apply} onDiscard={pending.discard} />
          )}
          {external && form.isDirty && (
            <Banner
              tone="warning"
              action={{ label: t('external.reload'), onClick: () => void reload() }}
              onClose={() => setExternal(false)}
            >
              {t('external.message')}
            </Banner>
          )}
          <ConflictDialog<ClientFormValues>
            conflicts={form.conflicts}
            label={fieldLabel}
            format={(f, v) =>
              show(f === 'phones' && Array.isArray(v) ? v.map((p) => formatPhone(String(p))) : v, t)
            }
            onResolve={form.resolveConflict}
          />
        </div>
      )}

      <div className="client-card__body" data-side={hasSide || undefined}>
        {showInfo && (
          <div className="client-card__info">
            {!isMobile && head}
            <div className="client-card__info-scroll ui-reveal">
              <DealBlock card={card} />
              {/* «Keyingi qadam» — eng yaqin vazifa, maydonlar ustida (kompyuterda). */}
              {!isMobile && <ClientCardSlot name="tasks" {...slotProps} />}
              <Tabs items={tabs} value={current} onChange={setTab} label={t('tab.label')}>
                {/* Tab almashganda mazmun yumshoq paydo bo'ladi (kalit — yangi mount). */}
                <div key={current} className="client-card__tab-fade">
                  {panel(current)}
                </div>
              </Tabs>
              <ClientCardSlot name="automation" {...slotProps} />
            </div>
          </div>
        )}
        {showChat && (
          <div className="client-card__center">
            {isMobile && <ClientCardSlot name="tasks" {...slotProps} />}
            <ClientCardSlot name="chat" {...slotProps} />
          </div>
        )}
        {!isMobile && hasSide && (
          <aside className="client-card__side">
            <ClientCardSlot name="orders" {...slotProps} />
          </aside>
        )}
      </div>

      {requestPresence.mounted && (
        <ProductRequestDialog open={requesting} card={card} onClose={() => setRequesting(false)} />
      )}
    </article>
  );
}
