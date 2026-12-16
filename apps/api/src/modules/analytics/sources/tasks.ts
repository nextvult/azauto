import type { Segment } from '@azauto/shared';
import type { Actor } from '../../../lib/actor.js';
import { getOverdueCountsByOwner, getTaskCounts } from '../../tasks/board.service.js';

/**
 * 3-modul (vazifalar): SQL emas, servis chaqiriladi (7.2.3: «muddati o'tgan» va «ko'rinmaydigan
 * vazifalar» qoidalari 3-modulda). Shu fayl orqali, shunda ish stoli testlarida almashtirsa bo'ladi.
 */
export const taskSource = {
  counts: (actor: Actor, segment: Segment) => getTaskCounts(actor, segment),
  overdueByOwner: (segment: Segment, userIds: string[]) =>
    getOverdueCountsByOwner(segment, userIds),
};
