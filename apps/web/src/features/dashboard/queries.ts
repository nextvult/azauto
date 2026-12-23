import {
  dashboardResponse,
  dashboardTeamResponse,
  type DashboardResponse,
  type DashboardTeamResponse,
} from '@azauto/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { dashboardKeys } from './keys';

/** 7.5.1: server 20 s keshlaydi; frontend 60 s da yangilaydi va socket hodisalarida bekor qiladi. */
const live = { staleTime: 20_000, refetchInterval: 60_000 } as const;

/** `GET /dashboard` — rolga mos bloklar (7.5.2). */
export function useDashboard() {
  const segment = useSegment();
  return useQuery<DashboardResponse, ApiError>({
    queryKey: dashboardKeys.home(segment),
    queryFn: ({ signal }) => api.get('/dashboard', { signal, schema: dashboardResponse }),
    ...live,
  });
}

/** `GET /dashboard/team` — jamoa holati jadvali (`dashboard.team`, admin; 7.5.4). */
export function useDashboardTeam() {
  const segment = useSegment();
  const allowed = usePermission('dashboard.team');
  return useQuery<DashboardTeamResponse, ApiError>({
    queryKey: dashboardKeys.team(segment),
    queryFn: ({ signal }) => api.get('/dashboard/team', { signal, schema: dashboardTeamResponse }),
    enabled: allowed,
    ...live,
  });
}
