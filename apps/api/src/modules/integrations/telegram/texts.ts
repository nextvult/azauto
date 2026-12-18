/**
 * Xodimlar boti matnlari (9.14.2): `code` + `params` → xodim tilida (`User.locale`) matn.
 * Kompaniyaga xos matn yo'q — kompaniya matnlari Sozlamalarda (`telegram.helpText`).
 * `{nom}` — parametr o'rni. Noma'lum kod: kod nomi va oddiy parametrlar qatorma-qator.
 */

type L = { uz: string; ru: string };

const T: Record<string, L> = {
  // --- Bot tizimi ---
  'bot.staff_only': {
    uz: 'Bu bot faqat kompaniya xodimlari uchun.',
    ru: 'Этот бот только для сотрудников компании.',
  },
  'bot.linked': {
    uz: '✅ Telegram CRM akkauntingizga ulandi, {name}.',
    ru: '✅ Telegram привязан к вашему аккаунту CRM, {name}.',
  },
  'bot.link_invalid': {
    uz: "Havola eskirgan yoki noto'g'ri. CRM'dan yangisini oling.",
    ru: 'Ссылка устарела или неверна. Получите новую в CRM.',
  },
  'bot.link_other': {
    uz: 'Bu Telegram boshqa xodimga ulangan.',
    ru: 'Этот Telegram привязан к другому сотруднику.',
  },
  'bot.unblocked': { uz: 'Xush kelibsiz!', ru: 'С возвращением!' },
  'bot.unknown_command': {
    uz: 'Menyu tugmalaridan foydalaning.',
    ru: 'Пользуйтесь кнопками меню.',
  },
  'bot.not_available': { uz: 'Hozircha mavjud emas.', ru: 'Пока недоступно.' },
  'bot.expired': { uz: 'Tugma eskirgan.', ru: 'Кнопка устарела.' },
  'bot.forbidden': { uz: "Ruxsat yo'q.", ru: 'Нет доступа.' },
  'bot.error': { uz: 'Xato: {code}', ru: 'Ошибка: {code}' },
  'bot.done': { uz: 'Bajarildi ✅', ru: 'Готово ✅' },

  // --- Menyu ---
  'menu.myTasks': { uz: '📋 Vazifalarim', ru: '📋 Мои задачи' },
  'menu.today': { uz: '📊 Bugun', ru: '📊 Сегодня' },
  'menu.yesterday': { uz: '📅 Kecha', ru: '📅 Вчера' },
  'menu.recentCalls': { uz: '🎧 Oxirgi suhbatlar', ru: '🎧 Последние разговоры' },
  'menu.tips': { uz: '💡 Maslahat', ru: '💡 Совет' },
  'menu.dayOff': { uz: '🌙 Dam olish kuni', ru: '🌙 Выходной' },
  'menu.team': { uz: '👥 Jamoa bugun', ru: '👥 Команда сегодня' },
  'menu.sales': { uz: '📊 Bugungi savdo', ru: '📊 Продажи сегодня' },
  'menu.tasks': { uz: '📋 Vazifalar', ru: '📋 Задачи' },
  'menu.help': { uz: '❓ Yordam', ru: '❓ Помощь' },

  // --- Menyu javoblari ---
  'tasks.header': {
    uz: "📋 Bugun: {today} ta, muddati o'tgan: {overdue} ta",
    ru: '📋 Сегодня: {today}, просрочено: {overdue}',
  },
  'tasks.awaiting': { uz: '💬 Javob kutmoqda:', ru: '💬 Ждут ответа:' },
  'tasks.none': { uz: "Vazifa yo'q 👍", ru: 'Задач нет 👍' },
  'dayoff.pick': {
    uz: 'Qaysi kun dam olasiz?',
    ru: 'Какой день выходной?',
  },
  'dayoff.none': { uz: "Tanlash mumkin bo'lgan kun yo'q.", ru: 'Нет доступных дней.' },
  'dayoff.set': {
    uz: '🌙 {date} — dam olish kuni belgilandi.',
    ru: '🌙 {date} — выходной отмечен.',
  },
  'dayoff.cancelled': { uz: '{date} — bekor qilindi.', ru: '{date} — отменено.' },
  'dayoff.cancelBtn': { uz: 'Bekor qilish', ru: 'Отменить' },
  'team.header': {
    uz: '👥 Jamoa ({date}): keldi {arrived}, kelmadi {notArrived}, dam olishda {dayOff}',
    ru: '👥 Команда ({date}): пришли {arrived}, не пришли {notArrived}, выходной {dayOff}',
  },
  'sales.header': {
    uz: "📊 Bugun: {count} ta buyurtma, {sum} so'm",
    ru: '📊 Сегодня: {count} заказов, {sum} сум',
  },
  'openTasks.header': { uz: '📋 Ochiq vazifalar:', ru: '📋 Открытые задачи:' },
  'openTasks.row': {
    uz: "{name}: {open} ta (muddati o'tgan {overdue})",
    ru: '{name}: {open} (просрочено {overdue})',
  },

  // --- Bildirishnomalar (3, 5, 6, 7, 9-modul kodlari) ---
  PAYROLL_CLOSED: {
    uz: '💰 {month} oyi uchun oylik hisoboti yopildi.',
    ru: '💰 Расчёт зарплаты за {month} закрыт.',
  },
  MONITOR_ALERT: {
    uz: '⚠️ Tizim ogohlantirishi: {checkKey} {subject} — {code}',
    ru: '⚠️ Предупреждение системы: {checkKey} {subject} — {code}',
  },
  MISSED_CALL: {
    uz: "📞 Javobsiz qo'ng'iroq: {clientName} {phone}",
    ru: '📞 Пропущенный звонок: {clientName} {phone}',
  },
  WAITING_CLIENTS: {
    uz: '💬 Javob kutayotgan mijozlar: {count}',
    ru: '💬 Клиенты ждут ответа: {count}',
  },
  'distribution.assigned': {
    uz: '🆕 Sizga {count} ta yangi mijoz biriktirildi.',
    ru: '🆕 Вам назначено новых клиентов: {count}.',
  },
  'attendance.not_started': {
    uz: '⏰ Ish kuni boshlanmadi (jadval: {scheduleStart}).',
    ru: '⏰ Рабочий день не начат (график: {scheduleStart}).',
  },
  'automation.missed_call': {
    uz: "📞 Javobsiz qo'ng'iroq: {clientName} {phone}",
    ru: '📞 Пропущенный звонок: {clientName} {phone}',
  },
  'automation.phone_given': {
    uz: '☎️ {clientName} raqam qoldirdi: {phone}',
    ru: '☎️ {clientName} оставил номер: {phone}',
  },
  'automation.awaiting_reply_owner': {
    uz: '💬 {clientName} {minutes} daqiqadan beri javob kutmoqda.',
    ru: '💬 {clientName} ждёт ответа {minutes} мин.',
  },
  'automation.form_signal': {
    uz: '📝 Yangi ariza: {clientName} ({leadSourceName})',
    ru: '📝 Новая заявка: {clientName} ({leadSourceName})',
  },
  'automation.form_signal_5min': {
    uz: "⏳ 5 daqiqa: {clientName} arizasiga hali javob yo'q.",
    ru: '⏳ 5 минут: заявка {clientName} без ответа.',
  },
  'automation.form_night_digest': {
    uz: '🌙 Tunda {count} ta ariza tushdi.',
    ru: '🌙 Ночью поступило заявок: {count}.',
  },
  'automation.form_night_admin': {
    uz: '🌙 Tungi arizalardan {count} tasiga javob berilmagan.',
    ru: '🌙 Без ответа ночных заявок: {count}.',
  },
  'automation.morning_plan': { uz: '🌅 Bugungi reja', ru: '🌅 План на сегодня' },
  'automation.daily_summary': { uz: '📊 Kun yakuni', ru: '📊 Итоги дня' },
  'automation.team_digest': { uz: '🌅 Jamoa', ru: '🌅 Команда' },
  'automation.awaiting_reply_digest': {
    uz: '💬 Javob kutayotgan mijozlar',
    ru: '💬 Клиенты ждут ответа',
  },
};

const pick = (l: L, locale: string) => (locale === 'ru' ? l.ru || l.uz : l.uz || l.ru);

function scalar(v: unknown): string | null {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (v instanceof Date) return v.toISOString();
  return null;
}

export function fill(text: string, params: Record<string, unknown> = {}): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => {
    const s = k in params ? scalar(params[k]) : null;
    return s ?? m;
  });
}

/** `code` + `params` → matn. Shablonda ishlatilmagan oddiy parametrlar qo'shilmaydi. */
export function t(code: string, locale: string, params: Record<string, unknown> = {}) {
  const l = T[code];
  if (l) return fill(pick(l, locale), params).replace(/ {2,}/g, ' ').trim();
  const lines = Object.entries(params)
    .filter(([k]) => !/id$/i.test(k))
    .map(([k, v]) => [k, scalar(v)] as const)
    .filter(([, v]) => v !== null && v !== '')
    .map(([k, v]) => `${k}: ${v}`);
  return [code, ...lines].join('\n');
}

export const hasText = (code: string) => code in T;
