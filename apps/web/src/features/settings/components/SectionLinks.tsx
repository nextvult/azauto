import type { KeyboardEvent } from 'react';
import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Field, Input } from '@/ui';
import { SettingsIcon } from '../icons';
import { sectionIcon } from '../sectionIcons';
import { groupSections, type SettingsSection } from '../sections';

/**
 * Bo'limlar guruhlar bo'yicha (manba 4 tartibi), maket ichki menyusi (`.soz-band`): ikonka + nom,
 * guruh sarlavhasida sanoq. Kompyuterda chap menyu, telefonda `/settings` ro'yxati.
 */
export function SectionLinks({ sections }: { sections: readonly SettingsSection[] }) {
  const { t } = useTranslation('settings');
  return (
    <>
      {groupSections(sections).map(({ group, sections: list }) => (
        <section
          key={group}
          // Landmark emas (`group`): sahifadagi bir xil nomli kartochka bilan `landmark-unique`
          // to'qnashmasin (axe; masalan «Umumiy» — Lid manbalari).
          role="group"
          aria-label={t(`groups.${group}`)}
          className="settings-group settings-group--nav"
        >
          <div className="settings-group__head">
            <h2>{t(`groups.${group}`)}</h2>
            <span className="settings-group__count" aria-hidden="true">
              {list.length}
            </span>
          </div>
          <ul>
            {list.map((s) => (
              <li key={s.path}>
                <NavLink to={s.path} className="settings-nav__link">
                  <SettingsIcon name={sectionIcon(s.path)} />
                  <span className="settings-nav__name">{t(s.titleKey)}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** «Sozlama qidirish…» (manba 4): nom va izoh bo'yicha filtr. Yorliq ekran o'quvchi uchun saqlanadi. */
export function SectionSearch({
  value,
  onChange,
  onKeyDown,
}: {
  value: string;
  onChange: (value: string) => void;
  /** E-09: Enter — birinchi natijaga o'tish, ↓ — natijalar ro'yxatiga. */
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const { t } = useTranslation('settings');
  return (
    <div className="settings-search">
      <Field label={t('search.label')}>
        {(control) => (
          <span className="settings-search__box">
            <SettingsIcon name="search" className="settings-search__icon" />
            <Input
              {...control}
              type="search"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t('search.placeholder')}
            />
          </span>
        )}
      </Field>
    </div>
  );
}
