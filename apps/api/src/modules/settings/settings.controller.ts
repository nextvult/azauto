import type { RequestHandler } from 'express';
import { metaOf } from '../../lib/actor.js';
import { actorOf } from '../../middleware/auth.js';
import { validated } from '../../middleware/validate.js';
import { patchSettingsRequest, resetSettingRequest } from './settings.schemas.js';
import * as settings from './settings.service.js';

export const list: RequestHandler = async (req, res) => {
  res.json(await settings.listSettings(actorOf(req).segment));
};

export const listPublic: RequestHandler = async (req, res) => {
  res.json(await settings.listPublicSettings(actorOf(req).segment));
};

export const patch: RequestHandler = async (req, res) => {
  const { body } = validated(req, patchSettingsRequest);
  res.json(await settings.updateSettings(body.items, metaOf(actorOf(req))));
};

export const reset: RequestHandler = async (req, res) => {
  const { params, query } = validated(req, resetSettingRequest);
  await settings.resetSetting(params.key, query.scope, metaOf(actorOf(req)));
  res.status(204).end();
};
