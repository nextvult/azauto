import type { Segment } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/ui';
import { CfIcon } from '../icons';
import { namedRows, type FieldRow } from '../model';

/**
 * «Kartada shunday ko'rinadi» (manba 4.10): mijoz kartasidagi qo'shimcha maydonlar namunasi —
 * tanlangan segment uchun (umumiy + shu segmentniki). Faqat ko'rinish: haqiqiy boshqaruv elementi
 * yo'q (fokus va label qidiruvlari tahrir maydonlari bilan aralashmasin).
 */
export function CardPreview({ rows, segment }: { rows: readonly FieldRow[]; segment: Segment }) {
  const { t } = useTranslation('customFields');
  const visible = namedRows(rows).filter((r) => r.segment === null || r.segment === segment);
  return (
    <section className="cf-preview settings-card" aria-label={t('preview.title')}>
      <div className="settings-card__head">
        <p className="cf-preview__caption settings-card__title">
          <CfIcon name="eye" />
          {t('preview.title')}
        </p>
      </div>
      <div className="cf-preview__card">
        {visible.length === 0 ? (
          <p className="cf-hint">{t('preview.empty')}</p>
        ) : (
          <dl className="cf-preview__list">
            {visible.map((r) => (
              <div key={r.uid} className="cf-preview__row">
                <dt>{r.name}</dt>
                <dd>
                  {r.type === 'BOOLEAN' ? (
                    <Badge>{t('preview.sample.BOOLEAN')}</Badge>
                  ) : r.type === 'SELECT' ? (
                    r.options.join(' · ') || t('preview.sample.SELECT')
                  ) : (
                    t(`preview.sample.${r.type}`)
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}
