import type { DeliveryZonesPutBody } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { prisma, transaction } from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { D, money } from '../sales/money.js';
import { zoneView } from './delivery.service.js';

/** Zonalar (8.3). O'chirish yumshoq: eski yetkazishlarda nom va narx nusxasi bor. */

export async function listZones(actor: Actor) {
  const rows = await prisma.deliveryZone.findMany({
    where: { isDeleted: false },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
  });
  const seeFee = actor.permissions.has('deliveries.seeFee');
  return rows.map((z) => zoneView(z, seeFee));
}

/** `PUT /delivery/zones`: butun ro'yxat bitta tranzaksiyada; tartib — massivdagi joy. */
export async function putZones(actor: Actor, body: DeliveryZonesPutBody) {
  const items = body.zones.filter((z) => z.name.trim());
  await transaction(async (tx) => {
    const before = await tx.deliveryZone.findMany({ where: { isDeleted: false } });
    const keep = new Set<string>();
    for (const [position, z] of items.entries()) {
      const ex = z.id ? before.find((b) => b.id === z.id) : undefined;
      const data = { name: z.name.trim(), priceUzs: D(z.priceUzs), position };
      if (ex) {
        await tx.deliveryZone.update({ where: { id: ex.id }, data });
        keep.add(ex.id);
      } else {
        keep.add((await tx.deliveryZone.create({ data })).id);
      }
    }
    const removed = before.filter((b) => !keep.has(b.id)).map((b) => b.id);
    if (removed.length) {
      await tx.deliveryZone.updateMany({
        where: { id: { in: removed } },
        data: { isDeleted: true },
      });
    }
    await writeAudit(
      tx,
      { actorId: actor.userId, ip: actor.ip, requestId: actor.requestId },
      {
        action: 'delivery_zones.update',
        entityType: 'DeliveryZone',
        before: {
          zones: before.map((b) => ({ id: b.id, name: b.name, priceUzs: money(b.priceUzs) })),
        },
        after: { zones: items.map((z) => ({ name: z.name.trim(), priceUzs: money(z.priceUzs) })) },
      },
    );
  });
  return listZones(actor);
}
