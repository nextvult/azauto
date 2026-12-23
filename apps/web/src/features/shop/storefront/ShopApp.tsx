import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { safeImageUrl } from '@/lib/safeUrl';
import { useOnline } from '@/lib/useOnline';
import { ErrorState, Spinner } from '@/ui';
import { fetchConfig } from './api';
import { useCart } from './cart';
import { ShopContext, type EnabledConfig } from './context';
import { shopfrontKeys } from './keys';
import { useNotice } from './notice';
import HomePage from './pages/HomePage';
import { Link, ShopRouter } from './router';
import { matchPath, useShopRouter } from './routing';
import { useErrorText, useShopBoot, useShopSession } from './session';
import './storefront.css';

const CatalogPage = lazy(() => import('./pages/CatalogPage'));
const ProductPage = lazy(() => import('./pages/ProductPage'));
const CartPage = lazy(() => import('./pages/CartPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const OrdersPage = lazy(() => import('./pages/OrdersPage'));
const OrderPage = lazy(() => import('./pages/OrderPage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));
const ReconciliationPage = lazy(() => import('./pages/ReconciliationPage'));

/** Mijozlar do'koni ilovasi (tz/10 8.3): `/shop-app/*`. */
export function ShopApp() {
  return (
    <ShopRouter>
      <ShopRoot />
    </ShopRouter>
  );
}

function ShopRoot() {
  const { t } = useTranslation('shopfront');
  const errorText = useErrorText();
  const ready = useShopBoot();
  const config = useQuery({
    queryKey: shopfrontKeys.config,
    queryFn: ({ signal }) => fetchConfig(signal),
    staleTime: 5 * 60_000,
  });
  if (config.isPending || !ready)
    return (
      <div className="sf-center">
        <Spinner label={t('loading')} />
      </div>
    );
  if (config.isError)
    return (
      <div className="sf-center">
        <ErrorState message={errorText(config.error)} onRetry={() => void config.refetch()} />
      </div>
    );
  if (!config.data.enabled)
    return (
      <div className="sf-center">
        <p className="sf-empty" role="status">
          {t('disabled')}
        </p>
      </div>
    );
  return <Shell config={config.data} />;
}

function Shell({ config }: { config: EnabledConfig }) {
  const { t } = useTranslation('shopfront');
  const session = useShopSession();
  const cart = useCart(session.signedIn);
  const online = useOnline();
  const notice = useNotice();
  const value = useMemo(() => ({ config, session }), [config, session]);
  const logo = safeImageUrl(config.logoUrl);

  return (
    <ShopContext.Provider value={value}>
      <div className="sf-app">
        <header className="sf-header">
          <Link to="" className="sf-brand">
            {logo ? <img src={logo} alt={config.companyName} height={32} /> : config.companyName}
          </Link>
          {config.testMode && <span className="sf-badge">{t('testMode')}</span>}
          <nav className="sf-nav" aria-label={t('nav.label')}>
            <Link to="catalog">{t('nav.catalog')}</Link>
            <Link to="cart">
              {t('nav.cart')}
              {cart.count > 0 && (
                <span className="sf-count" aria-label={t('nav.cartCount', { count: cart.count })}>
                  {cart.count}
                </span>
              )}
            </Link>
            {session.signedIn ? (
              <>
                <Link to="orders">{t('nav.orders')}</Link>
                <Link to="account">{t('nav.account')}</Link>
              </>
            ) : (
              <Link to="login">{t('auth.signIn')}</Link>
            )}
          </nav>
        </header>
        {!online && (
          <p className="sf-offline" role="alert">
            {t('offline')}
          </p>
        )}
        <main className="sf-main">
          <Suspense fallback={<Spinner label={t('loading')} />}>
            <Routes />
          </Suspense>
        </main>
        {notice && (
          <p
            key={notice.id}
            className="sf-notice"
            data-tone={notice.tone}
            role={notice.tone === 'error' ? 'alert' : 'status'}
          >
            {notice.text}
          </p>
        )}
      </div>
    </ShopContext.Provider>
  );
}

function Routes() {
  const { t } = useTranslation('shopfront');
  const { location } = useShopRouter();
  const path = location.path;
  if (path === '') return <HomePage />;
  if (path === 'catalog') return <CatalogPage />;
  if (path === 'cart') return <CartPage />;
  if (path === 'login') return <LoginPage />;
  if (path === 'checkout') return <CheckoutPage />;
  if (path === 'orders') return <OrdersPage />;
  if (path === 'account') return <AccountPage />;
  if (path === 'reconciliation') return <ReconciliationPage />;
  const product = matchPath('p/:id', path);
  if (product?.id) return <ProductPage key={product.id} id={product.id} />;
  const order = matchPath('orders/:id', path);
  if (order?.id) return <OrderPage key={order.id} id={order.id} />;
  return (
    <div className="sf-panel" role="status">
      <p>{t('notFound')}</p>
      <Link to="">{t('nav.home')}</Link>
    </div>
  );
}
