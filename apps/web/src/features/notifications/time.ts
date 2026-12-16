// Bildirishnoma vaqti (maket `.bild-vaqt`): bugun — «2 daqiqa oldin», «1 soat oldin»; kecha —
// «Kecha, 18:40»; undan oldin — to'liq sana va vaqt. Kun chegarasi kompaniya zonasida.

export type NotificationTime =
  | { kind: 'now' }
  | { kind: 'minutes'; count: number }
  | { kind: 'hours'; count: number }
  | { kind: 'yesterday'; time: string }
  | { kind: 'date' };

function dayOf(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

function timeOf(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);
}

export function notificationTime(iso: string, now: Date, timeZone: string): NotificationTime {
  const at = new Date(iso);
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  const today = dayOf(now, timeZone);
  const day = dayOf(at, timeZone);
  if (day === today) {
    if (minutes < 1) return { kind: 'now' };
    if (minutes < 60) return { kind: 'minutes', count: minutes };
    return { kind: 'hours', count: Math.floor(minutes / 60) };
  }
  const yesterday = dayOf(new Date(now.getTime() - 86_400_000), timeZone);
  // DST yo'q zonalar uchun yetarli; bo'lsa ham faqat ko'rinish yozuvi.
  if (day === yesterday) return { kind: 'yesterday', time: timeOf(at, timeZone) };
  return { kind: 'date' };
}
