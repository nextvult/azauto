import { hasPermission } from '@azauto/shared';
import { getAiProvider } from '../../../lib/ai.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { getSetting } from '../../settings/settings.service.js';
import type { CoachBotProvider } from '../telegram/staff.js';

/** Xodimlar botidagi «Kecha», «Oxirgi suhbatlar», «Maslahat» (9.13.5). */

const GRADE = { GOOD: '🟢 Yaxshi', AVERAGE: "🟡 O'rtacha", LOW: '🔴 Past' } as const;
const mark = (s: number) => (s >= 80 ? '🟢' : s < 60 ? '🔴' : '🟡');

export const coachBotProvider: CoachBotProvider = {
  async dailyReport(userId, date) {
    const r = await prisma.coachDailyReport.findUnique({
      where: { userId_date: { userId, date: new Date(`${date}T00:00:00Z`) } },
    });
    if (!r) return `${date}: hisobot yo'q`;
    const m = r.metrics as Record<string, number | null>;
    const lines = [
      `📅 ${date} — ${GRADE[r.grade as keyof typeof GRADE] ?? r.grade}`,
      `✉️ Xabarlar: ${m.messages ?? 0}`,
      `📞 Qo'ng'iroqlar: ↗ ${m.callsOut ?? 0} / ↙ ${m.callsIn ?? 0}`,
      `💰 Sotuv: ${m.salesCount ?? 0}`,
    ];
    if (m.avgScore !== null && m.avgScore !== undefined)
      lines.push(`🎯 O'rtacha ball: ${m.avgScore}`);
    if (r.advice) lines.push('', r.advice);
    return lines.join('\n');
  },

  async recentCalls(userId) {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    const all = !!u && hasPermission(u.role, 'coach.readAll');
    const rows = await prisma.callEvaluation.findMany({
      where: {
        createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) },
        ...(all ? {} : { userId }),
      },
      orderBy: { createdAt: 'desc' },
      take: all ? 10 : 5,
      select: { score: true, outcome: true, summary: true, createdAt: true },
    });
    if (!rows.length) return "Oxirgi 7 kunda baholangan suhbat yo'q";
    return rows.map((r) => `${mark(r.score)} ${r.score} — ${r.outcome}\n${r.summary}`).join('\n\n');
  },

  async tips(userId) {
    const fallback = async () => {
      const t = (await getSetting('automation.reports')).fallbackTips.uz;
      return t.length ? t.map((x) => `• ${x}`).join('\n') : "Hozircha maslahat yo'q";
    };
    const ai = getAiProvider();
    if (!ai || !(await ai.isEnabled('COACH_TIPS').catch(() => false))) return fallback();
    const evals = await prisma.callEvaluation.findMany({
      where: { userId, createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } },
      select: { improvements: true, score: true },
      take: 30,
    });
    try {
      const out = await ai.run(
        'COACH_TIPS',
        { evaluations: evals },
        {
          actor: SYSTEM_ACTOR,
          priority: 'INTERACTIVE',
        },
      );
      const d = out.data as { tips?: unknown; motivation?: unknown } | string;
      if (typeof d === 'string') return d;
      const tips = Array.isArray(d.tips) ? d.tips.map((x) => `• ${String(x)}`) : [];
      return [...tips, typeof d.motivation === 'string' ? `\n${d.motivation}` : '']
        .join('\n')
        .trim();
    } catch (err) {
      logger.warn({ err, userId }, 'COACH_TIPS bajarilmadi');
      return fallback();
    }
  },
};
