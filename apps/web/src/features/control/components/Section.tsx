import { useId, type ReactNode } from 'react';
import { CtIcon, type CtIconName } from '../icons';

type SectionProps = {
  icon: CtIconName;
  title: ReactNode;
  count?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
};

/** Maket `.bolim`: bosh (ikonka plitkasi, h3 + sanoq, izoh | amallar), tana, kulrang oyoq. */
export function Section({
  icon,
  title,
  count,
  description,
  actions,
  children,
  footer,
}: SectionProps) {
  const id = useId();
  return (
    <section className="ct-section" aria-labelledby={id}>
      <header className="ct-section__head">
        <span className="ct-section__icon" aria-hidden="true">
          <CtIcon name={icon} />
        </span>
        <div className="ct-section__name">
          <h3 id={id}>
            {title}
            {count}
          </h3>
          {description && <p className="ct-section__desc">{description}</p>}
        </div>
        {actions && <div className="ct-section__actions">{actions}</div>}
      </header>
      {children}
      {footer && <div className="ct-section__foot">{footer}</div>}
    </section>
  );
}
