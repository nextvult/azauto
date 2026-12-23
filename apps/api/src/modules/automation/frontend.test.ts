import type { Worker } from 'bullmq';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  autoMessagesResponse,
  automationFiringsResponse,
  automationRuleDetailResponse,
  automationRulesResponse,
  automationRunsResponse,
  clientAutomationResponse,
  followUpChainsResponse,
} from '@azauto/shared';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { prisma } from '../../lib/prisma.js';
import { closeSocket, initSocket } from '../../lib/socket.js';
import { authenticateAccessToken } from '../auth/session.service.js';
import { api, bearer, createAndLogin, waitFor } from '../../../test/helpers.js';
import { dealOf, lead } from '../../../test/crm.js';
import { seedAutomation, startAutomationTestWorkers } from '../../../test/automation.js';

/**
 * F11 frontend shartnomasi: 6-modul javoblari `@azauto/shared` javob sxemalariga mos (F.3.2) va
 * `automation.rule_changed` `admins` socket xonasiga boradi (6.9.1).
 */

let workers: Worker[] = [];
let server: HttpServer;
let url: string;
const clients: ClientSocket[] = [];

beforeAll(async () => {
  workers = startAutomationTestWorkers();
  server = createServer(createApp());
  initSocket(server, {
    corsOrigins: ['http://localhost:5173'],
    authenticate: async (token, segment) => {
      const a = await authenticateAccessToken(token, segment, { ip: '', requestId: 'socket' });
      return {
        userId: a.userId,
        sessionId: a.sessionId,
        role: a.role,
        segment: a.segment,
        permissions: a.permissions,
      };
    },
    resolveSegment: async () => null,
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  for (const c of clients) c.disconnect();
  await Promise.all(workers.map((w) => w.close()));
  await closeSocket();
});

let admin: { accessToken: string; userId: string };
beforeEach(async () => {
  await seedAutomation();
  admin = await createAndLogin('ADMIN');
});
const A = () => bearer(admin.accessToken);

function open(token: string): Promise<ClientSocket> {
  const c = connect(url, {
    auth: { token },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  clients.push(c);
  return new Promise((resolve, reject) => {
    c.once('connect', () => resolve(c));
    c.once('connect_error', reject);
  });
}

describe('6-modul javoblari shared sxemalarga mos', () => {
  it('rules, rule detail, runs, firings', async () => {
    const list = await api().get('/api/v1/automation/rules').set(A());
    expect(list.status).toBe(200);
    expect(automationRulesResponse.safeParse(list.body).error).toBeUndefined();

    const one = await api().get('/api/v1/automation/rules/housekeeping').set(A());
    expect(one.status).toBe(200);
    expect(automationRuleDetailResponse.safeParse(one.body).error).toBeUndefined();

    const runs = await api().get('/api/v1/automation/runs').set(A());
    expect(automationRunsResponse.safeParse(runs.body).error).toBeUndefined();
    const firings = await api().get('/api/v1/automation/firings').set(A());
    expect(automationFiringsResponse.safeParse(firings.body).error).toBeUndefined();
  });

  it('auto-messages, follow-up-chains, mijoz «Avtomatika» bloki', async () => {
    const am = await api().get('/api/v1/automation/auto-messages').set(A());
    expect(am.status).toBe(200);
    expect(autoMessagesResponse.safeParse(am.body).error).toBeUndefined();

    const l = await lead({ targetStage: 'FIRST' });
    const deal = await dealOf(l.client.id);
    const chains = await api()
      .get('/api/v1/automation/follow-up-chains')
      .query({ dealIds: deal.id })
      .set(A());
    expect(chains.status).toBe(200);
    expect(followUpChainsResponse.safeParse(chains.body).error).toBeUndefined();

    const block = await api().get(`/api/v1/clients/${l.client.id}/automation`).set(A());
    expect(block.status).toBe(200);
    expect(clientAutomationResponse.safeParse(block.body).error).toBeUndefined();
  });
});

describe('automation.rule_changed → admins xonasi (6.9.1)', () => {
  it("PATCH dan keyin admin socket'iga keladi", async () => {
    const c = await open(admin.accessToken);
    const got: unknown[] = [];
    c.on('automation.rule_changed', (p: unknown) => got.push(p));
    const v = (await prisma.automationRule.findUniqueOrThrow({ where: { key: 'housekeeping' } }))
      .version;
    const r = await api()
      .patch('/api/v1/automation/rules/housekeeping')
      .set(A())
      .send({ dryRun: true, version: v });
    expect(r.status).toBe(200);
    await waitFor(() => got.length > 0);
    expect(got[0]).toMatchObject({ key: 'housekeeping', dryRun: true, actorId: admin.userId });
  });
});
