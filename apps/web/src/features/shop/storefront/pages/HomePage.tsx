import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { safeImageUrl } from '@/lib/safeUrl';
import { Button, ErrorState, Input, Spinner } from '@/ui';
import { fetchHome, fetchVehicles } from '../api';
import { ProductCard } from '../components/ProductCard';
import { useAddToCart, useShop } from '../context';
import { shopfrontKeys } from '../keys';
import { Link } from '../router';
import { useShopRouter } from '../routing';
import { useErrorText } from '../session';

/** Bosh sahifa (manba 04 10.2): qidiruv, mashina, tur, tavsiya, bannerlar, aloqa. */
export default function HomePage() {
  const { t } = useTranslation('shopfront');
  const { session, config } = useShop();
  const { navigate } = useShopRouter();
  const errorText = useErrorText();
  const cart = useAddToCart();
  const [q, setQ] = useState('');
  const [make, setMake] = useState<string | null>(null);
  const home = useQuery({
    queryKey: shopfrontKeys.home(session.viewer),
    queryFn: ({ signal }) => fetchHome(signal),
    staleTime: 60_000,
  });
  const vehicles = useQuery({
    queryKey: shopfrontKeys.vehicles,
    queryFn: ({ signal }) => fetchVehicles(signal),
    staleTime: 60_000,
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = q.trim();
    navigate(v ? `catalog?q=${encodeURIComponent(v)}` : 'catalog');
  };

  if (home.isPending) return <Spinner label={t('loading')} />;
  if (home.isError)
    return <ErrorState message={errorText(home.error)} onRetry={() => void home.refetch()} />;
  const h = home.data;
  const contacts = h.contacts.phone || h.contacts.telegram ? h.contacts : config.contacts;
  const models = vehicles.data?.find((v) => v.make === make)?.models ?? [];

  return (
    <div className="sf-stack">
      <form role="search" className="sf-search" onSubmit={submit}>
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('search.placeholder')}
          aria-label={t('search.label')}
          maxLength={100}
        />
        <Button type="submit" variant="primary">
          {t('search.submit')}
        </Button>
      </form>

      {h.banners.length > 0 && (
        <ul className="sf-banners" aria-label={t('home.banners')}>
          {h.banners.map((b) => {
            const img = safeImageUrl(b.imageUrl);
            const to = b.query ? `catalog?q=${encodeURIComponent(b.query)}` : 'catalog';
            return (
              <li key={b.id}>
                <Link to={to} className="sf-banner" aria-label={b.title ?? t('home.banner')}>
                  {img && <img src={img} alt="" loading="lazy" />}
                  {b.title && <span>{b.title}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {vehicles.data && vehicles.data.length > 0 && (
        <section className="sf-section" aria-labelledby="sf-vehicles">
          <h2 id="sf-vehicles">{t('home.vehicles')}</h2>
          <div className="sf-chips">
            {vehicles.data.map((v) => (
              <button
                key={v.make}
                type="button"
                className="sf-chip"
                aria-pressed={make === v.make}
                onClick={() => setMake(make === v.make ? null : v.make)}
              >
                {v.make}
              </button>
            ))}
          </div>
          {models.length > 0 && (
            <ul className="sf-chips" aria-label={make ?? undefined}>
              {models.map((m) => (
                <li key={m.vehicleModelId}>
                  <Link to={`catalog?vehicle=${m.vehicleModelId}`} className="sf-chip">
                    {m.model}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {h.types.length > 0 && (
        <section className="sf-section" aria-labelledby="sf-types">
          <h2 id="sf-types">{t('home.types')}</h2>
          <ul className="sf-chips">
            {h.types.map((c) => (
              <li key={c.id}>
                <Link to={`catalog?type=${c.id}`} className="sf-chip">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {h.featured.length > 0 && (
        <section className="sf-section" aria-labelledby="sf-featured">
          <h2 id="sf-featured">{t('home.featured')}</h2>
          <div className="sf-grid">
            {h.featured.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                wholesale={session.wholesale}
                onAdd={(id) => void cart.add(id)}
              />
            ))}
          </div>
        </section>
      )}

      {(contacts.phone || contacts.telegram) && (
        <div className="sf-contacts">
          {contacts.phone && (
            <a className="ui-button" data-variant="secondary" href={`tel:${contacts.phone}`}>
              {t('contacts.call')}
            </a>
          )}
          {contacts.telegram && (
            <a
              className="ui-button"
              data-variant="secondary"
              href={`https://t.me/${encodeURIComponent(contacts.telegram)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('contacts.telegram')}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
