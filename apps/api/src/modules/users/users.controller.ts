import type { RequestHandler } from 'express';
import { actorOf } from '../../middleware/auth.js';
import { validated } from '../../middleware/validate.js';
import {
  createUserRequest,
  listUsersRequest,
  setPasswordRequest,
  updateUserRequest,
  userIdRequest,
} from './users.schemas.js';
import * as users from './users.service.js';

export const list: RequestHandler = async (req, res) => {
  const { query } = validated(req, listUsersRequest);
  // `users.read` bo'lmasa — faqat id, name, role, isActive (0.9).
  res.json(await users.listUsers(query, actorOf(req).permissions.has('users.read')));
};

export const get: RequestHandler = async (req, res) => {
  const { params } = validated(req, userIdRequest);
  res.json(await users.getUser(params.id));
};

export const create: RequestHandler = async (req, res) => {
  const { body } = validated(req, createUserRequest);
  res.status(201).json(await users.createUser(actorOf(req), body));
};

export const update: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, updateUserRequest);
  res.json(await users.updateUser(actorOf(req), params.id, body));
};

export const setPassword: RequestHandler = async (req, res) => {
  const { params, body } = validated(req, setPasswordRequest);
  await users.setUserPassword(actorOf(req), params.id, body.password);
  res.status(204).end();
};

export const remove: RequestHandler = async (req, res) => {
  const { params } = validated(req, userIdRequest);
  await users.deleteUser(actorOf(req), params.id);
  res.status(204).end();
};

export const listSessions: RequestHandler = async (req, res) => {
  const { params } = validated(req, userIdRequest);
  res.json(await users.listUserSessions(params.id));
};

export const revokeSessions: RequestHandler = async (req, res) => {
  const { params } = validated(req, userIdRequest);
  await users.revokeUserSessions(actorOf(req), params.id);
  res.status(204).end();
};
