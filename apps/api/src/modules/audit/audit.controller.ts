import type { RequestHandler } from 'express';
import { validated } from '../../middleware/validate.js';
import { listAuditRequest } from './audit.schemas.js';
import { listAudit } from './audit.service.js';

export const list: RequestHandler = async (req, res) => {
  const { query } = validated(req, listAuditRequest);
  res.json(await listAudit(query));
};
