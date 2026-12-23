import { useTranslation } from 'react-i18next';
import { Button, Input } from '@/ui';
import { MAX_QTY } from '../cart';

type Props = { value: number; onChange: (qty: number) => void; label: string; disabled?: boolean };

/** Son: − / + va maydon (1–999). */
export function QtyInput({ value, onChange, label, disabled }: Props) {
  const { t } = useTranslation('shopfront');
  return (
    <div className="sf-qty" role="group" aria-label={label}>
      <Button
        size="sm"
        variant="ghost"
        aria-label={t('cart.less')}
        disabled={disabled || value <= 1}
        onClick={() => onChange(value - 1)}
      >
        −
      </Button>
      <Input
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_QTY}
        value={value}
        disabled={disabled}
        aria-label={t('cart.qty')}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isInteger(n) && n >= 1 && n <= MAX_QTY) onChange(n);
        }}
      />
      <Button
        size="sm"
        variant="ghost"
        aria-label={t('cart.more')}
        disabled={disabled || value >= MAX_QTY}
        onClick={() => onChange(value + 1)}
      >
        +
      </Button>
    </div>
  );
}
