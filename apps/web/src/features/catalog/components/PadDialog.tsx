import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input, Select } from '@/ui';
import { compact } from '../search';
import type { Axle, CatalogItem } from '../types';

const AXLES: readonly Axle[] = ['front', 'rear', 'hand'];

type Values = {
  fmsi: string;
  monaer: string;
  sp: string;
  xl: string;
  oe: string;
  name: string;
  fits: string;
  axle: Axle;
  width: string;
  height: string;
  thickness: string;
  stock: string;
  price: string;
};
type Errors = Partial<Record<keyof Values, string>>;

/** Matn uzunligi chegarasi (uzun so'z sarlavhani sahifadan chiqarib yubormasin). */
const MAX_LEN: Partial<Record<keyof Values, number>> = {
  fmsi: 12,
  monaer: 40,
  sp: 40,
  xl: 40,
  name: 120,
  fits: 300,
  oe: 300,
};
/** Son chegaralari: o'lcham (mm), qoldiq (dona), narx (so'm). */
const MAX_NUM = { width: 1000, height: 1000, thickness: 100, stock: 100_000, price: 1e9 } as const;

const codeOf = (item: CatalogItem, kind: string) =>
  item.codes.find((c) => c.kind === kind)?.code ?? '';

function initial(item: CatalogItem | null): Values {
  if (!item) {
    return {
      fmsi: '',
      monaer: '',
      sp: '',
      xl: '',
      oe: '',
      name: '',
      fits: '',
      axle: 'front',
      width: '',
      height: '',
      thickness: '',
      stock: '0',
      price: '',
    };
  }
  return {
    fmsi: codeOf(item, 'FMSI') || item.code,
    monaer: codeOf(item, 'MONAER'),
    sp: codeOf(item, 'SP'),
    xl: codeOf(item, 'XL'),
    oe: item.cross
      .filter((c) => c.kind === 'OE')
      .map((c) => c.code)
      .join(', '),
    name: item.name,
    fits: item.fits,
    axle: item.axle,
    width: String(item.size[0]),
    height: String(item.size[1]),
    thickness: String(item.size[2]),
    stock: String(item.stock),
    price: String(item.price),
  };
}

const list = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/** Kartochkadan `CatalogItem` (namuna rejimi: faqat kesh). */
function toItem(v: Values, base: CatalogItem | null): CatalogItem {
  const codes = [
    { kind: 'FMSI', code: v.fmsi.trim().toUpperCase() },
    { kind: 'MONAER', code: v.monaer.trim() },
    { kind: 'SP', code: v.sp.trim() },
    { kind: 'XL', code: v.xl.trim() },
  ].filter((c) => c.code);
  const fits = list(v.fits);
  return {
    id: base?.id ?? `own-${compact(v.fmsi)}`,
    group: base?.group ?? 'own',
    code: v.fmsi.trim().toUpperCase(),
    brand: v.monaer.trim() ? `MONAER ${v.monaer.trim()}` : (base?.brand ?? ''),
    fits: fits.join(', '),
    axle: v.axle,
    stock: Number(v.stock),
    price: Number(v.price),
    name: v.name.trim(),
    codes,
    size: [Number(v.width), Number(v.height), Number(v.thickness)],
    cross: [
      ...codes.map((c, i) => (i === 0 ? { ...c, mark: 'primary' as const } : c)),
      ...list(v.oe).map((code) => ({ kind: 'OE', code })),
    ],
    vehicles: base?.vehicles ?? fits.map((model) => ({ make: '', model })),
  };
}

type Props = {
  open: boolean;
  item: CatalogItem | null;
  existingCodes: readonly string[];
  onClose: () => void;
  onSave: (item: CatalogItem, isNew: boolean) => void;
};

/** «Kolodka qo'shish» / «Kartochkani o'zgartirish» oynasi. */
export function PadDialog({ open, item, existingCodes, onClose, onSave }: Props) {
  const { t } = useTranslation('catalog');
  const [values, setValues] = useState<Values>(() => initial(item));
  const [errors, setErrors] = useState<Errors>({});
  const [key, setKey] = useState<string | null>(null);
  const formKey = `${open}-${item?.id ?? 'new'}`;
  if (key !== formKey) {
    setKey(formKey);
    setValues(initial(item));
    setErrors({});
  }

  const closeRef = useRef<(() => void) | null>(null);
  // Saqlanmagan o'zgarish: boshlang'ich qiymatlardan farq qiladi (yopishda tasdiq).
  const start = initial(item);
  const dirty = (Object.keys(start) as (keyof Values)[]).some((k) => start[k] !== values[k]);

  const set = (k: keyof Values, v: string) => {
    setValues((s) => ({ ...s, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const validate = (): Errors => {
    const e: Errors = {};
    if (!values.fmsi.trim()) e.fmsi = t('form.required');
    else if (!/^D\d{3,5}$/i.test(values.fmsi.trim())) e.fmsi = t('form.fmsiFormat');
    else if (
      existingCodes.some((c) => compact(c) === compact(values.fmsi)) &&
      compact(values.fmsi) !== compact(item?.code ?? '')
    )
      e.fmsi = t('form.duplicate');
    if (!values.name.trim()) e.name = t('form.required');
    if (!values.fits.trim()) e.fits = t('form.required');
    for (const k of ['width', 'height', 'thickness', 'price'] as const) {
      const n = Number(values[k]);
      if (!values[k].trim() || !Number.isFinite(n) || n <= 0) e[k] = t('form.number');
      else if (n > MAX_NUM[k]) e[k] = t('form.tooLarge', { max: MAX_NUM[k] });
    }
    const s = Number(values.stock);
    if (!values.stock.trim() || !Number.isInteger(s) || s < 0) e.stock = t('form.number');
    else if (s > MAX_NUM.stock) e.stock = t('form.tooLarge', { max: MAX_NUM.stock });
    return e;
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    onSave(toItem(values, item), !item);
  };

  const text = (
    k: keyof Values,
    label: string,
    opts: { required?: boolean; hint?: string } = {},
  ) => (
    <Field label={label} error={errors[k]} required={opts.required} hint={opts.hint}>
      <Input value={values[k]} maxLength={MAX_LEN[k]} onChange={(e) => set(k, e.target.value)} />
    </Field>
  );
  const num = (k: keyof Values, label: string) => (
    <Field label={label} error={errors[k]} required>
      <Input
        inputMode="decimal"
        value={values[k]}
        onChange={(e) => set(k, e.target.value.replace(',', '.'))}
      />
    </Field>
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={dirty}
      closeRef={closeRef}
      title={item ? t('form.editTitle') : t('form.addTitle')}
      description={t('form.description')}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('form.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="ct-pad-form">
            {t('form.save')}
          </Button>
        </>
      }
    >
      <form id="ct-pad-form" className="ct-form" onSubmit={submit} noValidate>
        {text('fmsi', t('form.fmsi'), { required: true })}
        {text('monaer', t('form.monaer'))}
        {text('sp', t('form.sp'))}
        {text('xl', t('form.xl'))}
        <div className="ct-form__wide">{text('name', t('form.name'), { required: true })}</div>
        <div className="ct-form__wide">
          {text('fits', t('form.fits'), { required: true, hint: t('form.fitsHint') })}
        </div>
        <div className="ct-form__wide">{text('oe', t('form.oe'), { hint: t('form.oeHint') })}</div>
        <Field label={t('form.axle')}>
          <Select
            value={values.axle}
            onChange={(e) => set('axle', e.target.value)}
            options={AXLES.map((a) => ({ value: a, label: t(`axle.${a}`) }))}
          />
        </Field>
        {num('width', t('form.width'))}
        {num('height', t('form.height'))}
        {num('thickness', t('form.thickness'))}
        {num('stock', t('form.stock'))}
        {num('price', t('form.price'))}
      </form>
    </Dialog>
  );
}
