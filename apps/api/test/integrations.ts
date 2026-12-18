import type { Worker } from 'bullmq';
import { env } from '../src/config/env.js';
import { startIntegrationWorkers } from '../src/jobs/integrations.js';
import { inboxConfig } from '../src/modules/integrations/core/webhook.js';
import {
  setHttpTransport,
  type HttpRequest,
  type HttpResponse,
} from '../src/modules/integrations/core/http.js';
import { registerIntegrations } from '../src/modules/integrations/index.js';
import { registerListeners } from '../src/modules/listeners.js';
import { startConvWorkers } from './conv.js';

/**
 * 9-modul testlari uchun yordamchilar. Tashqi tarmoqqa chiqish YO'Q: `fakeHttp` soxta
 * transport qo'yadi (har so'rov `calls`ga yoziladi, javobni `route` beradi).
 */

export interface FakeHttp {
  calls: HttpRequest[];
  /** Javob beruvchi: `null` qaytarsa 404. Xato tashlasa — tarmoq xatosi kabi. */
  route: (req: HttpRequest) => HttpResponse | Promise<HttpResponse> | null;
  restore: () => void;
}

/** `forceLive = true`: sandbox'ni chetlab o'tib adapterning tarmoq qismini sinash. */
export function fakeHttp(
  route: FakeHttp['route'],
  o: { forceLive?: boolean } = { forceLive: true },
): FakeHttp {
  const f: FakeHttp = {
    calls: [],
    route,
    restore: () => setHttpTransport(null),
  };
  setHttpTransport(
    async (req) => {
      f.calls.push(req);
      const r = await f.route(req);
      if (!r) {
        const { fakeResponse } = await import('../src/modules/integrations/core/http.js');
        return fakeResponse(404, { error: 'not found' });
      }
      return r;
    },
    { forceLive: o.forceLive ?? true },
  );
  return f;
}

/** Rejimni vaqtincha almashtirish (testdan keyin `restore`). */
export function setMode(mode: 'live' | 'sandbox' | 'off'): () => void {
  const prev = env.INTEGRATIONS_MODE;
  env.INTEGRATIONS_MODE = mode;
  return () => {
    env.INTEGRATIONS_MODE = prev;
  };
}

/** `beforeAll`: tinglovchilar (9-modul bilan), 2-modul va 9-modul worker'lari (tez qayta urinish). */
export function startIntegrationTestWorkers(o: { domainEvents?: boolean } = {}): Worker[] {
  registerListeners();
  registerIntegrations();
  inboxConfig.delaysMs = [20, 20, 20, 20, 20];
  return [...startConvWorkers(o), ...startIntegrationWorkers()];
}
