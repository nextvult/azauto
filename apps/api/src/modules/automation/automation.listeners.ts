import { afterCommit, prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { registerCleanupJob } from '../../lib/registries.js';
import { registerClientMergeHook, type ClientMergeContext } from '../clients/merge.service.js';
import { registerNotificationType } from '../notifications/registry.js';
import './automation.events.js';
import { registerSchedulerListeners } from './engine/bootstrap.js';
import { MAX_FIRING_ATTEMPTS } from './engine/context.js';
import { onAutomationEvent, registerDispatch } from './engine/dispatch.js';
import { mergeStates, reconcileStates } from './engine/projection.js';
import { clock } from './engine/state.js';
import { registerBuiltinRules } from './rules/index.js';

/** 6-modul tinglovchilari, hook'lari va registr yozuvlari (API va worker ikkalasida). */

/** `message.failed` (6.4.6): shu xabarni yuborgan harakat `FAILED` (provayder rad etdi). */
async function onMessageFailed(p: { messageId: string; idempotencyKey?: string | null }) {
  const ids = [p.messageId];
  await prisma.ruleFiring.updateMany({
    where: {
      OR: [
        { messageId: { in: ids } },
        ...(p.idempotencyKey && /^[0-9a-f-]{36}$/i.test(p.idempotencyKey)
          ? [{ id: p.idempotencyKey }]
          : []),
      ],
      status: 'DONE',
    },
    // `attempts = MAX`: provayder rad etgan (yoki noaniq `UNCONFIRMED`) harakat hodisa qayta
    // kelganda (`form.submitted` retry, qayta rejalash) qayta olinmaydi — mijozga takror
    // xabar/SMS ketmaydi. Qo'lda qayta yuborish (eslatma SMS) buni o'zi ochadi.
    data: {
      status: 'FAILED',
      reason: 'PROVIDER_REJECTED',
      attempts: MAX_FIRING_ATTEMPTS,
      updatedAt: clock.now(),
    },
  });
}

/**
 * Birlashtirish (6.9.2): ikkinchi kartaning harakatlari va zanjirlari asosiyga o'tadi
 * (`dealMoves` bo'yicha), proyeksiyalar birlashtiriladi; commit'dan keyin asosiy karta
 * 2-modul bilan solishtiriladi.
 */
async function mergeHook(ctx: ClientMergeContext): Promise<void> {
  const { tx, primaryId, secondaryId } = ctx;
  await tx.ruleFiring.updateMany({
    where: { clientId: secondaryId },
    data: { clientId: primaryId },
  });
  for (const m of ctx.dealMoves) {
    // Ko'chirilgan murojaatda faol zanjir bo'lsa va asosiyda ham bo'lsa — eskisi to'xtaydi.
    const target = await tx.followUpChain.findFirst({
      where: { dealId: m.toDealId, status: { in: ['ACTIVE', 'WAITING'] } },
      select: { id: true },
    });
    if (target) {
      await tx.followUpChain.updateMany({
        where: { dealId: m.fromDealId, status: { in: ['ACTIVE', 'WAITING'] } },
        data: { status: 'STOPPED', stopReason: 'MERGED' },
      });
    }
    await tx.followUpChain.updateMany({
      where: { dealId: m.fromDealId },
      data: { dealId: m.toDealId },
    });
    await tx.ruleFiring.updateMany({
      where: { dealId: m.fromDealId },
      data: { dealId: m.toDealId },
    });
  }
  await tx.followUpChain.updateMany({
    where: { clientId: secondaryId },
    data: { clientId: primaryId },
  });
  await mergeStates(tx, primaryId, secondaryId);
  afterCommit(tx, () =>
    reconcileStates([primaryId])
      .then(() => undefined)
      .catch((err: unknown) => logger.error({ err, primaryId }, 'automation: rebuildClientState')),
  );
}

let registered = false;

export function registerAutomation(): void {
  if (registered) return;
  registered = true;
  registerBuiltinRules();
  registerDispatch();
  registerSchedulerListeners();
  onAutomationEvent('message.failed', onMessageFailed);
  registerClientMergeHook('6.automation', mergeHook);
  registerNotificationType({
    code: 'AUTOMATION_RULE_FAILING',
    audience: 'TARGETED',
    push: false,
    retention: 'LONG',
  });
  registerCleanupJob({
    key: '6.housekeeping',
    module: 6,
    everyHours: 24,
    description:
      "Avtomatika jurnali: RuleRun 30 kun, RuleFiring 90 kun, yopilgan zanjirlar 90 kundan keyin o'chiriladi",
  });
}
