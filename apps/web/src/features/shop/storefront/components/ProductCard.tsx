import type { ShopProductListItem } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { safeImageUrl } from '@/lib/safeUrl';
import { Button } from '@/ui';
import { Link } from '../router';
import { PriceView, StockLabel } from './Price';

type Props = {
  product: ShopProductListItem;
  wholesale: boolean;
  onAdd: (productId: string) => void;
  adding?: boolean;
};

export function ProductCard({ product: p, wholesale, onAdd, adding }: Props) {
  const { t } = useTranslation('shopfront');
  const img = safeImageUrl(p.imageUrl);
  return (
    <article className="sf-card" aria-label={p.name}>
      <Link to={`p/${p.id}`} className="sf-card-link">
        {img ? (
          <img className="sf-card-img" src={img} alt="" loading="lazy" width={160} height={120} />
        ) : (
          <span className="sf-card-img sf-card-img--empty" aria-hidden="true" />
        )}
        <span className="sf-card-name">{p.name}</span>
      </Link>
      {p.catalogNumber && <p className="sf-muted sf-small">{p.catalogNumber}</p>}
      <PriceView offer={p} wholesale={wholesale} />
      <StockLabel offer={p} wholesale={wholesale} />
      <Button
        variant="primary"
        size="sm"
        loading={adding}
        onClick={() => onAdd(p.id)}
        aria-label={t('cart.addNamed', { name: p.name })}
      >
        {t('cart.add')}
      </Button>
    </article>
  );
}
