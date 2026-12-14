import type { Job } from 'bullmq';
import type { RevokeReason, Role } from '@azauto/shared';
import { logger } from './logger.js';
import { afterCommit, isManagedTx, type Tx } from './prisma.js';
import { getQueue, QUEUES } from './queue.js';

/**
 * Ichki hodisa shinasi (A.1.8, 1.16.1).
 *
 * Tinglovchi turlari:
 * - `sync` — emit qiluvchining tranzaksiyasi (`tx`) ichida, ketma-ket bajariladi. Xato bersa
 *   butun amal bekor bo'ladi. `tx` berilmagan emit'da `ctx.tx` — `undefined`.
 * - `afterCommit` — shu jarayonda, commit'dan keyin (socket, kesh). Xatosi amalni bekor qilmaydi.
 * - `async` — BullMQ orqali worker jarayonida, commit'dan keyin. Har tinglovchi alohida job
 *   (alohida qayta urinish). Payload JSON bo'lishi shart (Date → ISO satr).
 *
 * Hodisa turlari `DomainEvents` interfeysida. Boshqa modul o'z hodisalarini
 * `declare module '.../lib/domainEvents.js' { interface DomainEvents { ... } }` bilan qo'shadi.
 */
export interface DomainEvents {
  'session.revoked': { sessionId: string; userId: string; reason: RevokeReason };
  'user.created': { userId: string; role: Role; isActive: boolean };
  /** S.4.1: faqat o'zgargan maydonlar (yangi qiymati bilan). */
  'user.updated': {
    userId: string;
    changes: { role?: Role; isActive?: boolean; name?: string; locale?: string; login?: string };
  };
  'user.deleted': { userId: string };
  'settings.updated': { keys: string[] };
}

export type DomainEventName = Extract<keyof DomainEvents, string>;

export interface ListenerContext {
  event: string;
  /** Faqat `sync` tinglovchida va emit `tx` bilan chaqirilgan bo'lsa. */
  tx?: Tx;
  /** Faqat `async` tinglovchida: BullMQ job. */
  job?: Job;
}

export type Listener<E extends DomainEventName> = (
  payload: DomainEvents[E],
  ctx: ListenerContext,
) => unknown;

type Mode = 'sync' | 'afterCommit' | 'async';

interface Registered {
  id: string;
  mode: Mode;
  handler: (payload: unknown, ctx: ListenerContext) => unknown;
}

const registry = new Map<string, Registered[]>();

export interface DomainEventJobData {
  event: string;
  listenerId: string;
  payload: unknown;
  emittedAt: string;
}

export interface OnOptions {
  /** Noyob nom (`modul.vazifa`). `async` uchun majburiy: worker tinglovchini shu bo'yicha topadi. */
  id?: string;
  mode?: Mode;
}

let anonymousSeq = 0;

function on<E extends DomainEventName>(
  event: E,
  handler: Listener<E>,
  opts: OnOptions = {},
): () => void {
  const mode = opts.mode ?? 'sync';
  if (mode === 'async' && !opts.id)
    throw new Error(`domainEvents: async tinglovchiga id kerak (${event})`);
  const id = opts.id ?? `anon-${++anonymousSeq}`;
  const list = registry.get(event) ?? [];
  if (list.some((l) => l.id === id)) {
    throw new Error(`domainEvents: "${event}" uchun "${id}" tinglovchi allaqachon bor`);
  }
  const entry: Registered = { id, mode, handler: handler as Registered['handler'] };
  list.push(entry);
  registry.set(event, list);
  return () => {
    const cur = registry.get(event);
    if (cur)
      registry.set(
        event,
        cur.filter((l) => l !== entry),
      );
  };
}

async function enqueueAsync(event: string, listeners: Registered[], payload: unknown) {
  if (!listeners.length) return;
  const emittedAt = new Date().toISOString();
  await getQueue(QUEUES.domainEvents).addBulk(
    listeners.map((l) => ({
      name: `${event}:${l.id}`,
      data: { event, listenerId: l.id, payload, emittedAt } satisfies DomainEventJobData,
    })),
  );
}

async function runAfterCommit(event: string, listeners: Registered[], payload: unknown) {
  for (const l of listeners) {
    try {
      await l.handler(payload, { event });
    } catch (err) {
      logger.error({ err, event, listenerId: l.id }, 'afterCommit tinglovchi xato berdi');
    }
  }
}

/**
 * Hodisa chiqarish. `tx` berilsa — sync tinglovchilar shu tranzaksiyada, qolganlari commit'dan
 * keyin. `tx` berilmasa — amal allaqachon saqlangan deb hisoblanadi va hammasi darhol ishlaydi.
 */
async function emit<E extends DomainEventName>(
  event: E,
  payload: DomainEvents[E],
  opts: { tx?: Tx } = {},
): Promise<void> {
  const list = registry.get(event) ?? [];
  const sync = list.filter((l) => l.mode === 'sync');
  const local = list.filter((l) => l.mode === 'afterCommit');
  const async = list.filter((l) => l.mode === 'async');
  // Payload'ni muzlatib qo'yamiz: tinglovchilar bir-birining ma'lumotini o'zgartirmasin.
  const data = structuredClone(payload);

  const { tx } = opts;
  if (tx && !isManagedTx(tx)) {
    throw new Error('domainEvents.emit: tx `transaction()` orqali ochilmagan');
  }

  for (const l of sync) await l.handler(data, tx ? { event, tx } : { event });

  if (tx) {
    if (local.length) afterCommit(tx, () => runAfterCommit(event, local, data));
    if (async.length) afterCommit(tx, () => enqueueAsync(event, async, data));
  } else {
    await runAfterCommit(event, local, data);
    await enqueueAsync(event, async, data);
  }
}

/** Worker: bitta async tinglovchi job'ini bajarish. */
async function processJob(job: Job<DomainEventJobData>): Promise<void> {
  const { event, listenerId, payload } = job.data;
  const listener = registry.get(event)?.find((l) => l.id === listenerId && l.mode === 'async');
  if (!listener) {
    logger.warn({ event, listenerId }, "domainEvents: tinglovchi topilmadi (o'chirilgan?)");
    return;
  }
  await listener.handler(payload, { event, job });
}

function listeners(event: string): ReadonlyArray<{ id: string; mode: Mode }> {
  return (registry.get(event) ?? []).map(({ id, mode }) => ({ id, mode }));
}

/** Faqat testlar uchun. */
function reset(): void {
  registry.clear();
}

export const domainEvents = { on, emit, processJob, listeners, reset };
