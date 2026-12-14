import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import { recordClientEvent } from './clients.service.js';
import { lead, seedCrm } from '../../../test/crm.js';

describe('recordClientEvent (S.3.2)', () => {
  beforeEach(async () => {
    await seedCrm();
  });

  it('tranzaksiyasiz chaqirilganda mijoz tarixiga yozadi', async () => {
    const { client } = await lead();
    await recordClientEvent({
      clientId: client.id,
      actor: { type: 'SYSTEM' },
      type: 'test.event',
      data: { a: 1 },
    });
    const rows = await prisma.clientEvent.findMany({
      where: { clientId: client.id, type: 'test.event' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.actorType).toBe('SYSTEM');
  });
});
