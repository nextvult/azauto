import type { RequestHandler } from 'express';
import { actorOf } from '../../middleware/auth.js';
import { validated } from '../../middleware/validate.js';
import * as admin from './clients.admin.js';
import { csvLine, EXPORT_COLUMNS, exportClientRows } from './clients.list.js';
import * as list from './clients.list.js';
import * as s from './clients.schemas.js';
import * as clients from './clients.service.js';
import * as customFields from './customFields.service.js';
import { mergeClients } from './merge.service.js';
import * as requests from './requests.service.js';

export const listClients: RequestHandler = async (req, res) => {
  const { query } = validated(req, s.listRequest);
  res.json(await list.listClients(actorOf(req), query));
};

export const counts: RequestHandler = async (req, res) => {
  const { query } = validated(req, s.countsRequest);
  res.json(await list.countClients(actorOf(req), query));
};

/** 1.13.4: oqim bilan, 1000 tadan; UTF-8 BOM (Excel uchun). */
export const exportCsv: RequestHandler = async (req, res) => {
  const { query } = validated(req, s.exportRequest);
  const actor = actorOf(req);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="clients.csv"');
  res.write(`\uFEFF${csvLine(EXPORT_COLUMNS)}`);
  for await (const batch of exportClientRows({ segment: actor.segment, actor, filters: query })) {
    const chunk = batch.map((r) => csvLine(EXPORT_COLUMNS.map((k) => r[k] ?? ''))).join('');
    if (!res.write(chunk)) await new Promise((r) => res.once('drain', r));
  }
  res.end();
};

export const create: RequestHandler = async (req, res) => {
  const { body } = validated(req, s.createRequest);
  res.status(201).json(await clients.createClient(actorOf(req), body));
};

export const get: RequestHandler = async (req, res) => {
  const { params } = validated(req, s.idRequest);
  res.json(await clients.getClientCard(actorOf(req), params.id));
};

export const listVehicles: RequestHandler = async (req, res) => {
  const { params } = validated(req, s.idRequest);
  res.json(await clients.listClientVehicles(actorOf(req), params.id));
};

export const patch: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, s.patchRequest);
  const actor = actorOf(req);
  await clients.updateClient(params.id, body, actor);
  res.json(await clients.getClientCard(actor, params.id));
};

export const assign: RequestHandler = async (req, res) => {
  const { body } = validated(req, s.assignRequest);
  res.json(await admin.assignClients(actorOf(req), body));
};

export const trash: RequestHandler = async (req, res) => {
  const { body } = validated(req, s.trashRequest);
  res.json(await admin.trashClients(actorOf(req), body.clientIds));
};

export const trashList: RequestHandler = async (req, res) => {
  const { query } = validated(req, s.trashListRequest);
  res.json(await admin.listTrash(actorOf(req), query));
};

export const restore: RequestHandler = async (req, res) => {
  const { params } = validated(req, s.idRequest);
  const actor = actorOf(req);
  await admin.restoreClient(actor, params.id);
  res.json(await clients.getClientCard(actor, params.id));
};

export const merge: RequestHandler = async (req, res) => {
  const { body } = validated(req, s.mergeRequest);
  const actor = actorOf(req);
  const r = await mergeClients(body.primaryId, body.secondaryId, actor);
  res.json(await clients.getClientCard(actor, r.primaryId));
};

export const moveSegment: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, s.moveSegmentRequest);
  res.json(await admin.moveClientSegment(actorOf(req), params.id, body.to));
};

export const events: RequestHandler = async (req, res) => {
  const { params, query } = validated(req, s.eventsRequest);
  res.json(await clients.listClientEvents(actorOf(req), params.id, query));
};

export const star: RequestHandler = async (req, res) => {
  const { params } = validated(req, s.idRequest);
  await clients.setStar(actorOf(req), params.id, true);
  res.status(204).end();
};

export const unstar: RequestHandler = async (req, res) => {
  const { params } = validated(req, s.idRequest);
  await clients.setStar(actorOf(req), params.id, false);
  res.status(204).end();
};

// --- Mashinalar ---

export const addVehicle: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, s.addVehicleRequest);
  res.status(201).json(await clients.addClientVehicle(params.id, body, actorOf(req)));
};

export const patchVehicle: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, s.patchVehicleRequest);
  res.json(await clients.updateVehicle(params.id, body, actorOf(req)));
};

export const deleteVehicle: RequestHandler = async (req, res) => {
  const { params } = validated(req, s.idRequest);
  await clients.deleteVehicle(params.id, actorOf(req));
  res.status(204).end();
};

export const vehicleModels: RequestHandler = async (req, res) => {
  const { query } = validated(req, s.vehicleModelsRequest);
  res.json(await clients.searchVehicleModels(query.q));
};

// --- Shikoyatlar va tovar so'rovlari ---

export const createComplaint: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, s.complaintCreateRequest);
  res.status(201).json(await requests.createComplaint(params.id, body, actorOf(req)));
};

export const listComplaints: RequestHandler = async (req, res) => {
  const { params } = validated(req, s.idRequest);
  res.json(await requests.listComplaints(params.id, actorOf(req)));
};

export const resolveComplaint: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, s.complaintResolveRequest);
  res.json(await requests.resolveComplaint(params.id, body, actorOf(req)));
};

export const createProductRequest: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, s.productRequestCreateRequest);
  res.status(201).json(await requests.createProductRequest(params.id, body, actorOf(req)));
};

export const listProductRequests: RequestHandler = async (req, res) => {
  const { params } = validated(req, s.idRequest);
  res.json(await requests.listProductRequests(params.id, actorOf(req)));
};

export const resolveProductRequest: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, s.productRequestResolveRequest);
  res.json(await requests.resolveProductRequest(params.id, body, actorOf(req)));
};

// --- Qo'shimcha maydonlar ---

export const getCustomFields: RequestHandler = async (req, res) => {
  const { query } = validated(req, s.customFieldsGetRequest);
  res.json({
    items: await customFields.listFieldDefs(query.all ? undefined : actorOf(req).segment),
  });
};

export const putCustomFields: RequestHandler = async (req, res) => {
  const { body } = validated(req, s.customFieldsPutRequest);
  res.json({ items: await customFields.saveFieldDefs(actorOf(req), body) });
};
