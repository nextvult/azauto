import type { FiringReason } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { getTaskForActor } from '../tasks/tasks.service.js';
import { createContext } from './engine/context.js';
import { getRule } from './engine/registry.js';
import { clock, getRuleState } from './engine/state.js';
import {
  checkReminder,
  fireReminder,
  REMINDER_KEY,
  reminderDedupeKey,
} from './rules/reminder_sms.rule.js';

/**
 * 6.6.16 eslatma SMS API (`GET|POST /automation/reminder-sms/:taskId`). Qo'lda yuborish qoida
 * o'chiq bo'lsa ham ishlaydi, oyna va tovar turi tekshirilmaydi. Dedupe avtomatik bilan umumiy
 * (`reminder_sms` / `task.{taskId}`): bittasi yuborilgan bo'lsa ikkinchisi ketmaydi.
 */

type Status = { status: 'NONE' | 'SENT' | 'FAILED'; sentAt?: string };

async function statusOf(taskId: string): Promise<Status> {
  const f = await prisma.ruleFiring.findUnique({
    where: { ruleKey_dedupeKey: { ruleKey: REMINDER_KEY, dedupeKey: reminderDedupeKey(taskId) } },
    select: { status: true, firedAt: true, updatedAt: true },
  });
  if (f?.status === 'DONE') return { status: 'SENT', sentAt: f.firedAt.toISOString() };
  if (f?.status === 'FAILED') return { status: 'FAILED' };
  return { status: 'NONE' };
}

export async function getReminderSmsStatus(actor: Actor, taskId: string): Promise<Status> {
  await getTaskForActor(actor, taskId);
  return statusOf(taskId);
}

/** 6.14.1: `REMINDER_SMS_NOT_ALLOWED.details.reason` qiymatlari. */
function notAllowedReason(r: FiringReason): string {
  switch (r) {
    case 'NOT_APPLICABLE':
      return 'NOT_REMINDER_TASK';
    case 'NO_PHONE':
    case 'INVALID_PHONE':
      return 'NO_PHONE';
    case 'CLIENT_BLOCKED':
    case 'CLIENT_DELETED':
    case 'HIDDEN_BUCKET':
      return 'CLIENT_BLOCKED';
    default:
      return r;
  }
}

const notAllowed = (r: FiringReason) =>
  new AppError('REMINDER_SMS_NOT_ALLOWED', { details: { reason: notAllowedReason(r) } });

export async function sendReminderSms(actor: Actor, taskId: string): Promise<Status> {
  await getTaskForActor(actor, taskId);
  const def = getRule(REMINDER_KEY);
  if (!def) throw new AppError('AUTOMATION_RULE_NOT_FOUND');
  const now = clock.now();
  const cur = await statusOf(taskId);
  if (cur.status === 'SENT') throw new AppError('REMINDER_SMS_ALREADY_SENT');
  const c = await checkReminder(taskId, { now, tz: '', enabledAt: null }, { manual: true });
  if (!c.ok) throw notAllowed(c.reason);
  // Avtomatik qoidaning qat'iy radi (masalan telefon yo'q bo'lgan payt) keyingi qo'lda
  // yuborishni to'sib qo'ymasin. `DONE` va `FAILED` ga tegilmaydi.
  await prisma.ruleFiring.deleteMany({
    where: { ruleKey: REMINDER_KEY, dedupeKey: reminderDedupeKey(taskId), status: 'SKIPPED' },
  });
  // Provayder rad etgan SMS (`FAILED`): xodim aniq «qayta yuborish»ni bosdi — harakat qayta
  // olinishi uchun urinishlar sanog'i ochiladi (avtomatik yo'lda `FAILED` qayta olinmaydi).
  if (cur.status === 'FAILED') {
    await prisma.ruleFiring.updateMany({
      where: { ruleKey: REMINDER_KEY, dedupeKey: reminderDedupeKey(taskId), status: 'FAILED' },
      data: { attempts: 0 },
    });
  }
  const state = await getRuleState(def);
  // Qo'lda: quruq rejim qo'llanmaydi (xodim aniq tugmani bosdi).
  const ctx = await createContext(def, { ...state, dryRun: false });
  const out = await fireReminder(ctx, taskId, c, { manual: true });
  switch (out.status) {
    case 'ALREADY_DONE':
      throw new AppError('REMINDER_SMS_ALREADY_SENT');
    case 'PER_TICK':
      throw notAllowed('PER_TICK_LIMIT');
    case 'SKIPPED':
      throw notAllowed((out.reason ?? 'SMS_NOT_CONNECTED') as FiringReason);
    default:
      return statusOf(taskId);
  }
}
