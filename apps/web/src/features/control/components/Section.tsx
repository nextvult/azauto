import { useId, type ReactNode } from 'react';
import { CtIcon, type CtIconName } from '../icons';

type SectionProps = {
  icon: CtIconName;
  title: ReactNode;
  count?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
};

/** Maket `.bolim`: bosh (ikonka plitkasi, h3 + sanoq, amallar), tana, kulrang oyoq. */
export function Section({ icon, title, count, actions, children, footer }: SectionProps) {
  const id = useId();
  return (
    <section className="cn-section" aria-labelledby={id}>
      <header className="cn-section__head">
        <span className="cn-section__icon" aria-hidden="true">
          <CtIcon name={icon} />
        </span>
        <div className="cn-section__name">
          <h3 id={id}>
            {title}
            {count}
          </h3>
        </div>
        {actions && <div className="cn-section__actions">{actions}</div>}
      </header>
      {children}
      {footer && <div className="cn-section__foot">{footer}</div>}
    </section>
  );
}
