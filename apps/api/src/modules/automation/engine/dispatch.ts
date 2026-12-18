import {
  domainEvents,
  type DomainEventName,
  type DomainEvents,
} from '../../../lib/domainEvents.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { createContext } from './context.js';
import {
  applyCall,
  applyFailed,
  applyInbound,
  applyOutbound,
  applyReplied,
  ensureState,
} from './projection.js';
import { listRules, onRuleRegistered, type RuleDefinition, type RuleState } from './registry.js';

/**
 * Hodisa tarqatuvchisi (6.4.11, 6.9.2): har domen hodisasiga **bitta** async tinglovchi
 * (`6.automation.{event}`). Avval proyeksiya yangilanadi, keyin yoqiq qoidalarning `listens`
 * ishlovchilari tartib bilan chaqiriladi — shuning uchun qoida yangilangan holatni ko'radi
 * (masalan `awaitingMessageId`). Hammasi idempotent: BullMQ qayta urinsa ham natija bir xil.
 */

type Projector = (payload: never) => Promise<unknown>;

const PROJECTION: Partial<Record<DomainEventName, Projector>> = {
  'message.received': applyInbound,
  'message.sent': applyOutbound,
  'message.failed': applyFailed,
  'conversation.replied': applyReplied,
  'call.completed': applyCall,
  'client.created': (p: DomainEvents['client.created']) => ensureState(p.clientId),
  'client.segment_moved': (p: DomainEvents['client.segment_moved']) => ensureState(p.clientId),
};

/** Qo'shimcha (qoida bo'lmagan) ishlovchilar: masalan `message.failed` → firing `FAILED`. */
const extraHandlers = new Map<string, Array<(payload: unknown) => Promise<void>>>();

export function onAutomationEvent<E extends DomainEventName>(
  event: E,
  fn: (payload: DomainEvents[E]) => Promise<void>,
): void {
  const list = extraHandlers.get(event) ?? [];
  list.push(fn as (payload: unknown) => Promise<void>);
  extraHandlers.set(event, list);
  ensureListener(event);
}

async function ruleStates(): Promise<Map<string, RuleState>> {
  const rows = await prisma.automationRule.findMany({
    select: {
      key: true,
      enabled: true,
      enabledAt: true,
      dryRun: true,
      lastSuccessAt: true,
      suspendedUntil: true,
    },
  });
  return new Map(rows.map((r) => [r.key, r]));
}

/** Bitta hodisani qayta ishlash (tinglovchi ham, testlar ham chaqiradi). */
export async function dispatchAutomationEvent<E extends DomainEventName>(
  event: E,
  payload: DomainEvents[E],
): Promise<void> {
  const project = PROJECTION[event];
  if (project) await project(payload as never);
  const errors: unknown[] = [];
  for (const fn of extraHandlers.get(event) ?? []) {
    try {
      await fn(payload);
    } catch (err) {
      errors.push(err);
    }
  }
  const rules = listRules().filter((r) => r.listens?.some((l) => l.event === event));
  if (rules.length) {
    const states = await ruleStates();
    for (const def of rules) {
      const st = states.get(def.key);
      const enabled = def.canDisable === false || !!st?.enabled;
      if (!st || !enabled) continue;
      try {
        const ctx = await createContext(def, { ...st, enabled });
        for (const l of def.listens!) {
          if (l.event === event) await l.on(payload as never, ctx);
        }
      } catch (err) {
        logger.warn({ err, event, rule: def.key }, 'automation: hodisa ishlovchisi xato berdi');
        errors.push(err);
      }
    }
  }
  // Qayta urinish (S.1.5): hamma ishlovchi idempotent, birinchi xato qaytariladi.
  if (errors.length) throw errors[0];
}

const registeredEvents = new Set<string>();

function ensureListener(event: string): void {
  if (registeredEvents.has(event)) return;
  registeredEvents.add(event);
  domainEvents.on(
    event as DomainEventName,
    (payload) => dispatchAutomationEvent(event as DomainEventName, payload),
    { id: `6.automation.${event}`, mode: 'async' },
  );
}

function listenRule(def: RuleDefinition<unknown>): void {
  for (const l of def.listens ?? []) ensureListener(l.event);
}

let started = false;

/** API va worker ikkalasida (async tinglovchilar ro'yxati bir xil bo'lishi kerak). */
export function registerDispatch(): void {
  if (started) return;
  started = true;
  for (const event of Object.keys(PROJECTION)) ensureListener(event);
  for (const def of listRules()) listenRule(def);
  onRuleRegistered(listenRule);
}
