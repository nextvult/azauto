import { http, HttpResponse } from 'msw';
import { API } from '../api';

/**
 * `GET /badges` (3.19.1): menyu sanoqlari va qo'ng'iroq belgisi. Shell (TopBar, menyu) har doim
 * so'raydi — standart hammasi 0. Test `server.use(createBadgesHandlers({ tasksOverdue: 3 }))`.
 */
export function createBadgesHandlers(counts: Record<string, number> = {}) {
  return [
    http.get(`${API}/badges`, () =>
      HttpResponse.json({
        conversationsUnread: 0,
        tasksOverdue: 0,
        notificationsUnread: 0,
        ...counts,
      }),
    ),
  ];
}

/**
 * Menyudagi «Yangi kelganlar» sanog'i doska javobidan (`unsortedCount`, `app/layout/featureSlots.tsx`):
 * Shell har doim `GET /deals/board` ni so'raydi — standart bo'sh doska. Doska testlari o'z
 * `mockBoard` handlerini ustidan qo'yadi.
 */
export function createUnsortedCountHandlers(unsortedCount = 0) {
  return [
    http.get(`${API}/deals/board`, () =>
      HttpResponse.json({ stages: [], unsortedCount, noTaskCount: 0 }),
    ),
  ];
}

export const badgesHandlers = [...createBadgesHandlers(), ...createUnsortedCountHandlers()];
