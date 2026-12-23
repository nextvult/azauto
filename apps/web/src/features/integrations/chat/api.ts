import { z } from 'zod';
import { api } from '@/api/client';

// Chat va qo'ng'iroq yo'llari (2-modul `…/ai/*`, `messages/:id/transcribe` — 2.15; 9-modul
// `coach/calls/*`, `telephony/dial`, `clients/:id/call-result` — 9.10.5, 9.10.6, 9.13.2).

const textResponse = z.object({ text: z.string() });
const summarizeResponse = z.object({
  text: z.string(),
  pendingTranscriptions: z.number().int().optional(),
});
const extractResponse = z.object({ applied: z.record(z.string(), z.unknown()) });

export const aiSuggest = (clientId: string, body: { hint?: string; targetKey?: string }) =>
  api.post(`/conversations/${clientId}/ai/suggest`, { body, schema: textResponse });
export const aiSummarize = (clientId: string) =>
  api.post(`/conversations/${clientId}/ai/summarize`, { body: {}, schema: summarizeResponse });
export const aiExtract = (clientId: string) =>
  api.post(`/conversations/${clientId}/ai/extract`, { body: {}, schema: extractResponse });

export const transcribeMessage = (messageId: string) =>
  api.post(`/messages/${messageId}/transcribe`, {
    schema: z.object({ status: z.literal('PENDING') }),
  });

const improvement = z.union([
  z.string(),
  z.object({ text: z.string(), example: z.string().nullish() }),
]);
export const callEvaluationSchema = z.object({
  callId: z.string(),
  score: z.number(),
  tone: z.number(),
  clarity: z.number(),
  talkShareStaff: z.number(),
  talkShareClient: z.number(),
  outcome: z.string(),
  strengths: z.array(z.string()).catch([]),
  improvements: z.array(improvement).catch([]),
  summary: z.string(),
  createdAt: z.string(),
});
export type CallEvaluation = z.infer<typeof callEvaluationSchema>;

export const fetchCallEvaluation = (callId: string, signal?: AbortSignal) =>
  api.get(`/coach/calls/${callId}`, { signal, schema: callEvaluationSchema });

export const evaluateCall = (callId: string) =>
  api.post(`/coach/calls/${callId}/evaluate`, {
    schema: z.object({ status: z.string(), reason: z.string().optional() }).passthrough(),
  });

const dialResponse = z.union([
  z.object({ mode: z.literal('SOFTPHONE'), uri: z.string() }),
  z.object({ mode: z.enum(['DEVICE', 'PBX']), commandId: z.string() }),
]);
export type DialResult = z.infer<typeof dialResponse>;

export const dial = (body: {
  clientId: string;
  phone: string;
  interventionReason?: { code: string; comment?: string };
}) => api.post('/telephony/dial', { body: { ...body, via: 'AUTO' }, schema: dialResponse });

export const CALL_OUTCOMES = ['TALKED', 'NO_ANSWER', 'BUSY', 'OTHER'] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];

export const postCallResult = (
  clientId: string,
  body: { outcome: CallOutcome; comment?: string; nextContactAt?: string },
) =>
  api.post(`/clients/${clientId}/call-result`, {
    body,
    schema: z.object({ ok: z.literal(true), taskId: z.string().optional() }),
  });

const clientPhones = z.object({
  phones: z.array(z.object({ e164: z.string(), isPrimary: z.boolean() })),
});
export const fetchClientPhones = (clientId: string, signal?: AbortSignal) =>
  api.get(`/clients/${clientId}`, { signal, schema: clientPhones });
