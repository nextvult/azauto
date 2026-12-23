import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@/api/errors';
import { uuid } from '@/lib/uuid';
import { Button, Field, Spinner, Textarea } from '@/ui';
import { createOrder } from '../api';
import { useCart } from '../cart';
import { SignInPrompt } from '../components/SignInPrompt';
import { useShop } from '../context';
import { shopfrontKeys } from '../keys';
import { Link } from '../router';
import { useErrorText } from '../session';
import { useShopLocale } from '../useShopLocale';

const COMMENT_MAX = 500;
const ADDRESS_MAX = 300;

/**
 * Buyurtma (8.3.5): «Qanday olasiz?», manzil (usul talab qilsa), izoh. `Idempotency-Key` bir marta
 * yaratiladi va qayta urinishda o'zgarmaydi — takror bosish ikkinchi buyurtma ochmaydi.
 */
export default function CheckoutPage() {
  const { t } = useTranslation('shopfront');
  const locale = useShopLocale();
  const qc = useQueryClient();
  const { config, session } = useShop();
  const errorText = useErrorText();
  const cart = useCart(session.signedIn);
  const methods = config.deliveryMethods;
  const [method, setMethod] = useState(methods[0]?.code ?? '');
  const [address, setAddress] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<string | null>(null);
  const key = useRef<string | null>(null);

  if (!session.signedIn) return <SignInPrompt next="checkout" />;
  if (placed)
    return (
      <div className="sf-panel" role="status">
        <p className="sf-strong">{t('checkout.placed', { number: placed })}</p>
        <p>{t('checkout.SHOP_ORDER_ACCEPTED')}</p>
        <Link to="orders">{t('nav.orders')}</Link>
      </div>
    );
  if (cart.isPending) return <Spinner label={t('loading')} />;
  if (!cart.lines.length)
    return (
      <div className="sf-panel" role="status">
        <p>{t('cart.empty')}</p>
        <Link to="catalog">{t('nav.catalog')}</Link>
      </div>
    );

  const selected = methods.find((m) => m.code === method);
  const addr = (address ?? session.me?.address ?? '').trim();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setAddressError(null);
    if (selected?.requiresAddress && !addr) {
      setAddressError(t('errors.SHOP_ADDRESS_REQUIRED'));
      return;
    }
    key.current ??= uuid();
    setBusy(true);
    try {
      const r = await createOrder(
        {
          delivery: { method, ...(selected?.requiresAddress && addr ? { address: addr } : {}) },
          ...(comment.trim() ? { comment: comment.trim() } : {}),
        },
        key.current,
      );
      key.current = null;
      setPlaced(r.number);
      qc.setQueryData(shopfrontKeys.cart, undefined);
      void qc.invalidateQueries({ queryKey: shopfrontKeys.account });
    } catch (err) {
      if (isApiError(err) && err.code === 'SHOP_ADDRESS_REQUIRED') setAddressError(errorText(err));
      else setError(errorText(err));
      // Tarmoq xatosi va 5xx: kalit saqlanadi (qayta urinish o'sha buyurtma). Aniq rad — yangi kalit.
      if (isApiError(err) && err.status >= 400 && err.status < 500) key.current = null;
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="sf-panel sf-form sf-narrow" onSubmit={(e) => void submit(e)} noValidate>
      <fieldset className="sf-fieldset">
        <legend>{t('checkout.method')}</legend>
        {methods.map((m) => (
          <label key={m.code} className="sf-radio">
            <input
              type="radio"
              name="method"
              value={m.code}
              checked={method === m.code}
              onChange={() => setMethod(m.code)}
            />
            {locale === 'ru' ? m.nameRu : m.nameUz}
          </label>
        ))}
      </fieldset>
      {selected?.requiresAddress && (
        <Field label={t('checkout.address')} required error={addressError ?? undefined}>
          <Textarea
            rows={2}
            maxLength={ADDRESS_MAX}
            value={address ?? session.me?.address ?? ''}
            onChange={(e) => setAddress(e.target.value)}
          />
        </Field>
      )}
      <Field label={t('checkout.comment')}>
        <Textarea
          rows={3}
          maxLength={COMMENT_MAX}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </Field>
      {error && (
        <p className="sf-error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" loading={busy}>
        {t('checkout.submit')}
      </Button>
    </form>
  );
}
