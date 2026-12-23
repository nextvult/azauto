import type { Segment } from '@azauto/shared';

// F.5.2: `GET /settings` (hamma kalitlar + metama'lumot). `settingsKeys.all` (`['settings']`)
// prefiksi ostida — saqlashdan keyin `settingsKeys.all` ni bekor qilish shu keshni ham,
// `settings.public` ni ham yangilaydi. Backend javobi joriy segment bo'yicha (segmentli kalitlar),
// shuning uchun segment key ichida (F.9.5).
export const settingsPageKeys = {
  all: ['settings', 'list'] as const,
  list: (segment: Segment) => ['settings', 'list', segment] as const,
};
