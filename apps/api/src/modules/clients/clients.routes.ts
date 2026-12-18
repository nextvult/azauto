import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate } from '../../middleware/validate.js';
import * as c from './clients.controller.js';
import * as s from './clients.schemas.js';

/** 1.13, 1.14, 1.15. Ko'rish huquqi (1.5) servisda; maxsus amallar ruxsat bilan. */
export const clientsRouter = Router();
clientsRouter.use(authenticate);

clientsRouter.get('/', validate(s.listRequest), c.listClients);
clientsRouter.get('/counts', validate(s.countsRequest), c.counts);
clientsRouter.get(
  '/export.csv',
  requirePermission('clients.export'),
  validate(s.exportRequest),
  c.exportCsv,
);
clientsRouter.get(
  '/trash',
  requirePermission('clients.trash'),
  validate(s.trashListRequest),
  c.trashList,
);
clientsRouter.post('/trash', requirePermission('clients.trash'), validate(s.trashRequest), c.trash);
clientsRouter.post(
  '/assign',
  requirePermission('clients.assign'),
  validate(s.assignRequest),
  c.assign,
);
clientsRouter.post('/merge', requirePermission('clients.merge'), validate(s.mergeRequest), c.merge);
clientsRouter.post('/', validate(s.createRequest), c.create);
clientsRouter.get('/:id', validate(s.idRequest), c.get);
clientsRouter.patch('/:id', validate(s.patchRequest), c.patch);
clientsRouter.post(
  '/:id/restore',
  requirePermission('clients.trash'),
  validate(s.idRequest),
  c.restore,
);
clientsRouter.post('/:id/move-segment', validate(s.moveSegmentRequest), c.moveSegment);
clientsRouter.get(
  '/:id/events',
  requirePermission('clients.history'),
  validate(s.eventsRequest),
  c.events,
);
clientsRouter.put('/:id/star', validate(s.idRequest), c.star);
clientsRouter.delete('/:id/star', validate(s.idRequest), c.unstar);
clientsRouter.get('/:id/vehicles', validate(s.idRequest), c.listVehicles);
clientsRouter.post('/:id/vehicles', validate(s.addVehicleRequest), c.addVehicle);
clientsRouter.get('/:id/complaints', validate(s.idRequest), c.listComplaints);
clientsRouter.post('/:id/complaints', validate(s.complaintCreateRequest), c.createComplaint);
clientsRouter.get('/:id/product-requests', validate(s.idRequest), c.listProductRequests);
clientsRouter.post(
  '/:id/product-requests',
  validate(s.productRequestCreateRequest),
  c.createProductRequest,
);

export const vehiclesRouter = Router();
vehiclesRouter.use(authenticate);
vehiclesRouter.get('/models', validate(s.vehicleModelsRequest), c.vehicleModels);
vehiclesRouter.patch('/:id', validate(s.patchVehicleRequest), c.patchVehicle);
vehiclesRouter.delete('/:id', validate(s.idRequest), c.deleteVehicle);

export const complaintsRouter = Router();
complaintsRouter.use(authenticate);
complaintsRouter.post('/:id/resolve', validate(s.complaintResolveRequest), c.resolveComplaint);

export const productRequestsRouter = Router();
productRequestsRouter.use(authenticate);
productRequestsRouter.post(
  '/:id/resolve',
  validate(s.productRequestResolveRequest),
  c.resolveProductRequest,
);

export const customFieldsRouter = Router();
customFieldsRouter.use(authenticate);
customFieldsRouter.get('/', validate(s.customFieldsGetRequest), c.getCustomFields);
customFieldsRouter.put(
  '/',
  requirePermission('settings.manage'),
  validate(s.customFieldsPutRequest),
  c.putCustomFields,
);
