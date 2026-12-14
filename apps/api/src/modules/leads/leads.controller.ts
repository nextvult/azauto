import type { RequestHandler } from 'express';
import { actorOf } from '../../middleware/auth.js';
import { validated } from '../../middleware/validate.js';
import {
  createRequest,
  formRequest,
  idRequest,
  patchRequest,
  submitRequest,
} from './leads.schemas.js';
import * as leads from './leads.service.js';

export const list: RequestHandler = async (req, res) => {
  res.json(await leads.listLeadSources(actorOf(req).segment));
};

export const create: RequestHandler = async (req, res) => {
  const { body } = validated(req, createRequest);
  res.status(201).json(await leads.createLeadSource(body, actorOf(req)));
};

export const update: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, patchRequest);
  res.json(await leads.updateLeadSource(params.id, body, actorOf(req)));
};

export const remove: RequestHandler = async (req, res) => {
  const { params } = validated(req, idRequest);
  await leads.deleteLeadSource(params.id, actorOf(req));
  res.status(204).end();
};

export const getForm: RequestHandler = async (req, res) => {
  const { params } = validated(req, formRequest);
  res.json(await leads.getPublicForm(params.slug));
};

export const submitForm: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, submitRequest);
  res.json(
    await leads.submitPublicForm(params.slug, body, {
      ip: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
    }),
  );
};
