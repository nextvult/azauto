import { describe, expect, it } from 'vitest';
import { SERVER_EVENT_NAMES, type ServerEventName } from './events';

// Ro'yxat tur bilan sinxron: `ServerEvents` ga hodisa qo'shilsa, bu yerda kompilyatsiya xatosi chiqadi.
type Missing = Exclude<ServerEventName, (typeof SERVER_EVENT_NAMES)[number]>;
const allListed: [Missing] extends [never] ? true : false = true;

describe('events', () => {
  it("T19: hodisa nomlari ro'yxati to'liq, takrorsiz va `modul.hodisa` shaklida (A.9)", () => {
    expect(allListed).toBe(true);
    expect(new Set(SERVER_EVENT_NAMES).size).toBe(SERVER_EVENT_NAMES.length);
    for (const name of SERVER_EVENT_NAMES) expect(name).toMatch(/^[a-z_]+\.[a-z_.]+$/);
    expect(SERVER_EVENT_NAMES).toEqual(
      expect.arrayContaining(['session.revoked', 'settings.updated', 'deal.stage_changed']),
    );
  });
});
