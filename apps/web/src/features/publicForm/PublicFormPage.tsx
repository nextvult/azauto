import { useParams } from 'react-router';
import { PublicForm } from './PublicForm';

/**
 * `/f/:slug` marshrut sahifasi (F.8.1, F.8.4): Shell va auth guard'laridan TASHQARIDA. Router'dan
 * faqat `slug` olinadi; qolgani router'siz `PublicForm` da (alohida kirish nuqtasi ham uni ishlatadi).
 */
export default function PublicFormPage() {
  const { slug } = useParams();
  return <PublicForm key={slug} slug={slug} />;
}
