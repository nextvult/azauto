import { useId, type ReactNode } from 'react';
import { AnIcon, type AnIconName } from '../icons';

type CardProps = {
  icon: AnIconName;
  title: ReactNode;
  description?: ReactNode;
  /** Sarlavha o'ngidagi qism (legend). */
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

/** Maket `.card` (karta-bosh: ikonka + sarlavha + izoh | amallar; tana; oyoq). */
export function Card({
  icon,
  title,
  description,
  actions,
  children,
  footer,
  className,
}: CardProps) {
  const id = useId();
  return (
    <section className={className ? `an-card ${className}` : 'an-card'} aria-labelledby={id}>
      <header className="an-card__head">
        <div className="an-card__heading">
          <h3 id={id} className="an-card__title">
            <AnIcon name={icon} />
            {title}
          </h3>
          {description && <p className="an-card__desc">{description}</p>}
        </div>
        {actions && <div className="an-card__actions">{actions}</div>}
      </header>
      {children}
      {footer && <div className="an-card__foot">{footer}</div>}
    </section>
  );
}
