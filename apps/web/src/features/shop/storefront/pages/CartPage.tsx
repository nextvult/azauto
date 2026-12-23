import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, Spinner } from '@/ui';
import { fetchProduct } from '../api';
import { useCart } from '../cart';
import { PriceView, StockLabel, type Offer } from '../components/Price';
import { QtyInput } from '../components/QtyInput';
import { useShop } from '../context';
import { usd, uzs } from '../format';
import { shopfrontKeys } from '../keys';
import { showNotice } from '../notice';
import { Link } from '../router';
import { useShopRouter } from '../routing';
import { useErrorText } from '../session';
import { useShopLocale } from '../useShopLocale';

type Line = { productId: string; qty: number; name: string | null; offer: Offer | null };

/** Savatcha (8.3.4). Qoldiq tekshiruvi yo'q: 0 bo'lsa ham «Buyurtmaga» beriladi. */
export default function CartPage() {
  const { t } = useTranslation('shopfront');
  const locale = useShopLocale();
  const { session } = useShop();
  const { navigate } = useShopRouter();
  const errorText = useErrorText();
  const cart = useCart(session.signedIn);

  // Mehmon savatchasida narx yo'q — tovar ma'lumoti alohida olinadi.
  const guestProducts = useQueries({
    queries: session.signedIn
      ? []
      : cart.lines.map((l) => ({
          queryKey: shopfrontKeys.product(session.viewer, l.productId),
          queryFn: ({ signal }: { signal: AbortSignal }) => fetchProduct(l.productId, signal),
          staleTime: 60_000,
        })),
  });

  if (cart.isPending) return <Spinner label={t('loading')} />;

  const lines: Line[] = session.signedIn
    ? (cart.server?.items ?? []).map((i) => ({
        productId: i.id,
        qty: i.qty,
        name: i.name,
        offer: i,
      }))
    : cart.lines.map((l, i) => {
        const p = guestProducts[i]?.data;
        return { productId: l.productId, qty: l.qty, name: p?.name ?? null, offer: p ?? null };
      });

  const change = async (productId: string, qty: number) => {
    try {
      await cart.setQuantity(productId, qty);
    } catch (e) {
      showNotice(errorText(e), 'error');
    }
  };

  if (!lines.length)
    return (
      <div className="sf-panel" role="status">
        <p>{t('cart.empty')}</p>
        <Link to="catalog">{t('nav.catalog')}</Link>
      </div>
    );

  return (
    <div className="sf-stack">
      <ul className="sf-lines">
        {lines.map((l, i) => {
          const failed = !session.signedIn && guestProducts[i]?.isError;
          return (
            <li key={l.productId} className="sf-line">
              <div className="sf-line-main">
                {l.name ? (
                  <Link to={`p/${l.productId}`}>{l.name}</Link>
                ) : failed ? (
                  <span className="sf-muted">{t('cart.unavailable')}</span>
                ) : (
                  <Spinner size="sm" label={t('loading')} />
                )}
                {l.offer && <PriceView offer={l.offer} wholesale={session.wholesale} />}
                {l.offer && <StockLabel offer={l.offer} wholesale={session.wholesale} />}
              </div>
              <QtyInput
                value={l.qty}
                label={l.name ?? t('cart.qty')}
                disabled={cart.saving}
                onChange={(q) => void change(l.productId, q)}
              />
              <Button
                variant="ghost"
                size="sm"
                disabled={cart.saving}
                onClick={() => void change(l.productId, 0)}
                aria-label={t('cart.removeNamed', { name: l.name ?? '' })}
              >
                {t('cart.remove')}
              </Button>
            </li>
          );
        })}
      </ul>
      {cart.server && (
        <p className="sf-total">
          {t('cart.total')}:{' '}
          <strong>
            {session.wholesale && cart.server.totalUsd
              ? `${usd(cart.server.totalUsd, locale)} ≈ ${uzs(cart.server.totalUzs, locale)}`
              : uzs(cart.server.totalUzs, locale)}
          </strong>
        </p>
      )}
      <Button
        variant="primary"
        onClick={() => navigate(session.signedIn ? 'checkout' : 'login?next=checkout')}
      >
        {t('cart.checkout')}
      </Button>
    </div>
  );
}
