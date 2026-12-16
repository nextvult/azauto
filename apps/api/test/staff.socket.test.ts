import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeSocket, initSocket } from '../src/lib/socket.js';
import { authenticateAccessToken } from '../src/modules/auth/session.service.js';
import { createAndLogin, waitFor } from './helpers.js';
import { api, bearer } from './helpers.js';
import { loginAs, resetStaff, staffUser, todayLocal } from './staff.js';

/** 5-modul: shaxsiy hodisalar (`payroll.changed`, `attendance.state`) faqat egasi va adminlarga (5.16). */

let server: HttpServer;
let url: string;
const clients: ClientSocket[] = [];

beforeAll(async () => {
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
    resolveSegment: () => Promise.resolve(null),
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const c of clients) c.disconnect();
  await closeSocket();
});

beforeEach(resetStaff);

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

function collect(c: ClientSocket, event: string) {
  const got: unknown[] = [];
  c.on(event, (p: unknown) => got.push(p));
  return got;
}

describe('5-modul socket hodisalari', () => {
  it('payroll.changed va attendance.state boshqa operatorga bormaydi; egasi va admin oladi; jadval hammaga (okladsiz)', async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await staffUser('OPERATOR');
    const other = await staffUser('OPERATOR');
    const s1 = await loginAs(op.login);
    const s2 = await loginAs(other.login);
    const [cOp, cOther, cAdmin] = await Promise.all([
      open(s1.accessToken),
      open(s2.accessToken),
      open(admin.accessToken),
    ]);
    const got = {
      op: collect(cOp, 'payroll.changed'),
      other: collect(cOther, 'payroll.changed'),
      admin: collect(cAdmin, 'payroll.changed'),
      opState: collect(cOp, 'attendance.state'),
      otherState: collect(cOther, 'attendance.state'),
      otherSchedule: collect(cOther, 'schedule.changed'),
    };
    const month = todayLocal().slice(0, 7);
    const r = await api()
      .post(`/api/v1/payroll/${op.id}/fines`)
      .set(bearer(admin.accessToken))
      .send({ month, amountUsd: '1' });
    expect(r.status).toBe(201);
    const m = await api()
      .post('/api/v1/attendance/marks')
      .set(bearer(admin.accessToken))
      .send({ userId: op.id, at: new Date(Date.now() - 60_000).toISOString(), kind: 'IN' });
    expect(m.status).toBe(201);
    await api().put(`/api/v1/schedules/${op.id}`).set(bearer(admin.accessToken)).send({
      startTime: '09:00',
      endTime: '18:00',
      salaryUzs: '9000000',
      weeklyDaysOff: [],
      version: 1,
    });
    // payroll.changed 2 soniyalik debounce bilan.
    await waitFor(() => got.op.length > 0 && got.admin.length > 0, 5000);
    await waitFor(() => got.opState.length > 0 && got.otherSchedule.length > 0, 3000);
    await new Promise((res) => setTimeout(res, 200));
    expect(got.op[0]).toEqual({ userId: op.id, month });
    expect(got.other).toEqual([]);
    expect(got.otherState).toEqual([]);
    expect(got.opState[0]).toMatchObject({ userId: op.id, open: true });
    expect(JSON.stringify(got.otherSchedule)).not.toContain('salary');
  });
});
