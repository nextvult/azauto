import type { ReactNode } from 'react';
import { isRouteErrorResponse, useLocation, useNavigate, useRouteError } from 'react-router';
import { isApiError } from '@/api/errors';
import { reloadPage } from '@/app/layout/useBanners';
import { ChunkLoadError } from '@/app/chunkLoadError';
import { flushAllAutosaves } from '@/lib/autosave';
import { ErrorState } from '@/ui';
import { StatusPage } from './StatusPage';

/**
 * F.14.1: har marshrutdagi xato chegarasi — «Nimadir xato ketdi» + `requestId` + qayta urinish.
 * Qayta urinish shu manzilga qayta o'tadi: router xato holatini tozalaydi (sahifa to'liq qayta
 * yuklanmaydi, xotiradagi token yo'qolmaydi). Sahifa kodi yuklanmagan bo'lsa (`ChunkLoadError`) —
 * sahifa qayta yuklanadi.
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
        onRetry={() => {
          // Chunk xatosi: router uni qayta yuklamaydi — sahifa qayta yuklanadi (avval kiritilganlar yuboriladi).
          if (error instanceof ChunkLoadError) void flushAllAutosaves().finally(reloadPage);
          else void navigate(location, { replace: true });
        }}
      />
    </StatusPage>
  );
}
