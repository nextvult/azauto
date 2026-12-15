import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { groupSections, type SettingsSection } from '../sections';

/** Bo'limlar guruhlar bo'yicha (manba 4 tartibi). Ro'yxat sahifasida ham, ichki navigatsiyada ham. */
export function SectionLinks({
  sections,
  withDescriptions = false,
}: {
  sections: readonly SettingsSection[];
  withDescriptions?: boolean;
}) {
  const { t } = useTranslation('settings');
  return (
    <>
      {groupSections(sections).map(({ group, sections: list }) => (
        <section key={group} aria-label={t(`groups.${group}`)} className="settings-group">
          <h2>{t(`groups.${group}`)}</h2>
          <ul>
            {list.map((s) => (
              <li key={s.path}>
                <NavLink to={s.path}>{t(s.titleKey)}</NavLink>
                {withDescriptions && <p className="settings-hint">{t(s.descriptionKey)}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
