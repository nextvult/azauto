import type {
  AutoMessageCreateBody,
  AutoMessagePatchBody,
  AutomationRuleDetail,
  AutomationRulesResponse,
  FollowUpChainsResponse,
  Segment,
} from '@azauto/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import { settingsKeys } from '@/api/keys';
import { useSegment } from '@/app/segmentStore';
import * as api from './api';
import { automationKeys } from './keys';

/** Panel javobi backendda 30 s keshlanadi (6.7); socket hodisasi bilan bekor qilinadi. */
const RULES_STALE_MS = 30_000;
const CHAIN_STALE_MS = 60_000;

export function useRules() {
  return useQuery<AutomationRulesResponse, ApiError>({
    queryKey: automationKeys.rules,
    queryFn: ({ signal }) => api.fetchRules(signal),
    staleTime: RULES_STALE_MS,
  });
}

export function useRule(key: string | null) {
  return useQuery<AutomationRuleDetail, ApiError>({
    queryKey: automationKeys.rule(key ?? ''),
    queryFn: ({ signal }) => api.fetchRule(key ?? '', signal),
    enabled: key !== null,
  });
}

/** Yoqish/o'chirish va quruq rejim (`version` bilan, 409 → qayta olish). */
export function usePatchRule() {
  const qc = useQueryClient();
  return useMutation<
    AutomationRuleDetail,
    ApiError,
    { key: string; enabled?: boolean; dryRun?: boolean; version: number }
  >({
    mutationFn: ({ key, ...body }) => api.patchRule(key, body),
    onSuccess: (detail) => {
      qc.setQueryData(automationKeys.rule(detail.key), detail);
      void qc.invalidateQueries({ queryKey: automationKeys.rules });
    },
    onError: (e, v) => {
      if (e.code === 'CONFLICT') {
        void qc.invalidateQueries({ queryKey: automationKeys.rules });
        void qc.invalidateQueries({ queryKey: automationKeys.rule(v.key) });
      }
    },
  });
}

export function useRunRule() {
  const qc = useQueryClient();
  return useMutation<{ runId: string }, ApiError, string>({
    mutationFn: (key) => api.runRule(key),
    onSuccess: (_r, key) => void qc.invalidateQueries({ queryKey: automationKeys.rule(key) }),
  });
}

export function usePreviewRule() {
  return useMutation({ mutationFn: (key: string) => api.previewRule(key) });
}

export function useClientAutomation(clientId: string) {
  const segment = useSegment();
  return useQuery({
    queryKey: automationKeys.client(segment, clientId),
    queryFn: ({ signal }) => api.fetchClientAutomation(clientId, segment, signal),
  });
}

// --- Avtoxabarlar (6.6.14) ---

export function useAutoMessages(segment: Segment) {
  return useQuery({
    queryKey: automationKeys.autoMessages(segment),
    queryFn: ({ signal }) => api.fetchAutoMessages(segment, signal),
  });
}

export type AutoMessageSave =
  | { kind: 'create'; body: AutoMessageCreateBody }
  | { kind: 'update'; id: string; body: AutoMessagePatchBody };

export function useSaveAutoMessage(segment: Segment) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: AutoMessageSave) =>
      s.kind === 'create'
        ? api.createAutoMessage(segment, s.body)
        : api.updateAutoMessage(segment, s.id, s.body),
    onSettled: () => qc.invalidateQueries({ queryKey: automationKeys.autoMessages(segment) }),
  });
}

export function useUploadAttachment() {
  return useMutation({ mutationFn: (file: File) => api.uploadAttachment(file) });
}

// --- Doska kartochkasidagi zanjir qadami (F.8.2): bir kadrdagi kartochkalar bitta so'rovda ---

type ChainItem = FollowUpChainsResponse['items'][number];
type Pending = { resolve: (v: ChainItem | null) => void; reject: (e: unknown) => void };

/** Backend chegarasi: bitta so'rovda ≤ 200 murojaat (`followUpChainsQuery`). */
export const CHAIN_BATCH_MAX = 200;
const batches = new Map<Segment, Map<string, Pending[]>>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function flushChains(): void {
  flushTimer = null;
  const all = [...batches.entries()];
  batches.clear();
  for (const [segment, waiting] of all) {
    const ids = [...waiting.keys()];
    for (let i = 0; i < ids.length; i += CHAIN_BATCH_MAX) {
      const chunk = ids.slice(i, i + CHAIN_BATCH_MAX);
      api.fetchFollowUpChains(chunk, segment).then(
        (r) => {
          const byDeal = new Map(r.items.map((x) => [x.dealId, x] as const));
          for (const id of chunk)
            for (const p of waiting.get(id) ?? []) p.resolve(byDeal.get(id) ?? null);
        },
        (e: unknown) => {
          for (const id of chunk) for (const p of waiting.get(id) ?? []) p.reject(e);
        },
      );
    }
  }
}

/** Bitta murojaat zanjiri; chaqiruvlar shu kadr ichida yig'ilib bitta `GET` bo'lib ketadi. */
export function loadChain(segment: Segment, dealId: string): Promise<ChainItem | null> {
  return new Promise((resolve, reject) => {
    let seg = batches.get(segment);
    if (!seg) batches.set(segment, (seg = new Map<string, Pending[]>()));
    const list = seg.get(dealId) ?? [];
    list.push({ resolve, reject });
    seg.set(dealId, list);
    flushTimer ??= setTimeout(flushChains, 0);
  });
}

/** Zanjir faqat donada (6.6.3 `segment: RETAIL`) — optom doskasida so'rov ketmaydi. */
export function useDealChain(dealId: string) {
  const segment = useSegment();
  return useQuery({
    queryKey: automationKeys.chain(segment, dealId),
    queryFn: () => loadChain(segment, dealId),
    enabled: segment === 'RETAIL',
    staleTime: CHAIN_STALE_MS,
    meta: { silent: true },
  });
}

/**
 * Socket `follow_up_chain.changed`: payload to'liq bo'lsa kesh to'g'ridan-to'g'ri yoziladi (F.6.2),
 * aks holda shu murojaat qatori bekor qilinadi. `false` — yozilmadi (chaqiruvchi bekor qiladi).
 */
export function writeChain(
  qc: QueryClient,
  p: { dealId: string; status?: string; step?: number; nextStepAt?: string | null },
): boolean {
  const match = {
    predicate: (q: { queryKey: readonly unknown[] }) => isChainKey(q.queryKey, p.dealId),
  };
  if (!p.status || p.step === undefined) {
    void qc.invalidateQueries(match);
    return false;
  }
  const active = p.status === 'ACTIVE' || p.status === 'WAITING';
  const next: ChainItem | null =
    active && p.nextStepAt
      ? {
          dealId: p.dealId,
          status: p.status as ChainItem['status'],
          step: p.step,
          nextStepAt: p.nextStepAt,
        }
      : null;
  qc.setQueriesData<ChainItem | null>(match, () => next);
  return true;
}

function isChainKey(key: readonly unknown[], dealId: string): boolean {
  const ref = automationKeys.chain('RETAIL', dealId);
  return key.length === ref.length && key[0] === ref[0] && key[1] === ref[1] && key[3] === dealId;
}

// --- Eslatma SMS (6.6.16) ---

export function useReminderSms(taskId: string, enabled = true) {
  return useQuery({
    queryKey: automationKeys.reminderSms(taskId),
    queryFn: ({ signal }) => api.fetchReminderSms(taskId, signal),
    enabled,
    meta: { silent: true },
  });
}

export function useSendReminderSms(taskId: string) {
  const qc = useQueryClient();
  return useMutation<Awaited<ReturnType<typeof api.sendReminderSms>>, ApiError>({
    mutationFn: () => api.sendReminderSms(taskId),
    onSuccess: (s) => qc.setQueryData(automationKeys.reminderSms(taskId), s),
    onError: (e) => {
      if (e.code === 'REMINDER_SMS_ALREADY_SENT')
        void qc.invalidateQueries({ queryKey: automationKeys.reminderSms(taskId) });
    },
  });
}

// --- Sozlamalar ---

export function useSettingsList(segment: Segment) {
  return useQuery({
    queryKey: automationKeys.settings(segment),
    queryFn: ({ signal }) => api.fetchSettings(segment, signal),
  });
}

export function useSaveSettings(segment: Segment) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items: readonly api.SettingChange[]) => api.saveSettings(segment, items),
    onSuccess: () => qc.invalidateQueries({ queryKey: settingsKeys.all }),
  });
}

export function useCategories(enabled = true) {
  return useQuery({
    queryKey: automationKeys.categories,
    queryFn: ({ signal }) => api.fetchCategories(signal),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function resetForTests(): void {
  batches.clear();
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
}
