import type { Locale } from '../roles.js';

/**
 * Push matnlari lug'ati (3.17.5, S.1.8): service worker tarjima qila olmaydi, shuning uchun matnni
 * server xodimning `User.locale` tilida yasaydi. Parametrlar: `client` (mijoz ismi), `text`.
 */
type Texts = { title: string; body: string };
type Dict = Record<string, (p: Record<string, string>) => Texts>;

const uz: Dict = {
  NEW_MESSAGE: (p) => ({ title: `📲 ${p.client}`, body: p.text || 'Yangi xabar' }),
  MISSED_CALL: (p) => ({
    title: `📞 ${p.client}`,
    body: "Javobsiz qo'ng'iroq — qayta telefon qiling",
  }),
  FORM_SUBMITTED: (p) => ({
    title: `📝 ${p.client}`,
    body: "Forma arizasi — 5 daqiqa ichida qo'ng'iroq qiling",
  }),
  TASK_DUE: (p) => ({ title: `⏰ Vazifa vaqti: ${p.client}`, body: p.text || '' }),
  // --- 7-modul (7.7.5) ---
  MONITOR_ALERT: (p) => ({
    title: '⚠️ Tizim holati: jiddiy muammo',
    body: `${p.check}: ${p.code}`,
  }),
};

const ru: Dict = {
  NEW_MESSAGE: (p) => ({ title: `📲 ${p.client}`, body: p.text || 'Новое сообщение' }),
  MISSED_CALL: (p) => ({
    title: `📞 ${p.client}`,
    body: 'Пропущенный звонок — перезвоните',
  }),
  FORM_SUBMITTED: (p) => ({
    title: `📝 ${p.client}`,
    body: 'Заявка с формы — позвоните в течение 5 минут',
  }),
  TASK_DUE: (p) => ({ title: `⏰ Время задачи: ${p.client}`, body: p.text || '' }),
  // --- 7-modul (7.7.5) ---
  MONITOR_ALERT: (p) => ({
    title: '⚠️ Состояние системы: серьёзная проблема',
    body: `${p.check}: ${p.code}`,
  }),
};

const DICTS: Record<Locale, Dict> = { uz, ru };

/** Kod lug'atda bo'lmasa — `null` (push yuborilmaydi). */
export function pushText(
  locale: string,
  code: string,
  params: Record<string, string>,
): Texts | null {
  const dict = DICTS[locale === 'ru' ? 'ru' : 'uz'];
  const fn = dict[code];
  if (!fn) return null;
  const t = fn(params);
  return { title: t.title.slice(0, 120), body: t.body.slice(0, 300) };
}
