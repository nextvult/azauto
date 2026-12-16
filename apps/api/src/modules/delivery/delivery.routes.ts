import {
  cashHandoverBody,
  courierCashQuery,
  deliveryCancelBody,
  deliveryCloseBody,
  deliveryCreateBody,
  deliveryDraftQuery,
  deliveryListQuery,
  deliveryPatchBody,
  deliveryZonesPutBody,
  masterServicesPutBody,
  masterWorkCreateBody,
  masterWorksQuery,
  mastersOverviewQuery,
} from '@azauto/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requirePermission as P } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import * as master from '../master/master.service.js';
import * as cash from './cash.service.js';
import * as deliveries from './delivery.service.js';
import { getCouriersOverview } from './earnings.service.js';
import * as zones from './zones.service.js';

/** 8-modul API: yetkazish, zonalar, naqd, usta (8.3–8.8). Ruxsat validatsiyadan oldin (403 → 400). */

const h = (fn: RequestHandler): RequestHandler => fn;
const id = z.object({ id: z.uuid() });

// --- Zonalar (8.3.2) ---
export const deliveryZonesRouter = Router();
deliveryZonesRouter.use(authenticate);
deliveryZonesRouter.get(
  '/zones',
  P('deliveries.read'),
  h(async (req, res) => {
    res.json({ items: await zones.listZones(actorOf(req)) });
  }),
);
deliveryZonesRouter.put(
  '/zones',
  P('settings.manage'),
  validate({ body: deliveryZonesPutBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: deliveryZonesPutBody });
    res.json({ items: await zones.putZones(actorOf(req), body) });
  }),
);

// --- Yetkazishlar (8.4) ---
export const deliveriesRouter = Router();
deliveriesRouter.use(authenticate);
deliveriesRouter.get(
  '/draft',
  P('deliveries.create'),
  validate({ query: deliveryDraftQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: deliveryDraftQuery });
    res.json(await deliveries.deliveryDraft(actorOf(req), query.orderId));
  }),
);
deliveriesRouter.get(
  '/',
  P('deliveries.read'),
  validate({ query: deliveryListQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: deliveryListQuery });
    res.json(await deliveries.listDeliveries(actorOf(req), query));
  }),
);
deliveriesRouter.post(
  '/',
  P('deliveries.create'),
  validate({ body: deliveryCreateBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: deliveryCreateBody });
    res.status(201).json(await deliveries.createDelivery(actorOf(req), body));
  }),
);
deliveriesRouter.get(
  '/:id',
  P('deliveries.read'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    res.json(await deliveries.getDelivery(actorOf(req), params.id));
  }),
);
deliveriesRouter.post(
  '/:id/cancel',
  P('deliveries.cancel'),
  validate({ params: id, body: deliveryCancelBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: deliveryCancelBody });
    res.json(await deliveries.cancelDelivery(actorOf(req), params.id, body));
  }),
);
deliveriesRouter.post(
  '/:id/close',
  P('deliveries.manage'),
  validate({ params: id, body: deliveryCloseBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: deliveryCloseBody });
    res.json(await deliveries.adminClose(actorOf(req), params.id, body));
  }),
);
deliveriesRouter.patch(
  '/:id',
  P('deliveries.manage'),
  validate({ params: id, body: deliveryPatchBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: deliveryPatchBody });
    res.json(await deliveries.patchDelivery(actorOf(req), params.id, body));
  }),
);

// --- Kuryerlar va naqd (8.5, 8.8.1) ---
export const couriersRouter = Router();
couriersRouter.use(authenticate);
couriersRouter.get(
  '/overview',
  P('deliveries.read'),
  h(async (req, res) => {
    res.json(await getCouriersOverview(actorOf(req)));
  }),
);
couriersRouter.get(
  '/:id/cash',
  P('deliveries.read'),
  validate({ params: id, query: courierCashQuery }),
  h(async (req, res) => {
    const { params, query } = validated(req, { params: id, query: courierCashQuery });
    res.json(await cash.courierCash(params.id, query));
  }),
);
couriersRouter.post(
  '/:id/cash-handovers',
  P('couriers.cash'),
  validate({ params: id, body: cashHandoverBody }),
  h(async (req, res) => {
    const { params, body } = validated(req, { params: id, body: cashHandoverBody });
    res.status(201).json(await cash.receiveCash(actorOf(req), params.id, body));
  }),
);

export const cashHandoversRouter = Router();
cashHandoversRouter.use(authenticate);
cashHandoversRouter.delete(
  '/:id',
  P('couriers.cash'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    res.json(await cash.deleteHandover(actorOf(req), params.id));
  }),
);

// --- Usta (8.7, 8.8.2) ---
export const masterServicesRouter = Router();
masterServicesRouter.use(authenticate);
masterServicesRouter.get(
  '/',
  P('services.read'),
  h(async (_req, res) => {
    res.json({ items: await master.listMasterServices() });
  }),
);
masterServicesRouter.put(
  '/',
  P('settings.manage'),
  validate({ body: masterServicesPutBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: masterServicesPutBody });
    res.json({ items: await master.putMasterServices(actorOf(req), body) });
  }),
);

export const mastersRouter = Router();
mastersRouter.use(authenticate);
mastersRouter.get(
  '/overview',
  P('masterWorks.read'),
  validate({ query: mastersOverviewQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: mastersOverviewQuery });
    res.json(await master.getMastersOverview(actorOf(req), query.month));
  }),
);

export const masterWorksRouter = Router();
masterWorksRouter.use(authenticate);
masterWorksRouter.get(
  '/',
  P('masterWorks.read'),
  validate({ query: masterWorksQuery }),
  h(async (req, res) => {
    const { query } = validated(req, { query: masterWorksQuery });
    res.json(await master.listWorks(query));
  }),
);
masterWorksRouter.post(
  '/',
  P('masterWorks.manage'),
  validate({ body: masterWorkCreateBody }),
  h(async (req, res) => {
    const { body } = validated(req, { body: masterWorkCreateBody });
    res.status(201).json(await master.createWorkCrm(actorOf(req), body));
  }),
);
masterWorksRouter.post(
  '/:id/approve',
  P('masterWorks.manage'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    res.json(await master.approveWork(actorOf(req), params.id));
  }),
);
masterWorksRouter.delete(
  '/:id',
  P('masterWorks.manage'),
  validate({ params: id }),
  h(async (req, res) => {
    const { params } = validated(req, { params: id });
    await master.deleteWork(actorOf(req), params.id);
    res.status(204).end();
  }),
);
