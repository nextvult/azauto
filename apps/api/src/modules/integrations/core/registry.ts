import type { IntegrationKind } from '@azauto/shared';
import type { ServiceActor } from '../../../lib/actor.js';
import type { IntegrationRow } from './integrations.service.js';

/**
 * 9-modul ichki registrlari: har integratsiya (telegram, sms, payments, meta, telephony…) o'z
 * ishlovchisini shu yerga qo'yadi, umumiy yo'llar (`/integrations/:id/verify`, `DELETE`,
 * `/dev/simulate/*`, inbox worker, davriy ishlar) ularni nomi bo'yicha chaqiradi.
 */

// --- Inbox ishlovchilari (kanal bo'lmagan provayderlar, 9.2.3) ---

export interface InboxItem {
  id: string;
  provider: string;
  integrationId: string | null;
  accountId: string | null;
  dedupeKey: string;
  payload: unknown;
  attempts: number;
}
/** Xato tashlasa BullMQ qayta urinadi (5 marta), oxirida `FAILED`. `'SKIPPED'` qaytarsa — o'tkazildi. */
export type InboxHandler = (item: InboxItem) => Promise<void | 'SKIPPED'>;

const inboxHandlers = new Map<string, InboxHandler>();
export function registerInboxHandler(provider: string, fn: InboxHandler): void {
  inboxHandlers.set(provider, fn);
}
export function getInboxHandler(provider: string): InboxHandler | undefined {
  return inboxHandlers.get(provider);
}

// --- Ulanishni tekshirish va uzish (`POST /:id/verify`, `DELETE /:id`) ---

export type VerifyResult =
  { ok: true; details?: Record<string, unknown> } | { ok: false; code: string };
const verifiers = new Map<IntegrationKind, (row: IntegrationRow) => Promise<VerifyResult>>();
const disconnectors = new Map<
  IntegrationKind,
  (row: IntegrationRow, actor: ServiceActor) => Promise<void>
>();

export function registerVerifier(
  kind: IntegrationKind,
  fn: (row: IntegrationRow) => Promise<VerifyResult>,
) {
  verifiers.set(kind, fn);
}
export function getVerifier(kind: IntegrationKind) {
  return verifiers.get(kind);
}
/** Provayderda uzish (`deleteWebhook`, `logOut`, obunani bekor qilish). Xatosi uzishni to'xtatmaydi. */
export function registerDisconnector(
  kind: IntegrationKind,
  fn: (row: IntegrationRow, actor: ServiceActor) => Promise<void>,
) {
  disconnectors.set(kind, fn);
}
export function getDisconnector(kind: IntegrationKind) {
  return disconnectors.get(kind);
}

// --- Simulyatsiya (9.2.7): `POST /api/v1/dev/simulate/{name}` ---

export type Simulator = (body: unknown, actor: ServiceActor) => Promise<unknown>;
const simulators = new Map<string, Simulator>();
export function registerSimulator(name: string, fn: Simulator): void {
  simulators.set(name, fn);
}
export function getSimulator(name: string): Simulator | undefined {
  return simulators.get(name);
}

// --- Davriy va bir martalik fon ishlari (`integrations` navbati) ---

export interface JobCtx {
  attemptsMade: number;
  final: boolean;
}
export interface IntegrationJobDef {
  name: string;
  /** `ctx.final` — oxirgi urinish (xato bo'lsa qayta urinilmaydi). */
  handler: (data: Record<string, unknown>, ctx: JobCtx) => Promise<unknown>;
  /** Takrorlanish (ms). Berilmasa faqat qo'lda/hodisa bilan qo'yiladi. */
  everyMs?: number;
  attempts?: number;
}
const jobs = new Map<string, IntegrationJobDef>();
export function registerIntegrationJob(def: IntegrationJobDef): void {
  jobs.set(def.name, def);
}
export function getIntegrationJob(name: string): IntegrationJobDef | undefined {
  return jobs.get(name);
}
export function listIntegrationJobs(): IntegrationJobDef[] {
  return [...jobs.values()];
}
