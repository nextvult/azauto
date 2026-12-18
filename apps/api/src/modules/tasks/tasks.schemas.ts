import {
  notificationsQuery,
  pushSubscribeBody,
  pushUnsubscribeBody,
  taskBoardQuery,
  taskBulkBody,
  taskColumnQuery,
  taskCompleteBody,
  taskCountsQuery,
  taskCreateBody,
  taskDoneQuery,
  taskPatchBody,
} from '@azauto/shared';
import { z } from 'zod';

/** 3-modul so'rov sxemalari (3.21). */

const idParams = z.object({ id: z.uuid() });

export const boardRequest = { query: taskBoardQuery };
export const columnRequest = { params: z.object({ column: z.string() }), query: taskColumnQuery };
export const doneRequest = { query: taskDoneQuery };
export const countsRequest = { query: taskCountsQuery };
export const idRequest = { params: idParams };
export const createRequest = { body: taskCreateBody };
export const patchRequest = { params: idParams, body: taskPatchBody };
export const completeRequest = { params: idParams, body: taskCompleteBody };
export const bulkRequest = { body: taskBulkBody };
export const notificationsRequest = { query: notificationsQuery };
export const subscribeRequest = { body: pushSubscribeBody };
export const unsubscribeRequest = { body: pushUnsubscribeBody };
