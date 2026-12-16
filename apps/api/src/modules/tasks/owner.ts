import type { Segment } from '@azauto/shared';
import { prisma } from '../../lib/prisma.js';
import { shift } from '../../lib/shift.js';
import { getDistributionMembers } from '../distribution/distribution.service.js';
import { listActiveWithPermission } from '../users/users.service.js';
import type { Opts } from './core.js';

/**
 * `resolveAutoTaskOwner` (3.12.4, S.3.4, S.10 14-qaror): avtomatik vazifa egasi.
 * 1) faol mas'ul; 2) `RETAIL`: taqsimot a'zolaridan smenadagisi, bo'lmasa birinchi a'zo;
 * 3) `notifications.allClients` ruxsati bor faol xodimlardan birinchisi (`createdAt` bo'yicha).
 * Topilmasa `null` (`upsertAutoTask` → `SKIPPED NO_OWNER`).
 */
export async function resolveAutoTaskOwner(
  client: { id: string; segment: Segment; ownerId?: string | null },
  opts: Opts = {},
): Promise<string | null> {
  const db = opts.tx ?? prisma;
  if (client.ownerId) {
    const u = await db.user.findFirst({
      where: { id: client.ownerId, isActive: true, deletedAt: null },
      select: { id: true },
    });
    if (u) return u.id;
  }
  if (client.segment === 'RETAIL') {
    const members = (await getDistributionMembers(client.segment, db))
      .filter((m) => m.receivesLeads)
      .map((m) => m.userId);
    if (members.length) {
      const onShift = new Set(await shift.filterOnShift(members));
      return members.find((id) => onShift.has(id)) ?? members[0]!;
    }
  }
  const admins = await listActiveWithPermission('notifications.allClients', {}, db);
  return admins[0]?.id ?? null;
}
