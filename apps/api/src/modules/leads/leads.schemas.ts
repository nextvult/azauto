import { idParams, leadSourceCreateBody, leadSourcePatchBody, slugParams } from '@azauto/shared';
import { z } from 'zod';

export const createRequest = { body: leadSourceCreateBody };
export const patchRequest = { params: idParams, body: leadSourcePatchBody };
export const idRequest = { params: idParams };
export const formRequest = { params: slugParams };
/** Ochiq forma tanasi: tekis obyekt (JSON yoki urlencoded). Maydonlar servisda tekshiriladi. */
export const submitRequest = {
  params: slugParams,
  body: z.record(z.string().max(100), z.unknown()),
};
