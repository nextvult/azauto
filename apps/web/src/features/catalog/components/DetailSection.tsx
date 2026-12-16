import { useTranslation } from 'react-i18next';
import { Badge, Button, toast } from '@/ui';
import { Ico } from '../icons';
import { money, vehicleLabel } from '../search';
import type { CatalogItem } from '../types';
import { PadDrawing } from './PadDrawing';
import { StockCell } from './ResultsSection';

/**
 * «3. Tanlangan kolodka» (maket `.kt-tafsilot`): chizma, kodlar, o'lchamlar, kross, narx. O'z
 * sahifasida (`/catalog/item/:id`) — ikki ustun: chap chizma/kodlar/o'lchamlar, o'ng kross/narx.
 */
export function DetailSection({
  item,
  onEdit,
}: {
  item: CatalogItem | undefined;
  onEdit: (item: CatalogItem) => void;
}) {
  const { t } = useTranslation('catalog');
  // Muvaffaqiyat faqat nusxa haqiqatan olinganda (ruxsat yo'q yoki HTTP bo'lsa — xato xabari).
  const clip = (text: string, ok: string) => {
    if (!navigator.clipboard) {
      toast.error(t('detail.copyFailed'));
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => toast.success(ok),
      () => toast.error(t('detail.copyFailed')),
    );
  };
  const copy = (code: string) => clip(code, t('detail.copied', { code }));
  const clientText = (i: CatalogItem) =>
    t('detail.clientText', {
      code: i.code,
      name: i.name,
      cars: i.vehicles.map(vehicleLabel).join(', '),
      price: money(i.price),
    });
  return (
    <section className="ct-section ct-detail" aria-labelledby="ct-detail-title">
      <div className="ct-section__head">
        <span className="ct-section__icon">
          <Ico name="quti" />
        </span>
        <div className="ct-section__title">
          <h3 id="ct-detail-title">{t('detail.title')}</h3>
          <p>{t('detail.description')}</p>
        </div>
      </div>
      {!item ? (
        <p className="ct-detail__none">{t('detail.none')}</p>
      ) : (
        <div aria-live="polite" className="ct-detail__body">
          <div className="ct-detail__col">
            <PadDrawing
              width={item.size[0]}
              height={item.size[1]}
              code={item.codes[0]?.code ?? item.code}
              label={t('detail.drawing')}
            />
            <div className="ct-dhead">
              <div className="ct-dname">
                {item.name} <Badge>{t(`axle.${item.axle}`)}</Badge>
              </div>
              <div className="ct-faint">{t('detail.codesHint')}</div>
              <div className="ct-codes">
                {item.codes.map((c) => (
                  <button
                    key={c.kind + c.code}
                    type="button"
                    className="ct-codebtn"
                    title={t('detail.copy')}
                    onClick={() => copy(c.code)}
                  >
                    <small>{c.kind}</small>
                    <b>{c.code}</b>
                    <Ico name="nusxa" />
                  </button>
                ))}
              </div>
            </div>
            <div className="ct-block">
              <h4>
                <Ico name="kengaytirish" />
                {t('detail.sizes')}
              </h4>
              <dl className="ct-sizes">
                {(['width', 'height', 'thickness'] as const).map((k, i) => (
                  <div key={k}>
                    <dt>{t(`detail.${k}`)}</dt>
                    <dd>
                      {item.size[i]?.toFixed(1)}
                      <i>{t('detail.mm')}</i>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
          <div className="ct-detail__col">
            <div className="ct-block">
              <h4>
                <Ico name="havola" />
                {t('detail.cross')}
              </h4>
              <table className="ct-cross">
                <tbody>
                  {item.cross.map((c) => (
                    <tr key={c.kind + c.code}>
                      <th scope="row">{c.kind}</th>
                      <td>
                        {c.code}
                        {c.mark && (
                          <Badge>
                            {t(c.mark === 'primary' ? 'detail.markPrimary' : 'detail.markOeLink')}
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ct-block">
              <h4>
                <Ico name="mashina" />
                {t('detail.vehicles')}
              </h4>
              <ul className="ct-tags">
                {item.vehicles.map((v) => (
                  <li key={vehicleLabel(v)}>{vehicleLabel(v)}</li>
                ))}
              </ul>
            </div>
            <div className="ct-block">
              <h4>
                <Ico name="pul" />
                {t('detail.priceStock')}
              </h4>
              <div className="ct-stock">
                <div className="ct-price">
                  {money(item.price)}
                  <small>{t('detail.sum')}</small>
                </div>
                <StockCell stock={item.stock} />
                {item.stock <= 0 && <span className="ct-muted">{t('detail.onOrder')}</span>}
              </div>
            </div>
            <div className="ct-actions">
              {/* Buyurtma oynasi hali kolodkani qabul qilmaydi — bo'sh oyna ochmaymiz (tez orada). */}
              <Button variant="primary" disabled title={t('detail.addToOrderSoon')}>
                <Ico name="plus" />
                {t('detail.addToOrder')}
              </Button>
              <Button
                title={t('detail.sendHint')}
                onClick={() => clip(clientText(item), t('detail.sent'))}
              >
                <Ico name="yuborish" />
                {t('detail.sendToClient')}
              </Button>
              <Button variant="ghost" title={t('detail.editHint')} onClick={() => onEdit(item)}>
                <Ico name="tahrir" />
                {t('detail.edit')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
