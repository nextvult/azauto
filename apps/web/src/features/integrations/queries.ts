import type { IntegrationKind, Segment } from '@azauto/shared';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
  type UseMutationOptions,
} from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import * as a from './api';
import { integrationSettingsKey, integrationsKeys as k } from './keys';

// F.5.3: 9-modul hook'lari. So'rovlar `silent` (xato sahifa/forma ichida ko'rsatiladi). Har
// mutatsiyadan keyin `['integrations']` bekor qilinadi: holat, akkauntlar, sanoqlar bir xil yangilanadi.

const silent = { silent: true } as const;

export const useIntegrations = (kind: IntegrationKind) =>
  useQuery<Awaited<ReturnType<typeof a.fetchIntegrations>>, ApiError>({
    queryKey: k.list(kind),
    queryFn: ({ signal }) => a.fetchIntegrations(kind, signal),
    meta: silent,
  });

export const useChannelAccounts = () =>
  useQuery({
    queryKey: k.channelAccounts,
    queryFn: ({ signal }) => a.fetchChannelAccounts(signal),
    meta: silent,
  });

export const useLeadSourceOptions = (segment: Segment) =>
  useQuery({
    queryKey: k.leadSources(segment),
    queryFn: ({ signal }) => a.fetchLeadSources(segment, signal),
    meta: silent,
    staleTime: 60_000,
  });

export const useIntegrationSettings = () =>
  useQuery<Awaited<ReturnType<typeof a.fetchSettingsList>>, ApiError>({
    queryKey: integrationSettingsKey,
    queryFn: ({ signal }) => a.fetchSettingsList(signal),
    meta: silent,
  });

export const useRule = (key: string) =>
  useQuery<a.RuleRow, ApiError>({
    queryKey: k.rule(key),
    queryFn: ({ signal }) => a.fetchRule(key, signal),
    meta: silent,
  });

export const useMetaApp = () =>
  useQuery({ queryKey: k.metaApp, queryFn: ({ signal }) => a.fetchMetaApp(signal), meta: silent });

export const useLeadForms = () =>
  useQuery({
    queryKey: k.leadForms,
    queryFn: ({ signal }) => a.fetchLeadForms(signal),
    meta: silent,
  });

export const usePermissionChecks = () =>
  useQuery({
    queryKey: k.permissionChecks,
    queryFn: ({ signal }) => a.fetchPermissionChecks(signal),
    meta: silent,
  });

export const useSmsStatus = () =>
  useQuery<Awaited<ReturnType<typeof a.fetchSmsStatus>>, ApiError>({
    queryKey: k.smsStatus,
    queryFn: ({ signal }) => a.fetchSmsStatus(signal),
    meta: silent,
  });

export const useSmsStats = () =>
  useQuery({
    queryKey: k.smsStats,
    queryFn: ({ signal }) => a.fetchSmsStats(signal),
    meta: silent,
  });

export const useAiStatus = () =>
  useQuery<Awaited<ReturnType<typeof a.fetchAiStatus>>, ApiError>({
    queryKey: k.aiStatus,
    queryFn: ({ signal }) => a.fetchAiStatus(signal),
    meta: silent,
  });

export const useSttStatus = () =>
  useQuery<Awaited<ReturnType<typeof a.fetchSttStatus>>, ApiError>({
    queryKey: k.sttStatus,
    queryFn: ({ signal }) => a.fetchSttStatus(signal),
    meta: silent,
  });

export const useDevices = () =>
  useQuery<Awaited<ReturnType<typeof a.fetchDevices>>, ApiError>({
    queryKey: k.devices,
    queryFn: ({ signal }) => a.fetchDevices(signal),
    meta: silent,
  });

/** APK hali yuklanmagan bo'lsa `404 TEL_APK_NOT_BUILT` — sahifa ogohlantirish ko'rsatadi. */
export const useApk = () =>
  useQuery<Awaited<ReturnType<typeof a.fetchApk>>, ApiError>({
    queryKey: k.apk,
    queryFn: ({ signal }) => a.fetchApk(signal),
    meta: silent,
    retry: false,
  });

export const useStaffOptions = () =>
  useQuery({
    queryKey: k.staff,
    queryFn: ({ signal }) => a.fetchStaffOptions(signal),
    meta: silent,
    staleTime: 60_000,
  });

export const useTelegramLinks = (enabled = true) =>
  useQuery<Awaited<ReturnType<typeof a.fetchTelegramLinks>>, ApiError>({
    queryKey: k.telegramLinks,
    queryFn: ({ signal }) => a.fetchTelegramLinks(signal),
    meta: silent,
    enabled,
  });

export const useCoachMonthly = (month: string) =>
  useQuery<Awaited<ReturnType<typeof a.fetchCoachMonthly>>, ApiError>({
    queryKey: k.coachMonthly(month),
    queryFn: ({ signal }) => a.fetchCoachMonthly(month, signal),
    meta: silent,
  });

/**
 * Umumiy mutatsiya: muvaffaqiyat yoki xatodan keyin `['integrations']` (va kerak bo'lsa boshqa
 * kalitlar) bekor qilinadi. Xato chaqiruvchi formada ko'rsatiladi (`silent`).
 */
export function useIntegrationMutation<TData, TVars>(
  mutationFn: (vars: TVars) => Promise<TData>,
  o: { also?: QueryKey[] } & Pick<UseMutationOptions<TData, ApiError, TVars>, 'onSuccess'> = {},
) {
  const qc = useQueryClient();
  return useMutation<TData, ApiError, TVars>({
    mutationFn,
    meta: silent,
    onSuccess: o.onSuccess,
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: k.root }),
        ...(o.also ?? []).map((queryKey) => qc.invalidateQueries({ queryKey })),
      ]);
    },
  });
}

export const useSaveSettings = () =>
  useIntegrationMutation(a.patchSettingsList, { also: [['settings']] });
