import { useTranslation } from 'react-i18next';
import { Link } from '../router';

/** 8.3.6: kirmagan mijozga — «Buyurtmalaringizni ko'rish uchun kiring». */
export function SignInPrompt({ next }: { next: string }) {
  const { t } = useTranslation('shopfront');
  return (
    <div className="sf-panel" role="status">
      <p>{t('auth.required')}</p>
      <Link
        to={`login?next=${encodeURIComponent(next)}`}
        className="ui-button"
        data-variant="primary"
      >
        {t('auth.signIn')}
      </Link>
    </div>
  );
}
