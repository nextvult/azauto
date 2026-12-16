import { useTranslation } from 'react-i18next';
import type { FormDraft } from '../formModel';
import { LsIcon } from '../icons';

/**
 * Oldindan ko'rish (F.8.1 «forma konstruktori»): mijoz ko'radigan ochiq forma (`/f/:slug`)ning
 * soddalashtirilgan nusxasi. Haqiqiy boshqaruv elementlari yo'q (fokus va testdagi label
 * qidiruvlari konstruktor maydonlari bilan aralashmasin) — faqat ko'rinish.
 */
export function FormPreview({ form }: { form: FormDraft }) {
  const { t } = useTranslation('leadSources');
  return (
    <section className="ls-preview" aria-label={t('preview.title')}>
      <p className="ls-preview__caption">
        <LsIcon name="eye" />
        {t('preview.title')}
      </p>
      <div className="ls-preview__card">
        <p className="ls-preview__title">{form.title}</p>
        {form.description && <p className="ls-preview__description">{form.description}</p>}
        {form.fields.map((f) => (
          <div key={f.uid} className="ls-preview__field">
            <span>
              {f.label}
              {f.required && <span aria-hidden="true"> {t('preview.requiredMark')}</span>}
            </span>
            <div
              className={
                f.type === 'TEXTAREA' ? 'ls-preview__box ls-preview__box--tall' : 'ls-preview__box'
              }
            >
              {f.type === 'PHONE' ? t('preview.phonePrefix') : null}
            </div>
          </div>
        ))}
        <div className="ls-preview__button">{form.buttonText}</div>
      </div>
    </section>
  );
}
