import { API, apiError, http, HttpResponse } from '@/test';
import { uuid } from '@/lib/uuid';
import type {
  ClientCard,
  ClientCardDeal,
  ClientComplaint,
  ClientEvent,
  ClientProductRequest,
  ClientVehicle,
} from '../../types';
import { makeCard } from './factories';

// Karta API'si uchun xotiradagi soxta backend (F.15.0.3): so'rovlar `calls` ga yoziladi.

export type CardCall = { method: string; path: string; body: unknown };

export type CardStore = {
  card: ClientCard;
  complaints: ClientComplaint[];
  requests: ClientProductRequest[];
  events: ClientEvent[];
  staff: Array<{ id: string; name: string }>;
  models: Array<{ id: string; make: string; model: string; name: string; imageUrl: null }>;
  calls: CardCall[];
  /** Hodisalar sahifasi hajmi (kursor testlari uchun). */
  eventsPage: number;
};

export function createCardStore(over: Partial<CardStore> = {}): CardStore {
  return {
    card: makeCard(),
    complaints: [],
    requests: [],
    events: [],
    staff: [],
    models: [],
    calls: [],
    eventsPage: 50,
    ...over,
  };
}

const json = (body: unknown, status = 200) => HttpResponse.json(body as object, { status });
const noContent = () => new HttpResponse(null, { status: 204 });

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

const dealView = (d: ClientCardDeal) => {
  const { stage: _s, ...rest } = d;
  return rest;
};

export function createCardHandlers(s: CardStore) {
  const log = (method: string, path: string, body: unknown = null) =>
    s.calls.push({ method, path, body });
  const bump = () => {
    s.card = { ...s.card, version: s.card.version + 1 };
  };
  const findDeal = (id: string) =>
    s.card.activeDeal?.id === id ? s.card.activeDeal : s.card.closedDeals.find((d) => d.id === id);
  const setDeal = (d: ClientCardDeal) => {
    const active = d.status === 'OPEN' || d.status === 'UNSORTED' || d.status === 'SPAM';
    const closed = s.card.closedDeals.filter((x) => x.id !== d.id);
    s.card = {
      ...s.card,
      activeDeal: active ? d : s.card.activeDeal?.id === d.id ? null : s.card.activeDeal,
      closedDeals: active ? closed : [d, ...closed],
    };
    return json(dealView(d));
  };
  const dealAction = (
    path: string,
    apply: (d: ClientCardDeal, body: Record<string, unknown>) => ClientCardDeal | Response,
  ) =>
    http.post(`${API}/deals/:id/${path}`, async ({ request, params }) => {
      const body = await readBody(request);
      log('POST', `/deals/${String(params.id)}/${path}`, body);
      const d = findDeal(String(params.id));
      if (!d) return apiError(404, 'DEAL_NOT_FOUND');
      if (typeof body.version === 'number' && body.version !== d.version) {
        return apiError(409, 'CONFLICT', { version: d.version });
      }
      const r = apply(d, body);
      if (r instanceof Response) return r;
      return setDeal({ ...r, version: d.version + 1 });
    });

  return [
    http.get(`${API}/clients/:id`, ({ params }) => {
      log('GET', `/clients/${String(params.id)}`);
      if (params.id !== s.card.id) return apiError(404, 'CLIENT_NOT_FOUND');
      return json(s.card);
    }),
    http.patch(`${API}/clients/:id`, async ({ request, params }) => {
      const body = await readBody(request);
      log('PATCH', `/clients/${String(params.id)}`, body);
      if (body.version !== s.card.version) {
        return apiError(409, 'CONFLICT', { version: s.card.version });
      }
      const { version: _v, customFields, wholesaleProfile, phones, ...rest } = body;
      const next: ClientCard = { ...s.card, ...(rest as Partial<ClientCard>) };
      if (customFields) {
        next.customFields = { ...s.card.customFields };
        for (const [k, v] of Object.entries(customFields as Record<string, unknown>)) {
          if (v === null) delete next.customFields[k];
          else next.customFields[k] = v;
        }
      }
      if (wholesaleProfile) {
        const merged: unknown = { ...s.card.wholesaleProfile, ...wholesaleProfile };
        next.wholesaleProfile = merged as ClientCard['wholesaleProfile'];
      }
      if (Array.isArray(phones)) {
        next.phones = (phones as string[]).map((p, i) => ({
          id: uuid(),
          e164: p,
          raw: p,
          isPrimary: i === 0,
        }));
      }
      if (typeof next.name === 'string') next.name = next.name.trim();
      s.card = { ...next, version: s.card.version + 1 };
      return json(s.card);
    }),
    http.put(`${API}/clients/:id/star`, ({ params }) => {
      log('PUT', `/clients/${String(params.id)}/star`);
      s.card = { ...s.card, starred: true };
      return noContent();
    }),
    http.delete(`${API}/clients/:id/star`, ({ params }) => {
      log('DELETE', `/clients/${String(params.id)}/star`);
      s.card = { ...s.card, starred: false };
      return noContent();
    }),
    http.post(`${API}/clients/:id/move-segment`, async ({ request, params }) => {
      const body = await readBody(request);
      log('POST', `/clients/${String(params.id)}/move-segment`, body);
      const to = body.to as ClientCard['segment'];
      s.card = { ...s.card, segment: to };
      bump();
      return json({ id: s.card.id, segment: to, ownerId: null });
    }),

    // Mashinalar
    http.post(`${API}/clients/:id/vehicles`, async ({ request, params }) => {
      const body = await readBody(request);
      log('POST', `/clients/${String(params.id)}/vehicles`, body);
      const v: ClientVehicle = {
        id: uuid(),
        clientId: s.card.id,
        vehicleModelId: null,
        year: null,
        vehicleTypeCode: null,
        mileageKm: null,
        vin: null,
        plateNumber: null,
        createdAt: new Date(0).toISOString(),
        ...(body as Partial<ClientVehicle>),
        model: String(body.model),
      };
      s.card = { ...s.card, vehicles: [...s.card.vehicles, v] };
      bump();
      return json(v, 201);
    }),
    http.get(`${API}/vehicles/models`, ({ request }) => {
      const q = new URL(request.url).searchParams.get('q') ?? '';
      log('GET', `/vehicles/models?q=${q}`);
      return json({
        items: s.models.filter((m) => m.name.toLowerCase().includes(q.toLowerCase())),
      });
    }),
    http.patch(`${API}/vehicles/:id`, async ({ request, params }) => {
      const body = await readBody(request);
      log('PATCH', `/vehicles/${String(params.id)}`, body);
      const v = s.card.vehicles.find((x) => x.id === params.id);
      if (!v) return apiError(404, 'NOT_FOUND');
      const nv = { ...v, ...(body as Partial<ClientVehicle>) };
      s.card = { ...s.card, vehicles: s.card.vehicles.map((x) => (x.id === v.id ? nv : x)) };
      bump();
      return json(nv);
    }),
    http.delete(`${API}/vehicles/:id`, ({ params }) => {
      log('DELETE', `/vehicles/${String(params.id)}`);
      if (!s.card.vehicles.some((x) => x.id === params.id)) return apiError(404, 'NOT_FOUND');
      s.card = { ...s.card, vehicles: s.card.vehicles.filter((x) => x.id !== params.id) };
      bump();
      return noContent();
    }),

    // Shikoyatlar
    http.get(`${API}/clients/:id/complaints`, () => json({ items: s.complaints })),
    http.post(`${API}/clients/:id/complaints`, async ({ request, params }) => {
      const body = await readBody(request);
      log('POST', `/clients/${String(params.id)}/complaints`, body);
      const c: ClientComplaint = {
        id: uuid(),
        clientId: s.card.id,
        text: String(body.text),
        orderId: null,
        status: 'OPEN',
        resolution: null,
        resolutionComment: null,
        createdById: null,
        resolvedById: null,
        createdAt: new Date(0).toISOString(),
        resolvedAt: null,
      };
      s.complaints = [c, ...s.complaints];
      return json(c, 201);
    }),
    http.post(`${API}/complaints/:id/resolve`, async ({ request, params }) => {
      const body = await readBody(request);
      log('POST', `/complaints/${String(params.id)}/resolve`, body);
      const c = s.complaints.find((x) => x.id === params.id);
      if (!c) return apiError(404, 'NOT_FOUND');
      if (c.status === 'RESOLVED') return apiError(409, 'CONFLICT');
      const r: ClientComplaint = {
        ...c,
        status: 'RESOLVED',
        resolution: body.resolution as ClientComplaint['resolution'],
        resolutionComment: (body.comment as string | undefined) ?? null,
      };
      s.complaints = s.complaints.map((x) => (x.id === c.id ? r : x));
      return json(r);
    }),

    // Tovar so'rovlari
    http.get(`${API}/clients/:id/product-requests`, () => json({ items: s.requests })),
    http.post(`${API}/clients/:id/product-requests`, async ({ request, params }) => {
      const body = await readBody(request);
      log('POST', `/clients/${String(params.id)}/product-requests`, body);
      const r: ClientProductRequest = {
        id: uuid(),
        clientId: s.card.id,
        dealId: (body.dealId as string | undefined) ?? null,
        vehicleId: (body.vehicleId as string | undefined) ?? null,
        text: String(body.text),
        status: 'PENDING',
        resolution: null,
        resolutionComment: null,
        createdById: null,
        resolvedById: null,
        createdAt: new Date(0).toISOString(),
        resolvedAt: null,
      };
      s.requests = [r, ...s.requests];
      return json(r, 201);
    }),
    http.post(`${API}/product-requests/:id/resolve`, async ({ request, params }) => {
      const body = await readBody(request);
      log('POST', `/product-requests/${String(params.id)}/resolve`, body);
      const c = s.requests.find((x) => x.id === params.id);
      if (!c) return apiError(404, 'NOT_FOUND');
      const r: ClientProductRequest = {
        ...c,
        status: 'RESOLVED',
        resolution: body.resolution as ClientProductRequest['resolution'],
      };
      s.requests = s.requests.map((x) => (x.id === c.id ? r : x));
      return json(r);
    }),

    // Tarix
    http.get(`${API}/clients/:id/events`, ({ request, params }) => {
      const url = new URL(request.url);
      const cursor = url.searchParams.get('cursor');
      log('GET', `/clients/${String(params.id)}/events${cursor ? `?cursor=${cursor}` : ''}`);
      const start = cursor ? s.events.findIndex((e) => e.id === cursor) + 1 : 0;
      const items = s.events.slice(start, start + s.eventsPage);
      const more = start + s.eventsPage < s.events.length;
      return json({ items, nextCursor: more ? (items.at(-1)?.id ?? null) : null });
    }),
    http.get(`${API}/users`, () => json({ items: s.staff, nextCursor: null })),

    // Murojaat
    http.get(`${API}/deals/:id`, ({ params }) => {
      const d = findDeal(String(params.id));
      return d ? json(dealView(d)) : apiError(404, 'DEAL_NOT_FOUND');
    }),
    http.patch(`${API}/deals/:id`, async ({ request, params }) => {
      const body = await readBody(request);
      log('PATCH', `/deals/${String(params.id)}`, body);
      const d = findDeal(String(params.id));
      if (!d) return apiError(404, 'DEAL_NOT_FOUND');
      if (body.version !== d.version) return apiError(409, 'CONFLICT', { version: d.version });
      const { version: _v, ...rest } = body;
      return setDeal({ ...d, ...(rest as Partial<ClientCardDeal>), version: d.version + 1 });
    }),
    http.patch(`${API}/deals/:id/stage`, async ({ request, params }) => {
      const body = await readBody(request);
      log('PATCH', `/deals/${String(params.id)}/stage`, body);
      const d = findDeal(String(params.id));
      if (!d) return apiError(404, 'DEAL_NOT_FOUND');
      return setDeal({
        ...d,
        status: 'OPEN',
        stageId: String(body.stageId),
        version: d.version + 1,
      });
    }),
    dealAction('win', (d, b) => ({
      ...d,
      status: 'WON',
      wonAmount: (b.amount as string | undefined) ?? d.amount,
      closedAt: new Date(0).toISOString(),
    })),
    dealAction('lose', (d, b) => ({
      ...d,
      status: 'LOST',
      lostReasonCode: String(b.reasonCode),
      closedAt: new Date(0).toISOString(),
    })),
    dealAction('spam', (d, b) => ({
      ...d,
      status: 'SPAM',
      spamReason: String(b.reason),
    })),
    dealAction('reopen', (d) => ({ ...d, status: 'OPEN', closedAt: null })),
    dealAction('accept', (d) => ({ ...d, status: 'OPEN' })),
    dealAction('mark-unread', (d) => ({ ...d, needsReply: true })),
  ];
}
