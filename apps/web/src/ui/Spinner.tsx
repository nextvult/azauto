import { useTranslation } from 'react-i18next';

export type SpinnerProps = {
  /** Ekran o'qish moslamasi uchun matn (tarjima qilingan). Berilmasa — `common:loading`. */
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  /** Tugma ichida: ma'no tugmaning `aria-busy`ida, spinner yashirin. */
  decorative?: boolean;
};

export function Spinner({ label, size = 'md', decorative = false }: SpinnerProps) {
  const { t } = useTranslation('common');
  if (decorative) return <span className="ui-spinner" data-size={size} aria-hidden="true" />;
  return (
    <span
      className="ui-spinner"
      data-size={size}
      role="progressbar"
      aria-busy="true"
      aria-label={label ?? t('loading')}
    />
  );
}
