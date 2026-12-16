import { Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { onSessionEnd } from '@/auth/session';
import { Banner, Button, Spinner, Tabs, toast, VisuallyHidden } from '@/ui';
import { formatSum, formatUsd, nextOrderId, parseAmount, totalStock } from '../calc';
import {
  buildOrder,
  clearSavedDraft,
  draftTotals,
  initialDraft,
  loadSavedDraft,
  maxReachableStep,
  ORDER_STEPS,
  pickProducts,
  sameModel,
  saveDraft,
  stepDone,
  type Draft,
  type OrderStep,
  type PickedClient,
  type StepChecks,
} from '../draft';
import { IconCheck, IconChevronLeft, IconChevronRight, IconClose, IconLock } from '../icons';
import { modeSegment, useCatalog, useClientDetail, useOrderMutations, useOrders } from '../queries';
import type { Catalog, OrderMode, Product } from '../types';
import { CartTable } from './CartTable';
import { ClientBlock } from './ClientBlock';
import { OrderReview, OrderSummary } from './OrderSummary';
import { PasteListDialog } from './PasteListDialog';
import { preloadable } from './preloadable';
import { Sheet } from './Sheet';
import '../orders.css';
import '../new-order.css';
import '../wizard.css';

// 2- va 4-bosqich alohida chunk'da (CSS'i bilan, marshrut CSS byudjeti): oyna ochilishi bilan
// fonda yuklanadi, bosqichga o'tilganda tayyor bo'ladi.
const picker = preloadable(() => import('./ProductPicker').then((m) => m.ProductPicker));
const payment = preloadable(() => import('./PaymentPanel').then((m) => m.PaymentPanel));
const ProductPicker = picker.Component;
const PaymentPanel = payment.Component;

// Chiqilganda (yoki sessiya majburan tugaganda) qoralama — mijoz ma'lumoti bilan — tozalanadi.
// Bu yer faqat zaxira: modul lazy, shuning uchun asosiy tinglovchi app qatlamida bo'lishi kerak
// (F-13, hisobotda). Qayta yuklanishda ikki marta ro'yxatga olinmaydi — `Set`.
onSessionEnd(clearSavedDraft);

/** Qoralamada saqlashga arziydigan narsa bormi (mijoz, tovar yoki to'lov). */
function hasContent(drafts: Record<OrderMode, Draft> | undefined): boolean {
  return Object.values(drafts ?? {}).some(
    (d) => !!d.client || d.cart.length > 0 || Object.values(d.pay).some((v) => v.trim() !== ''),
  );
}

export type NewOrderDialogProps = {
  onClose: () => void;
  /** Saqlangach yangi buyurtma raqami bilan. */
  onSaved: (id: string) => void;
};

/**
 * «Yangi buyurtma» (maket `07-yangi-buyurtma.html`, 1240 px oyna): Dona | Optom, bosqichma-bosqich
 * (1 Mijoz → 2 Tovarlar → 3 Tarkib va ombor → 4 To'lov → 5 Tasdiq; bosqich URL'da `?step=N`),
 * o'ngda doimiy «Jami». Qoralama `sessionStorage` da — bosqichlar orasida va F5 da yo'qolmaydi.
 * Mijoz — HAQIQIY qidiruv; katalog, qoldiq, kurs — NAMUNA; saqlash lokal.
 */
export function NewOrderDialog({ onClose: close, onSaved: saved }: NewOrderDialogProps) {
  const { t } = useTranslation('orders');
  const id = useId();
  const catalog = useCatalog();
  const segment = useSegment();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const [restored] = useState(() => loadSavedDraft(userId));
  const [mode, setMode] = useState<OrderMode>(
    restored?.mode ?? (segment === 'WHOLESALE' ? 'wholesale' : 'retail'),
  );
  // Dona ↔ Optom: har bo'lim o'z bosqichini eslab qoladi (F-21). Eslanmagan bo'lsa — joriy bosqich
  // (forma uni shu bo'lim qoralamasida ochiq eng katta bosqichgacha kamaytiradi).
  const [params, setParams] = useSearchParams();
  const lastStep = useRef<Record<OrderMode, string | null>>({ retail: null, wholesale: null });
  const switchMode = (m: OrderMode) => {
    if (m === mode) return;
    const current = params.get('step');
    lastStep.current[mode] = current;
    const s = lastStep.current[m] ?? current;
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (s && s !== '1') n.set('step', s);
        else n.delete('step');
        return n;
      },
      { replace: true },
    );
    setMode(m);
  };
  // «Bekor qilish» yoki saqlash — qoralama o'chadi (keyingi «Yangi buyurtma» toza boshlanadi).
  const onClose = () => {
    clearSavedDraft();
    close();
  };
  // Esc va «×» — faqat yopadi: qoralama saqlanib qoladi, qayta ochilganda davom etiladi (F-04).
  const onDismiss = () => {
    if (hasContent(loadSavedDraft(userId)?.drafts)) toast.info(t('new.draftKept'));
    else clearSavedDraft();
    close();
  };
  useEffect(() => {
    void picker.preload().catch(() => undefined);
    void payment.preload().catch(() => undefined);
  }, []);
  const onSaved = (orderId: string) => {
    clearSavedDraft();
    saved(orderId);
  };
  return (
    <Sheet
      open
      onClose={onDismiss}
      onEscape={onDismiss}
      variant="modal"
      labelledBy={`${id}-title`}
      describedBy={`${id}-desc`}
      className="no-dialog"
      dismissOnOverlay={false}
      initialFocus=".no-dialog__body input"
    >
      <header className="or-sheet__head no-head">
        <div className="or-sheet__heading no-head__text">
          <h2 id={`${id}-title`}>{t(mode === 'wholesale' ? 'new.titleWholesale' : 'new.title')}</h2>
          <p id={`${id}-desc`} className="or-sheet__desc">
            {t('new.description')}
          </p>
        </div>
        <Tabs
          variant="segment"
          label={t('new.modeLabel')}
          value={mode}
          onChange={switchMode}
          items={[
            { value: 'retail', label: t('new.retail') },
            { value: 'wholesale', label: t('new.wholesale') },
          ]}
        />
        {catalog.data && (
          <span className="no-rate" title={t('new.rateHint')}>
            <IconLock />
            {t('new.rate')}{' '}
            <b className="no-num-font">
              {t('new.rateValue', { rate: formatSum(catalog.data.rate) })}
            </b>
          </span>
        )}
        <button
          type="button"
          className="ui-icon-button or-sheet__close"
          aria-label={t('new.close')}
          onClick={onDismiss}
        >
          <IconClose />
        </button>
      </header>
      {catalog.data ? (
        <OrderForm
          mode={mode}
          catalog={catalog.data}
          restored={restored?.drafts ?? null}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : (
        <div className="no-dialog__loading">
          <Spinner label={t('common:loading')} />
        </div>
      )}
    </Sheet>
  );
}

function OrderForm({
  mode,
  catalog,
  restored,
  onClose,
  onSaved,
}: {
  mode: OrderMode;
  catalog: Catalog;
  restored: Record<OrderMode, Draft> | null;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { t } = useTranslation('orders');
  const orders = useOrders();
  const { add } = useOrderMutations();
  const seller = useAuthStore((s) => s.user?.name ?? '');
  // Har bo'lim o'z qoralamasini saqlaydi (Dona ↔ Optom almashganda yo'qolmaydi).
  const [drafts, setDrafts] = useState<Record<OrderMode, Draft>>(
    () =>
      restored ?? {
        retail: initialDraft('retail', catalog),
        wholesale: initialDraft('wholesale', catalog),
      },
  );
  const userId = useAuthStore((s) => s.user?.id ?? null);
  useEffect(() => saveDraft(userId, { mode, drafts }), [userId, mode, drafts]);
  const [errors, setErrors] = useState<{
    client?: string;
    firm?: string;
    cart?: string;
    pay?: string;
  }>({});
  const [pasteOpen, setPasteOpen] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const d = drafts[mode];
  const wholesale = mode === 'wholesale';
  const patch = (p: Partial<Draft>) =>
    setDrafts((all) => ({ ...all, [mode]: { ...all[mode], ...p } }));

  const byId = useMemo(() => new Map(catalog.products.map((p) => [p.id, p])), [catalog]);
  const detail = useClientDetail(d.client?.id ?? null, modeSegment(mode)).data;
  const vehicle = detail?.vehicles.find((v) => v.id === d.vehicleId) ?? null;

  // Mijoz mashinalari kelganda — birinchisi tanlanadi, mos model plitkasi yonadi.
  // Render paytida (effekt emas): yangi mijoz ma'lumoti kelganda bir marta.
  const [seenDetail, setSeenDetail] = useState(detail);
  if (seenDetail !== detail) {
    setSeenDetail(detail);
    const first = detail?.vehicles[0];
    if (first && !d.vehicleId && !wholesale) {
      const tile = catalog.models.find((m) => sameModel(first.model, m.model))?.model;
      setDrafts((all) => ({
        ...all,
        retail: { ...all.retail, vehicleId: first.id, ...(tile ? { tile } : {}) },
      }));
    }
  }

  const fitModel = wholesale ? null : (d.tile ?? vehicle?.model ?? null);
  const results = useMemo(
    () => pickProducts(catalog.products, mode, d, fitModel),
    [catalog.products, mode, d, fitModel],
  );
  const totals = draftTotals(d, mode, byId, catalog.rate, formatSum);
  const priceType = detail?.wholesaleProfile?.priceType ?? t('new.wholesale');
  const firmMissing = parseAmount(d.pay.firm) > 0 && !d.firmName;
  const checks: StepChecks = {
    client: !!d.client,
    cart: d.cart.length > 0,
    warehouse: !!d.warehouse,
    payment:
      d.cart.length > 0 &&
      totals.state !== 'over' &&
      totals.state !== 'zero' &&
      totals.invalid.length === 0 &&
      !firmMissing,
  };
  const reachable = maxReachableStep(checks);

  // Bosqich — URL'da (`?step=N`): F5 va brauzer «Orqaga» ishlaydi. To'ldirilmagan bosqichdan
  // keyingisiga havola bilan ham o'tib bo'lmaydi — eng yaqin ochiq bosqichga qaytariladi.
  const [params, setParams] = useSearchParams();
  const asked = Number(params.get('step') ?? '1');
  const requested: OrderStep = ORDER_STEPS.includes(asked as OrderStep) ? (asked as OrderStep) : 1;
  const step: OrderStep = Math.min(requested, reachable) as OrderStep;
  useEffect(() => {
    if (params.has('step') && requested !== step)
      setParams(
        (p) => {
          const n = new URLSearchParams(p);
          n.set('step', String(step));
          return n;
        },
        { replace: true },
      );
  }, [params, requested, step, setParams]);
  const goTo = (s: OrderStep) => {
    if (s === step) return;
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (s === 1) n.delete('step');
      else n.set('step', String(s));
      return n;
    });
  };

  // Bosqich (yoki bo'lim) almashganda — birinchi maydonga fokus, tana tepaga.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    body.scrollTop = 0;
    body
      .querySelector<HTMLElement>('.no-main input, .no-main select')
      ?.focus({ preventScroll: true });
  }, [mode, step]);

  /** Shu bosqich to'ldirilganmi; yo'q bo'lsa xatoni ko'rsatadi. */
  const validate = (s: OrderStep): boolean => {
    const next: typeof errors = {};
    if (s >= 1 && !checks.client) next.client = t('new.clientRequired');
    else if (s >= 2 && !checks.cart) next.cart = t('new.cartRequired');
    else if (s >= 4 && firmMissing) next.firm = t('new.firmRequired');
    else if (s >= 4 && !checks.payment) next.pay = t('new.payFix');
    setErrors(next);
    return Object.keys(next).length === 0;
  };
  const next = () => {
    if (step < 5 && validate(step)) goTo((step + 1) as OrderStep);
  };

  const limit = (p: Product, qty: number) => {
    if (wholesale) return qty;
    const stock = totalStock(p);
    if (qty > stock) {
      toast.info(t('new.stockLimit', { count: stock }));
      return stock;
    }
    return qty;
  };
  const addProduct = (p: Product, n: number) => {
    const line = d.cart.find((l) => l.id === p.id);
    const qty = limit(p, (line?.qty ?? 0) + n);
    if (qty < 1) return;
    patch({
      cart: line
        ? d.cart.map((l) => (l.id === p.id ? { ...l, qty } : l))
        : [...d.cart, { id: p.id, qty }],
    });
    setErrors((e) => ({ ...e, cart: undefined }));
    toast.success(t('new.added', { name: p.name }));
  };
  const setQty = (pid: string, n: number) => {
    const p = byId.get(pid);
    if (!p) return;
    const qty = Math.max(1, limit(p, n));
    patch({ cart: d.cart.map((l) => (l.id === pid ? { ...l, qty } : l)) });
  };
  const paste = (lines: { code: string; qty: number }[]) => {
    const missing: string[] = [];
    let cart = d.cart;
    let added = 0;
    for (const l of lines) {
      const p = catalog.products.find(
        (x) => x.mode === mode && x.code.toLowerCase() === l.code.toLowerCase(),
      );
      if (!p) {
        missing.push(l.code);
        continue;
      }
      added += 1;
      cart = cart.some((c) => c.id === p.id)
        ? cart.map((c) => (c.id === p.id ? { ...c, qty: c.qty + l.qty } : c))
        : [...cart, { id: p.id, qty: l.qty }];
    }
    patch({ cart });
    setPasteOpen(false);
    if (added) toast.success(t('new.paste.result', { count: added }));
    if (missing.length) toast.error(t('new.paste.notFound', { codes: missing.join(', ') }));
  };

  // Bir tick ichida ikki marta bosilsa ham buyurtma bitta yaratiladi (F-14).
  const saving = useRef(false);
  const save = () => {
    if (saving.current || !validate(5)) return;
    saving.current = true;
    const orderId = nextOrderId(orders.data ?? []);
    add(
      buildOrder({
        id: orderId,
        mode,
        draft: d,
        cash: totals.cashShown,
        rate: catalog.rate,
        byId,
        vehicle: vehicle ? [vehicle.model, vehicle.year].filter(Boolean).join(' ') : '',
        seller,
      }),
    );
    toast.success(t(wholesale ? 'new.savedWholesale' : 'new.saved', { id: orderId }));
    onSaved(orderId);
  };

  const cart = (
    <CartTable
      mode={mode}
      cart={d.cart}
      byId={byId}
      total={totals.total}
      pieces={totals.pieces}
      onQty={setQty}
      onRemove={(pid) => patch({ cart: d.cart.filter((l) => l.id !== pid) })}
    />
  );

  return (
    <>
      <nav className="no-steps" aria-label={t('new.stepsLabel')}>
        <ol>
          {ORDER_STEPS.map((s) => {
            const done = s < reachable && stepDone(s, checks) && s !== step;
            const locked = s > reachable;
            return (
              <li key={s}>
                <button
                  type="button"
                  className="no-steps__item"
                  aria-current={s === step ? 'step' : undefined}
                  data-done={done || undefined}
                  disabled={locked}
                  title={locked ? t('new.stepLocked') : undefined}
                  onClick={() => goTo(s)}
                >
                  <span className="no-steps__n" aria-hidden="true">
                    {done ? <IconCheck /> : s}
                  </span>
                  <span className="no-steps__label">
                    <VisuallyHidden>{t('new.stepN', { n: s })} </VisuallyHidden>
                    {t(`new.steps.${s}`)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
      <div ref={bodyRef} className="no-dialog__body" data-mode={mode} data-step={step}>
        <div className="no-main">
          <Suspense
            fallback={
              <div className="no-dialog__loading">
                <Spinner label={t('common:loading')} />
              </div>
            }
          >
            {step === 1 && (
              <ClientBlock
                mode={mode}
                draft={d}
                detail={detail}
                error={errors.client}
                onPick={(c: PickedClient) => {
                  patch({ client: c, searching: false, vehicleId: null });
                  setErrors((e) => ({ ...e, client: undefined }));
                }}
                onToggleSearch={() => patch({ searching: !d.searching })}
                onVehicle={(vid) => {
                  const v = detail?.vehicles.find((x) => x.id === vid);
                  const tile = v && catalog.models.find((m) => sameModel(v.model, m.model))?.model;
                  patch({ vehicleId: vid, ...(tile ? { tile } : {}) });
                }}
              />
            )}
            {step === 2 && (
              <>
                <ProductPicker
                  mode={mode}
                  draft={d}
                  catalog={catalog}
                  results={results}
                  fitModel={fitModel}
                  priceType={priceType}
                  onChange={patch}
                  onAdd={addProduct}
                  onQty={setQty}
                  onPaste={() => setPasteOpen(true)}
                />
                {errors.cart && (
                  <div className="ui-field-error no-error no-step-error" role="alert">
                    {errors.cart}
                  </div>
                )}
              </>
            )}
            {step === 3 && (
              <>
                {cart}
                <div className="no-block">
                  <div className="no-block__head">
                    <h3 className="no-block__name">{t('new.step4')}</h3>
                    <span className="no-block__hint">{t('new.step4Hint')}</span>
                  </div>
                  <div className="no-extra">
                    <div className="ui-field">
                      <label htmlFor={`no-wh-${mode}`}>{t('new.warehouse')}</label>
                      <select
                        id={`no-wh-${mode}`}
                        className="ui-input"
                        value={d.warehouse}
                        onChange={(e) => patch({ warehouse: e.target.value })}
                      >
                        {catalog.warehouses.map((w) => (
                          <option key={w.name}>{w.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="ui-field">
                      <label htmlFor={`no-cm-${mode}`}>{t('new.comment')}</label>
                      <textarea
                        id={`no-cm-${mode}`}
                        className="ui-input"
                        rows={1}
                        placeholder={t('new.commentPlaceholder')}
                        value={d.comment}
                        onChange={(e) => patch({ comment: e.target.value })}
                      />
                    </div>
                    <div className="no-extra__full">
                      <Banner tone="info">
                        <Trans
                          t={t}
                          i18nKey={wholesale ? 'new.noteWholesale' : 'new.noteRetail'}
                          components={{ b: <b /> }}
                        />
                      </Banner>
                    </div>
                  </div>
                </div>
                {errors.cart && (
                  <div className="ui-field-error no-error no-step-error" role="alert">
                    {errors.cart}
                  </div>
                )}
              </>
            )}
            {step === 4 && (
              <div className="no-paystep">
                <PaymentPanel
                  mode={mode}
                  draft={d}
                  totals={totals}
                  rate={catalog.rate}
                  firms={catalog.firms}
                  priceType={priceType}
                  firmError={errors.firm}
                  onPay={(f, v) => {
                    setErrors((e) => ({ ...e, pay: undefined }));
                    patch(
                      f === 'cash'
                        ? { pay: { ...d.pay, cash: v }, cashManual: true }
                        : { pay: { ...d.pay, [f]: v } },
                    );
                  }}
                  onCashBlur={() => {
                    const n = parseAmount(d.pay.cash);
                    if (!wholesale && d.pay.cash.trim() === '') patch({ cashManual: false });
                    // Noto'g'ri yozuv o'zgartirilmaydi — xato ko'rinib turadi, foydalanuvchi tuzatadi.
                    else if (n) patch({ pay: { ...d.pay, cash: formatSum(n) } });
                  }}
                  onFirmName={(v) => {
                    patch({ firmName: v });
                    setErrors((e) => ({ ...e, firm: undefined }));
                  }}
                />
                {errors.pay && (
                  <div className="ui-field-error no-error no-step-error" role="alert">
                    {errors.pay}
                  </div>
                )}
              </div>
            )}
            {step === 5 && (
              <OrderReview
                mode={mode}
                draft={d}
                vehicle={vehicle}
                byId={byId}
                totals={totals}
                rate={catalog.rate}
                onEdit={goTo}
              />
            )}
          </Suspense>
        </div>
        <OrderSummary
          mode={mode}
          draft={d}
          totals={totals}
          rate={catalog.rate}
          priceType={priceType}
          showPayment={step >= 4}
        />
      </div>
      <footer className="or-sheet__foot no-foot">
        <div className="no-foot__summary">
          <span>
            <Trans
              t={t}
              i18nKey="new.footerItems"
              values={{ count: totals.kinds }}
              components={{ b: <b /> }}
            />
          </span>
          <span className="no-divider" aria-hidden="true" />
          <span>
            <Trans
              t={t}
              i18nKey="new.footerTotal"
              values={{ sum: formatSum(totals.total) }}
              components={{ b: <b /> }}
            />{' '}
            <span className="no-faint no-num-font">
              {t('new.footerUsd', { usd: formatUsd(totals.total, catalog.rate) })}
            </span>
          </span>
        </div>
        <Button variant="ghost" onClick={onClose}>
          {t('new.cancel')}
        </Button>
        {step > 1 && (
          <Button onClick={() => goTo((step - 1) as OrderStep)}>
            <IconChevronLeft />
            {t('new.back')}
          </Button>
        )}
        {step < 5 ? (
          <Button variant="primary" onClick={next}>
            {t('new.next')}
            <IconChevronRight />
          </Button>
        ) : (
          <Button variant="primary" onClick={save}>
            <IconCheck />
            {t(wholesale ? 'new.saveWholesale' : 'new.save')}
          </Button>
        )}
      </footer>
      <PasteListDialog open={pasteOpen} onClose={() => setPasteOpen(false)} onSubmit={paste} />
    </>
  );
}
