import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Field, Input } from '@/ui';
import { SettingsIcon } from '../icons';
import { sectionIcon } from '../sectionIcons';
import { groupSections, type SettingsSection } from '../sections';

/**
 * Bo'limlar guruhlar bo'yicha (manba 4 tartibi). `nav` — ichki sahifaning chap menyusi (ikonka + nom,
 * guruhda sanoq); `index` — `/settings` ro'yxati (kartochkalar: ikonka, nom, izoh). Havola matni
 * faqat bo'lim nomi; butun kartochka bosiladi (havolaning `::after` qatlami).
 */
export function SectionLinks({
  sections,
  variant = 'index',
}: {
  sections: readonly SettingsSection[];
  variant?: 'nav' | 'index';
}) {
  const { t } = useTranslation('settings');
  return (
    <>
      {groupSections(sections).map(({ group, sections: list }) => (
        <section
          key={group}
          // Chap menyudagi guruh — landmark emas (`group`): sahifadagi bir xil nomli kartochka bilan
          // `landmark-unique` to'qnashmasin (axe; masalan «Umumiy» — Lid manbalari).
          role={variant === 'nav' ? 'group' : undefined}
          aria-label={t(`groups.${group}`)}
          className={`settings-group settings-group--${variant}`}
        >
          <div className="settings-group__head">
            <h2>{t(`groups.${group}`)}</h2>
            {variant === 'nav' && (
              <span className="settings-group__count" aria-hidden="true">
                {list.length}
              </span>
            )}
          </div>
          <ul>
            {list.map((s) =>
              variant === 'nav' ? (
                <li key={s.path}>
                  <NavLink to={s.path} className="settings-nav__link">
                    <SettingsIcon name={sectionIcon(s.path)} />
                    <span className="settings-nav__name">{t(s.titleKey)}</span>
                  </NavLink>
                </li>
              ) : (
                <li key={s.path} className="settings-tile">
                  <span className="settings-tile__icon">
                    <SettingsIcon name={sectionIcon(s.path)} />
                  </span>
                  <span className="settings-tile__text">
                    <NavLink to={s.path} className="settings-tile__link">
                      {t(s.titleKey)}
                    </NavLink>
                    <span className="settings-hint">{t(s.descriptionKey)}</span>
                  </span>
                </li>
              ),
            )}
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
}: {
  value: string;
  onChange: (value: string) => void;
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
              placeholder={t('search.placeholder')}
            />
          </span>
        )}
      </Field>
    </div>
  );
}
