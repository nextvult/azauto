import { settingDefault, type Segment } from '@azauto/shared';
import { Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { onSessionEnd } from '@/auth/session';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { useOnline } from '@/lib/useOnline';
import { uuid } from '@/lib/uuid';
import { Banner, Button, Spinner, toast } from '@/ui';
import {
  availableQty,
  cartLineFromParsed,
  cartLineOf,
  CASH,
  clearSavedDraft,
  draftBody,
  draftTotals,
  hasContent,
  initialDraft,
  loadSavedDraft,
  saveDraft,
  type CartLine,
  type Draft,
  type LocalState,
  type PickedClient,
} from '../draft';
import { IconCheck, IconClose, IconLock } from '../icons';
import { formatRate, formatSum, tiyinToUsd } from '../money';
import {
  useClientDetail,
  useCreateOrder,
  useCurrentRate,
  useOrderPreview,
  useWarehouses,
} from '../queries';
import type { Order, OrderPreview, Product } from '../types';
import { CartTable } from './CartTable';
import { ClientBlock } from './ClientBlock';
import { codeMessage, orderErrorMessage, useFirms } from './format';
import { PasteListDialog, type PastedPick } from './PasteListDialog';
import { preloadable } from './preloadable';
import { Sheet } from './Sheet';
import '../orders.css';
import '../new-order.css';

// Tovar tanlash va to'lov paneli alohida chunk'da (CSS'i bilan, marshrut CSS byudjeti): oyna
// ochilishi bilan fonda yuklanadi.
const picker = preloadable(() => import('./ProductPicker').then((m) => m.ProductPicker));
const payment = preloadable(() => import('./PaymentPanel').then((m) => m.PaymentPanel));
const ProductPicker = picker.Component;
const PaymentPanel = payment.Component;

// Chiqilganda (yoki sessiya majburan tugaganda) qoralama — mijoz ma'lumoti bilan — tozalanadi.
onSessionEnd(clearSavedDraft);

/** Server hisobi holati → ekrandagi xulosa (4.8.2: `FULL | PARTIAL | EXCEEDS | EMPTY`). */
function previewState(p: OrderPreview, segment: Segment): LocalState {
  if (p.paymentState === 'EXCEEDS') return 'over';
  if (p.paymentState === 'FULL') return 'full';
  if (p.paymentState === 'PARTIAL') return segment === 'WHOLESALE' ? 'debt' : 'discount';
  return segment === 'WHOLESALE' ? (p.totalUzs === '0.00' ? 'empty' : 'debt') : 'zero';
}

/** Ekrandagi alohida ko'rsatiladigan server tekshiruvlari (to'lov holati xulosada). */
const SHOWN_ERRORS = new Set([
  'ORDER_CLIENT_NO_PHONE',
  'ORDER_STOCK_INSUFFICIENT',
  'ORDER_PAYMENT_METHOD_INVALID',
  'ORDER_PAYMENT_FIRM_REQUIRED',
]);

export type NewOrderDialogProps = {
  onClose: () => void;
  /** Saqlangach yangi buyurtma bilan (oynasi darhol ochiladi, manba 2.2). */
  onSaved: (order: Order) => void;
};

/**
 * «Yangi buyurtma» (manba 04, 2.2 va 3.1; tz/06 4.8.1, 4.9.1) — BITTA oyna: mijoz va mashina →
 * tovar → tarkib → ombor va izoh; o'ngda to'lov va hisob. Segment — joriy (`ctx.segment`, F.9):
 * Dona yoki Optom ro'yxat. Qoralama `sessionStorage` da (F5 da yo'qolmaydi).
 */
export function NewOrderDialog({ onClose: close, onSaved: saved }: NewOrderDialogProps) {
  const { t } = useTranslation('orders');
  const id = useId();
  const segment = useSegment();
  const rate = useCurrentRate();
  const wholesale = segment === 'WHOLESALE';
  // «Bekor qilish» yoki saqlash — qoralama o'chadi.
  const onClose = () => {
    clearSavedDraft();
    close();
  };
  const userId = useAuthStore((s) => s.user?.id ?? null);
  // Esc va «×» — faqat yopadi: qoralama saqlanib qoladi, qayta ochilganda davom etiladi.
  const onDismiss = () => {
    const d = loadSavedDraft(userId, segment);
    if (d && hasContent(d)) toast.info(t('new.draftKept'));
    else clearSavedDraft();
    close();
  };
  useEffect(() => {
    void picker.preload().catch(() => undefined);
    void payment.preload().catch(() => undefined);
  }, []);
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
          <h2 id={`${id}-title`}>{t(wholesale ? 'new.titleWholesale' : 'new.title')}</h2>
          <p id={`${id}-desc`} className="or-sheet__desc">
            {t(wholesale ? 'new.descriptionWholesale' : 'new.description')}
          </p>
        </div>
        {rate.data && (
          <span className="no-rate" title={t('new.rateHint')}>
            <IconLock />
            {t('new.rate')}{' '}
            <b className="no-num-font">
              {t('new.rateValue', { rate: formatRate(rate.data.rate) })}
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
      {rate.data ? (
        // Segment almashsa (admin) — o'sha segment qoralamasi bilan qaytadan.
        <OrderForm
          key={segment}
          segment={segment}
          rate={rate.data.rate}
          onClose={onClose}
          onSaved={(o) => {
            clearSavedDraft();
            saved(o);
          }}
        />
      ) : (
        <div className="no-dialog__loading">
          {rate.isError ? (
            <Banner
              tone="danger"
              action={{ label: t('common:retry'), onClick: () => void rate.refetch() }}
            >
              {orderErrorMessage(rate.error)}
            </Banner>
          ) : (
            <Spinner label={t('common:loading')} />
          )}
        </div>
      )}
    </Sheet>
  );
}

function OrderForm({
  segment,
  rate,
  onClose,
  onSaved,
}: {
  segment: Segment;
  rate: string;
  onClose: () => void;
  onSaved: (o: Order) => void;
}) {
  const { t } = useTranslation('orders');
  const wholesale = segment === 'WHOLESALE';
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const [d, setDraft] = useState<Draft>(
    () => loadSavedDraft(userId, segment) ?? initialDraft(segment),
  );
  useEffect(() => saveDraft(userId, d), [userId, d]);
  const patch = (p: Partial<Draft>) => setDraft((x) => ({ ...x, ...p }));
  const settings = usePublicSettingsQuery();
  const methods = useMemo(
    () =>
      (settings.data?.['orders.paymentMethods'] ?? settingDefault('orders.paymentMethods')).filter(
        (m) => m.isActive !== false,
      ),
    [settings.data],
  );
  const firms = useFirms();
  const warehouses = useWarehouses();
  const detail = useClientDetail(d.client?.id ?? null).data;
  const priceType = detail?.wholesaleProfile?.priceType ?? null;
  const [errors, setErrors] = useState<{ client?: string; cart?: string; firm?: string }>({});
  const [pasteOpen, setPasteOpen] = useState(false);
  const [notSent, setNotSent] = useState(false);

  // Mijoz mashinalari kelganda: bitta bo'lsa — shu tanlanadi (manba 2.2, 2-qadam).
  const [seenDetail, setSeenDetail] = useState(detail);
  if (seenDetail !== detail) {
    setSeenDetail(detail);
    const only = detail?.vehicles.length === 1 ? detail.vehicles[0] : undefined;
    if (only && !d.vehicleId && !wholesale) patch({ vehicleId: only.id });
  }

  const totals = draftTotals(d, methods, rate);
  const body = draftBody(d, methods, totals.cashShown);
  // Jonli xulosa (4.8.2): tana 300 ms o'zgarmay tursa so'raladi (satr — barqaror qiymat).
  const bodyJson = JSON.stringify(body);
  const debouncedJson = useDebouncedValue(bodyJson, 300);
  const debounced = useMemo(
    () => JSON.parse(debouncedJson) as ReturnType<typeof draftBody>,
    [debouncedJson],
  );
  const preview = useOrderPreview(debounced);
  const fresh = !!preview.data && !preview.isPlaceholderData && debouncedJson === bodyJson;
  // Narx va qoldiq serverdan (4.6.3): savatdagi nusxa server hisobiga tenglashtiriladi
  // (mijoz almashganda optom narx turi o'zgaradi).
  const previewItems = fresh ? preview.data?.items : undefined;
  // Render paytida (effekt emas): yangi server javobi kelganda bir marta.
  const [seenItems, setSeenItems] = useState(previewItems);
  if (seenItems !== previewItems) {
    setSeenItems(previewItems);
    const stale = (l: CartLine) => {
      const s = previewItems?.find((i) => i.productId === l.productId);
      return !!s && (s.unitPriceUzs !== l.unitPriceUzs || s.available !== l.available);
    };
    if (previewItems && d.cart.some(stale)) {
      const cart = d.cart.map((l) => {
        const s = previewItems.find((i) => i.productId === l.productId);
        return s && stale(l)
          ? {
              ...l,
              unitPriceUzs: s.unitPriceUzs,
              listPriceUzs: s.listPriceUzs,
              discountPercent: s.discountPercent,
              available: s.available,
            }
          : l;
      });
      setDraft({ ...d, cart });
    }
  }
  const state = fresh && preview.data ? previewState(preview.data, segment) : totals.state;
  const serverErrors = (preview.data?.errors ?? []).filter((e) => SHOWN_ERRORS.has(e.code));

  const limit = (available: string, qty: number) => {
    if (wholesale) return qty;
    const stock = availableQty(available);
    if (qty > stock) {
      toast.info(t('new.stockLimit', { count: stock }));
      return stock;
    }
    return qty;
  };
  const addLine = (line: CartLine | null, n: number, toastName?: string) => {
    if (!line) return;
    setDraft((x) => {
      const cur = x.cart.find((l) => l.productId === line.productId);
      const qty = limit(line.available, (cur?.qty ?? 0) + n);
      if (qty < 1) return x;
      return {
        ...x,
        cart: cur
          ? x.cart.map((l) => (l.productId === line.productId ? { ...l, qty } : l))
          : [...x.cart, { ...line, qty }],
      };
    });
    setErrors((e) => ({ ...e, cart: undefined }));
    if (toastName) toast.success(t('new.added', { name: toastName }));
  };
  const addProduct = (p: Product, n: number) => addLine(cartLineOf(p, 1), n, p.name);
  const setQty = (pid: string, n: number) => {
    const line = d.cart.find((l) => l.productId === pid);
    if (!line) return;
    const qty = Math.max(1, limit(line.available, n));
    patch({ cart: d.cart.map((l) => (l.productId === pid ? { ...l, qty } : l)) });
  };
  const paste = (picks: PastedPick[]) => {
    for (const p of picks) addLine(cartLineFromParsed(p.product, 1), p.qty);
    setPasteOpen(false);
    toast.success(t('new.paste.result', { count: picks.length }));
  };

  const create = useCreateOrder();
  const online = useOnline();
  /** Saqlashdagi tekshiruvlar (manba 2.2): mijoz, tovar, firma, to'lov. */
  const validate = (): boolean => {
    const next: typeof errors = {};
    if (!d.client) next.client = t('new.clientRequired');
    if (!d.cart.length) next.cart = t('new.cartRequired');
    if (totals.firmMissing) next.firm = t('new.firmRequired');
    setErrors(next);
    if (Object.keys(next).length) return false;
    if (totals.invalid.length || state === 'over' || state === 'zero') {
      toast.error(t('new.payFix'));
      return false;
    }
    return true;
  };
  const submit = () => {
    if (create.isPending || !validate() || !body) return;
    create.mutate(
      { body, key: d.key },
      {
        onSuccess: (o) => {
          setNotSent(false);
          toast.success(t(wholesale ? 'new.savedWholesale' : 'new.saved', { id: o.label }));
          onSaved(o);
        },
        onError: (e) => {
          // Aloqa yo'q — «Yuborilmadi»: qoralama shu kalit bilan qoladi, aloqa tiklanganda qayta
          // yuboriladi (4.2.3); server ikkinchi buyurtma yaratmaydi (Idempotency-Key).
          if (isApiError(e) && (e.code === 'NETWORK' || e.code === 'TIMEOUT')) {
            setNotSent(true);
            return;
          }
          // Kalit boshqa tana bilan ishlatilgan — yangi kalit (keyingi bosish yangi so'rov).
          if (isApiError(e) && e.code === 'IDEMPOTENCY_MISMATCH') patch({ key: uuid() });
          void preview.refetch();
          toast.error(orderErrorMessage(e));
        },
      },
    );
  };
  // Aloqa tiklanganda «Yuborilmadi» buyurtma qayta yuboriladi.
  const retried = useRef(false);
  useEffect(() => {
    if (notSent && online && !retried.current && !create.isPending) {
      retried.current = true;
      submit();
    }
    if (!online) retried.current = false;
  });

  return (
    <>
      <div className="no-dialog__body" data-mode={wholesale ? 'wholesale' : 'retail'}>
        <div className="no-main">
          {notSent && (
            <Banner tone="warning" role="alert">
              {t('new.notSent')}
            </Banner>
          )}
          <ClientBlock
            segment={segment}
            draft={d}
            detail={detail}
            error={errors.client}
            onPick={(c: PickedClient) => {
              // Narx mijozga bog'liq (optom narx turi) — savat yangi mijoz bilan qayta hisoblanadi.
              patch({ client: c, searching: false, vehicleId: null });
              setErrors((e) => ({ ...e, client: undefined }));
            }}
            onToggleSearch={() => patch({ searching: !d.searching })}
            onVehicle={(vid) => patch({ vehicleId: vid })}
          />
          <Suspense
            fallback={
              <div className="no-dialog__loading">
                <Spinner label={t('common:loading')} />
              </div>
            }
          >
            <ProductPicker
              segment={segment}
              clientId={d.client?.id ?? null}
              vehicleId={d.vehicleId}
              cart={d.cart}
              warehouses={warehouses.data ?? []}
              priceType={priceType}
              onAdd={addProduct}
              onQty={setQty}
              onPaste={() => setPasteOpen(true)}
            />
          </Suspense>
          <CartTable
            segment={segment}
            cart={d.cart}
            total={totals.total}
            pieces={totals.pieces}
            preview={fresh ? preview.data : undefined}
            onQty={setQty}
            onRemove={(pid) => patch({ cart: d.cart.filter((l) => l.productId !== pid) })}
          />
          {errors.cart && (
            <div className="ui-field-error no-error" role="alert">
              {errors.cart}
            </div>
          )}
          <div className="no-block">
            <div className="no-block__head">
              <h3 className="no-block__name">
                <span className="no-step">4</span>
                {t('new.step4')}
              </h3>
              <span className="no-block__hint">{t('new.step4Hint')}</span>
            </div>
            <div className="no-extra">
              <div className="ui-field">
                <label htmlFor="no-wh">{t('new.warehouse')}</label>
                <select
                  id="no-wh"
                  className="ui-input"
                  value={d.warehouseId ?? ''}
                  onChange={(e) => patch({ warehouseId: e.target.value || null })}
                >
                  <option value="">{t('new.warehouseDefault')}</option>
                  {(warehouses.data ?? [])
                    .filter((w) => w.isActive)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="ui-field">
                <label htmlFor="no-note">{t('new.comment')}</label>
                <textarea
                  id="no-note"
                  className="ui-input"
                  rows={1}
                  maxLength={1000}
                  placeholder={t('new.commentPlaceholder')}
                  value={d.note}
                  onChange={(e) => patch({ note: e.target.value })}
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
          {(serverErrors.length > 0 || (preview.isError && !!debounced)) && (
            <div role="alert" className="no-server-errors">
              {preview.isError ? (
                <Banner tone="danger">{orderErrorMessage(preview.error)}</Banner>
              ) : (
                serverErrors.map((e) => (
                  <Banner key={e.code} tone="warning">
                    {codeMessage(e.code)}
                  </Banner>
                ))
              )}
            </div>
          )}
        </div>
        <Suspense fallback={<aside className="no-aside" />}>
          <PaymentPanel
            segment={segment}
            draft={d}
            totals={totals}
            state={state}
            rate={rate}
            methods={methods}
            firms={firms}
            priceType={priceType}
            firmError={errors.firm}
            onPay={(code, v) =>
              patch(
                code === CASH
                  ? { pay: { ...d.pay, [CASH]: v }, cashManual: true }
                  : { pay: { ...d.pay, [code]: v } },
              )
            }
            onCashBlur={() => {
              if (!wholesale && (d.pay[CASH] ?? '').trim() === '') patch({ cashManual: false });
            }}
            onFirm={(code) => {
              patch({ firmCode: code });
              setErrors((e) => ({ ...e, firm: undefined }));
            }}
          />
        </Suspense>
      </div>
      <footer className="or-sheet__foot no-foot" data-toast-avoid="">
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
              {t('new.footerUsd', { usd: formatSum(tiyinToUsd(totals.total, rate)) })}
            </span>
          </span>
        </div>
        <Button variant="ghost" onClick={onClose}>
          {t('new.cancel')}
        </Button>
        <Button
          variant="primary"
          loading={create.isPending}
          disabled={d.cart.length === 0}
          onClick={submit}
        >
          <IconCheck />
          {t(wholesale ? 'new.saveWholesale' : 'new.save')}
        </Button>
      </footer>
      <PasteListDialog
        open={pasteOpen}
        clientId={d.client?.id ?? null}
        onClose={() => setPasteOpen(false)}
        onSubmit={paste}
      />
    </>
  );
}
