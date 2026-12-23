import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Textarea } from '@/ui';
import { IconCheck, IconClose, IconInfo } from '../icons';
import { formatSum } from '../money';
import { useParseList } from '../queries';
import type { ParsedLine, ParsedLineProduct } from '../types';
import { orderErrorMessage } from './format';

export type PastedPick = { product: ParsedLineProduct; qty: number };

/**
 * Optom: «Ro'yxatni qo'yish» — oddiy rejim (manba 3.1; tz/06 4.9.2, `POST /orders/wholesale/parse-list`):
 * har qatordan katalog raqami va soni. Natija: ✅ topildi, ❓ bir nechta variant (tanlanadi yoki
 * qo'shilmaydi), ❌ topilmadi. «Topilganlarni qo'shish» — tanlanganlar savatga. AI rejimi — 9-modul.
 */
export function PasteListDialog({
  open,
  clientId,
  onClose,
  onSubmit,
}: {
  open: boolean;
  clientId: string | null;
  onClose: () => void;
  onSubmit: (picks: PastedPick[]) => void;
}) {
  const { t } = useTranslation('orders');
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [lines, setLines] = useState<ParsedLine[] | null>(null);
  // Qator → tanlangan tovar id (`''` — qo'shilmaydi) va soni.
  const [choice, setChoice] = useState<Record<number, string>>({});
  const [qty, setQty] = useState<Record<number, string>>({});
  const parse = useParseList();
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setText('');
      setError(undefined);
      setLines(null);
    }
  }
  const closeRef = useRef<(() => void) | null>(null);

  const check = () => {
    if (!text.trim()) {
      setError(t('new.paste.empty'));
      return;
    }
    if (!clientId) return;
    parse.mutate(
      { text, clientId },
      {
        onSuccess: (r) => {
          setLines(r.lines);
          setChoice(
            Object.fromEntries(
              r.lines.map((l, i) => [i, l.status === 'FOUND' ? l.product!.id : '']),
            ),
          );
          setQty(Object.fromEntries(r.lines.map((l, i) => [i, l.quantity])));
        },
        onError: (e) => setError(orderErrorMessage(e)),
      },
    );
  };

  const picks = (lines ?? []).flatMap((l, i): PastedPick[] => {
    const id = choice[i];
    const product = [l.product, ...(l.candidates ?? [])].find((p) => p && p.id === id);
    const n = Math.floor(Number(qty[i] ?? l.quantity));
    return product && n > 0 ? [{ product, qty: n }] : [];
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={text.trim() !== ''}
      closeRef={closeRef}
      width={lines ? 640 : 460}
      title={t('new.paste.title')}
      description={t('new.paste.description')}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('new.cancel')}
          </Button>
          {lines ? (
            <Button variant="primary" disabled={!picks.length} onClick={() => onSubmit(picks)}>
              {t('new.paste.addFound', { count: picks.length })}
            </Button>
          ) : (
            <Button variant="primary" loading={parse.isPending} onClick={check}>
              {t('new.paste.check')}
            </Button>
          )}
        </>
      }
    >
      {lines ? (
        <ul className="no-paste" aria-label={t('new.paste.results')}>
          {lines.map((l, i) => (
            <li key={i} data-status={l.status}>
              <span role="img" aria-label={t(`new.paste.status.${l.status}`)}>
                {l.status === 'FOUND' ? (
                  <IconCheck />
                ) : l.status === 'AMBIGUOUS' ? (
                  <IconInfo />
                ) : (
                  <IconClose />
                )}
              </span>
              <span className="no-grow">
                <b>{l.raw}</b>
                {l.status === 'FOUND' && l.product && (
                  <small>
                    {l.product.name} · {l.product.brand ?? '—'}
                    {l.product.price && ` · ${formatSum(l.product.price.unitPriceUzs)}`}
                  </small>
                )}
                {l.status === 'AMBIGUOUS' && (
                  <select
                    className="ui-input"
                    aria-label={t('new.paste.pick', { raw: l.raw })}
                    value={choice[i] ?? ''}
                    onChange={(e) => setChoice((c) => ({ ...c, [i]: e.target.value }))}
                  >
                    <option value="">{t('new.paste.skip')}</option>
                    {l.candidates?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.brand ?? '—'} · {p.code}
                      </option>
                    ))}
                  </select>
                )}
                {l.status === 'NOT_FOUND' && <small>{t('new.paste.status.NOT_FOUND')}</small>}
              </span>
              {l.status !== 'NOT_FOUND' && (
                <input
                  className="ui-input no-qty-input"
                  type="number"
                  min={1}
                  inputMode="numeric"
                  aria-label={t('new.paste.qty', { raw: l.raw })}
                  value={qty[i] ?? ''}
                  onChange={(e) => setQty((q) => ({ ...q, [i]: e.target.value }))}
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Field label={t('new.paste.label')} error={error}>
          <Textarea
            rows={6}
            value={text}
            placeholder={'M1203 20\nM1205 10'}
            onChange={(e) => {
              setText(e.target.value);
              setError(undefined);
            }}
          />
        </Field>
      )}
    </Dialog>
  );
}
