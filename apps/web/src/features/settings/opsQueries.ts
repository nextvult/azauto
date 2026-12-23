import {
  backupDownloadLinkResponse,
  backupRunStartedResponse,
  backupRunsResponse,
  backupStatusResponse,
  dataEntitiesResponse,
  dataJobSchema,
  dataJobsResponse,
  jobIdResponse,
  monitorIgnoreResponse,
  printJobSchema,
  queuedResponse,
  systemCleanupResponse,
  systemStatusResponse,
  systemSummaryResponse,
  type BackupRun,
  type BackupStatusResponse,
  type DataEntitiesResponse,
  type DataJob,
  type PrintJob,
  type SystemCleanupResponse,
  type SystemStatusResponse,
  type SystemSummaryResponse,
} from '@azauto/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import { useInfiniteList } from '@/lib/infinite';
import { backupKeys, dataKeys, printKeys, systemKeys } from './keys';

// ---------- Tizim holati (7.7.8) ----------

/** Manba 01: 7 — «brauzer ham har 10 daqiqada yangilab turadi»; socket `monitor.updated` darhol. */
const MONITOR_REFRESH_MS = 10 * 60_000;

export function useSystemStatus() {
  return useQuery<SystemStatusResponse, ApiError>({
    queryKey: systemKeys.status,
    queryFn: ({ signal }) => api.get('/system/status', { signal, schema: systemStatusResponse }),
    refetchInterval: MONITOR_REFRESH_MS,
  });
}

/** Yuqori paneldagi belgi (faqat `monitor.read`, manba 01: 3.2 «faqat muammo bo'lsa»). */
export function useSystemSummary() {
  const allowed = usePermission('monitor.read');
  return useQuery<SystemSummaryResponse, ApiError>({
    queryKey: systemKeys.summary,
    queryFn: ({ signal }) =>
      api.get('/system/status/summary', { signal, schema: systemSummaryResponse }),
    enabled: allowed,
    refetchInterval: MONITOR_REFRESH_MS,
    staleTime: 60_000,
  });
}

export function useSystemCleanup() {
  return useQuery<SystemCleanupResponse, ApiError>({
    queryKey: systemKeys.cleanup,
    queryFn: ({ signal }) => api.get('/system/cleanup', { signal, schema: systemCleanupResponse }),
  });
}

/** «Hozir tekshirish» (`monitor.manage`): `202`, natija `monitor.updated` bilan keladi. */
export function useCheckNow() {
  const qc = useQueryClient();
  return useMutation<unknown, ApiError, void>({
    mutationFn: () => api.post('/system/status/check', { schema: queuedResponse }),
    onSettled: () => qc.invalidateQueries({ queryKey: systemKeys.all }),
  });
}

/** «Kuzatmaslik» / «Kuzatishni yoqish» (7.7.7). */
export function useIgnoreCheck() {
  const qc = useQueryClient();
  return useMutation<unknown, ApiError, { key: string; subject?: string; ignored: boolean }>({
    mutationFn: (body) => api.put('/system/status/ignore', { body, schema: monitorIgnoreResponse }),
    onSettled: () => qc.invalidateQueries({ queryKey: systemKeys.all }),
  });
}

// ---------- Zaxira (7.8.8) ----------

export function useBackupStatus() {
  return useQuery<BackupStatusResponse, ApiError>({
    queryKey: backupKeys.status,
    queryFn: ({ signal }) => api.get('/backups/status', { signal, schema: backupStatusResponse }),
  });
}

export function useBackupRuns() {
  return useInfiniteList<BackupRun>({
    queryKey: backupKeys.list,
    path: '/backups',
    limit: 20,
    schema: backupRunsResponse,
  });
}

export function useRunBackup() {
  const qc = useQueryClient();
  return useMutation<unknown, ApiError, void>({
    mutationFn: () => api.post('/backups/run', { schema: backupRunStartedResponse }),
    onSettled: () => qc.invalidateQueries({ queryKey: backupKeys.all }),
  });
}

/**
 * Yuklab olish: zaxira katta bo'lishi mumkin — `Blob` emas, 5 daqiqalik bir martalik imzolangan
 * havola (`POST …/download-link`) bilan brauzerning o'z yuklab olishi (xotiraga yig'ilmaydi).
 */
export function useBackupDownload() {
  return useMutation<{ url: string }, ApiError, string>({
    mutationFn: (id) =>
      api.post(`/backups/${id}/download-link`, { schema: backupDownloadLinkResponse }),
  });
}

// ---------- Import va eksport (7.9) ----------

export function useDataEntities() {
  return useQuery<DataEntitiesResponse, ApiError>({
    queryKey: dataKeys.entities,
    queryFn: ({ signal }) => api.get('/data/entities', { signal, schema: dataEntitiesResponse }),
    staleTime: 5 * 60_000,
  });
}

export function useDataJobs() {
  return useInfiniteList<DataJob>({
    queryKey: dataKeys.jobs,
    path: '/data/jobs',
    limit: 20,
    schema: dataJobsResponse,
  });
}

export function useStartImport() {
  const qc = useQueryClient();
  return useMutation<unknown, ApiError, { entity: string; options: object; file: File }>({
    mutationFn: ({ entity, options, file }) => {
      // Backend `entity` va `options` ni fayldan OLDIN o'qiydi (oqim bilan yoziladi, 7.9.5).
      const fd = new FormData();
      fd.append('entity', entity);
      fd.append('options', JSON.stringify(options));
      fd.append('file', file);
      return api.post('/data/imports', { body: fd, schema: jobIdResponse });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: dataKeys.jobs }),
  });
}

export function useStartExport() {
  const qc = useQueryClient();
  return useMutation<unknown, ApiError, string>({
    mutationFn: (entity) => api.post('/data/exports', { body: { entity }, schema: jobIdResponse }),
    onSettled: () => qc.invalidateQueries({ queryKey: dataKeys.jobs }),
  });
}

export function useJobAction() {
  const qc = useQueryClient();
  return useMutation<unknown, ApiError, { id: string; action: 'apply' | 'cancel' }>({
    mutationFn: ({ id, action }) =>
      action === 'apply'
        ? api.post(`/data/jobs/${id}/apply`, { schema: dataJobSchema })
        : api.post(`/data/jobs/${id}/cancel`),
    onSettled: () => qc.invalidateQueries({ queryKey: dataKeys.jobs }),
  });
}

/** Fayllar `Authorization` bilan (`Blob`), CSV — kichik/o'rtacha (7.9.8). */
export function downloadDataFile(path: string): Promise<Blob> {
  return api.download(path);
}

// ---------- Chop etish (7.10) ----------

export function useStartPrint() {
  return useMutation<
    { jobId: string },
    ApiError,
    { type: string; params: object; locale?: string }
  >({
    mutationFn: (body) => api.post('/print/jobs', { body, schema: jobIdResponse }),
  });
}

/** Ish holati: `print.job.updated` kelguncha 2 s da so'raladi (socket uzilgan bo'lsa ham tugaydi). */
export function usePrintJob(id: string | null) {
  return useQuery<PrintJob, ApiError>({
    queryKey: printKeys.job(id ?? ''),
    queryFn: ({ signal }) => api.get(`/print/jobs/${id}`, { signal, schema: printJobSchema }),
    enabled: !!id,
    refetchInterval: (q) =>
      q.state.data && (q.state.data.status === 'DONE' || q.state.data.status === 'FAILED')
        ? false
        : 2000,
  });
}

export function downloadPrintFile(id: string): Promise<Blob> {
  return api.download(`/print/jobs/${id}/file`);
}
