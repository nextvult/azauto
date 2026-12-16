/** Global qidiruv natijalari ro'yxati (D-02). Mantiq — `useGlobalSearch.ts`. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ShellIcon } from './icons';
import type { SearchOption } from './useGlobalSearch';

/** Natijalar ro'yxati (`listbox`): guruh sarlavhalari bezak, bandlar `option`. */
export function SearchResults(props: {
  id: string;
  options: readonly SearchOption[];
  activeIndex: number;
  loading: boolean;
  query: string;
  onPick: (o: SearchOption) => void;
  onHover: (i: number) => void;
}): ReactNode {
  const { t } = useTranslation('shell');
  const { options, activeIndex } = props;
  const groups = [
    { key: 'pages', label: t('search.pages'), items: options.filter((o) => o.kind === 'page') },
    { key: 'clients', label: t('search.clients'), items: options.filter((o) => o.kind !== 'page') },
  ].filter((g) => g.items.length > 0);
  return (
    <div className="topbar__results">
      {options.length > 0 && (
        <div id={props.id} role="listbox" aria-label={t('topbar.searchLabel')}>
          {groups.map((g) => (
            <div key={g.key} role="group" aria-labelledby={`${props.id}-${g.key}`}>
              <div
                id={`${props.id}-${g.key}`}
                className="topbar__results-group"
                role="presentation"
              >
                {g.label}
              </div>
              {g.items.map((o) => {
                const i = options.indexOf(o);
                return (
                  <div
                    key={o.id}
                    id={`${props.id}-${i}`}
                    role="option"
                    aria-selected={i === activeIndex}
                    className="topbar__result"
                    // Bosish maydondan fokusni olmasin (blur panelni yopadi).
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => props.onPick(o)}
                    onMouseMove={() => i !== activeIndex && props.onHover(i)}
                  >
                    <ShellIcon
                      name={
                        o.kind === 'page' ? 'dashboard' : o.kind === 'client' ? 'user' : 'search'
                      }
                      className="topbar__result-icon"
                    />
                    <span className="topbar__result-label">{o.label}</span>
                    {o.kind === 'client' && o.hint && (
                      <span className="topbar__result-hint">{o.hint}</span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {options.length === 0 && (
        <p className="topbar__results-empty" role="status">
          {props.loading ? t('search.loading') : t('search.empty', { q: props.query.trim() })}
        </p>
      )}
    </div>
  );
}
