import { useCallback, useEffect, useState } from 'react';
import { isApiError } from '@/api/errors';
import { getPublicForm } from './api';
import { isValidSlug, type PublicFormView } from './model';

export type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; form: PublicFormView }
  | { status: 'notFound' }
  | { status: 'error' };

/**
 * Formani yuklash. ATAYLAB TanStack Query'siz (F.8.4 / F.14.1: ochiq forma Shell, auth, socket va
 * QueryClient'siz alohida yengil bundle): bitta so'rov, kesh va qayta so'rov kerak emas.
 * `slug` o'zgarsa komponent qayta yaratiladi (chaqiruvchi `key={slug}` beradi).
 */
export function usePublicForm(slug: string | undefined): {
  state: LoadState;
  retry: () => void;
  markNotFound: () => void;
} {
  const valid = isValidSlug(slug);
  const [state, setState] = useState<LoadState>(() =>
    valid ? { status: 'loading' } : { status: 'notFound' },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isValidSlug(slug)) return;
    const ctrl = new AbortController();
    getPublicForm(slug, ctrl.signal).then(
      (form) => setState(form ? { status: 'ready', form } : { status: 'notFound' }),
      (err: unknown) => {
        if (ctrl.signal.aborted) return;
        // 404 `FORM_NOT_FOUND`: o'chirilgan, to'xtatilgan (❚❚) yoki yo'q forma (manba 3.4).
        const notFound = isApiError(err) && err.status === 404;
        setState(notFound ? { status: 'notFound' } : { status: 'error' });
      },
    );
    return () => ctrl.abort();
  }, [slug, attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);
  const markNotFound = useCallback(() => setState({ status: 'notFound' }), []);

  return { state, retry, markNotFound };
}
