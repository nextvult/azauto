import type { RequestHandler } from 'express';
import { actorOf } from '../../middleware/auth.js';
import { validated } from '../../middleware/validate.js';
import * as board from './board.service.js';
import {
  boardColumnRequest,
  boardRequest,
  dealIdRequest,
  loseRequest,
  patchRequest,
  reopenRequest,
  spamRequest,
  stageRequest,
  unsortedRequest,
  winRequest,
} from './deals.schemas.js';
import * as deals from './deals.service.js';
import { acceptDeal } from './ingest.service.js';

export const getBoard: RequestHandler = async (req, res) => {
  const { query } = validated(req, boardRequest);
  res.json(await board.getBoard(actorOf(req), query));
};

export const getColumn: RequestHandler = async (req, res) => {
  const { params, query } = validated(req, boardColumnRequest);
  res.json(await board.getBoardColumn(actorOf(req), params.stageId, query));
};

export const unsorted: RequestHandler = async (req, res) => {
  const { query } = validated(req, unsortedRequest);
  res.json(await board.listUnsorted(actorOf(req), query));
};

export const get: RequestHandler = async (req, res) => {
  const { params } = validated(req, dealIdRequest);
  res.json(await deals.getDealForActor(actorOf(req), params.id));
};

export const changeStage: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, stageRequest);
  const r = await deals.changeDealStage(params.id, body, actorOf(req));
  // `result`: `STATE_CHANGED` bo'lsa hech narsa o'zgarmagan (1.7.1, `expectedFromStageId`).
  res.json({ ...deals.dealView(r.deal), result: r.result });
};

export const win: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, winRequest);
  res.json(deals.dealView(await deals.winDeal(params.id, body, actorOf(req))));
};

export const lose: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, loseRequest);
  res.json(deals.dealView(await deals.loseDeal(params.id, body, actorOf(req))));
};

export const spam: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, spamRequest);
  res.json(deals.dealView(await deals.markSpam(params.id, body, actorOf(req))));
};

export const reopen: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, reopenRequest);
  res.json(deals.dealView(await deals.reopenDeal(params.id, body, actorOf(req))));
};

export const patch: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, patchRequest);
  res.json(deals.dealView(await deals.patchDeal(params.id, body, actorOf(req))));
};

export const markUnread: RequestHandler = async (req, res) => {
  const { params } = validated(req, dealIdRequest);
  res.json(deals.dealView(await deals.markUnread(params.id, actorOf(req))));
};

export const accept: RequestHandler = async (req, res) => {
  const { params } = validated(req, dealIdRequest);
  res.json(deals.dealView(await acceptDeal(actorOf(req), params.id)));
};
