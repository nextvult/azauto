import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IconMinus, IconPlus } from '../icons';

/** Soni ± (maket `.nb-son`): yozilgan qiymat fokus chiqqanda (yoki Enter) qo'llanadi. */
export function Stepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const { t } = useTranslation('orders');
  // Tahrir paytidagina o'z qiymati bor; aks holda tashqi `value` ko'rsatiladi.
  const [raw, setRaw] = useState<string | null>(null);
  const commit = () => {
    const n = Math.floor(Number(raw));
    if (raw !== null && Number.isFinite(n) && n !== value) onChange(Math.max(1, n));
    setRaw(null);
  };
  return (
    <span className="no-stepper">
      <button
        type="button"
        aria-label={t('new.decrease')}
        aria-disabled={value <= 1 || undefined}
        onClick={() => value > 1 && onChange(value - 1)}
      >
        <IconMinus />
      </button>
      <input
        type="number"
        min={1}
        inputMode="numeric"
        aria-label={t('new.qty')}
        value={raw ?? String(value)}
        onChange={(e) => setRaw(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
      />
      <button type="button" aria-label={t('new.increase')} onClick={() => onChange(value + 1)}>
        <IconPlus />
      </button>
    </span>
  );
}
