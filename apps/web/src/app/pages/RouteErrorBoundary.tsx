import type { ReactNode } from 'react';
import { isRouteErrorResponse, useLocation, useNavigate, useRouteError } from 'react-router';
import { isApiError } from '@/api/errors';
import { ErrorState } from '@/ui';
import { StatusPage } from './StatusPage';

/**
 * F.14.1: har marshrutdagi xato chegarasi — «Nimadir xato ketdi» + `requestId` + qayta urinish.
 * Qayta urinish shu manzilga qayta o'tadi: router xato holatini tozalaydi va lazy chunk'ni
 * qaytadan yuklaydi (sahifa to'liq qayta yuklanmaydi, xotiradagi token yo'qolmaydi).
 */
export function RouteErrorBoundary(): ReactNode {
  const error = useRouteError();
  const navigate = useNavigate();
  const location = useLocation();
  const requestId = isApiError(error) ? error.requestId : undefined;

  if (import.meta.env.DEV && !isRouteErrorResponse(error)) console.error(error);

  return (
    <StatusPage icon="alert">
      {/* ErrorState o'zi «Nimadir xato ketdi» (common:error.title) va requestId ni ko'rsatadi. */}
      <ErrorState
        requestId={requestId}
        onRetry={() => void navigate(location, { replace: true })}
      />
    </StatusPage>
  );
}
