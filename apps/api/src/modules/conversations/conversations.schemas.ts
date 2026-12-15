import {
  aiSuggestBody,
  channelAccountCreateBody,
  channelAccountPatchBody,
  conversationsQuery,
  draftPutBody,
  forwardMessageBody,
  interventionReasonInput,
  interventionsQuery,
  messageSearchQuery,
  messagesQuery,
  sendMessageBody,
  templateCreateBody,
  templateOrderBody,
  templatePatchBody,
  templateRenderBody,
  testDeleteBody,
  testEditBody,
  testInboundBody,
  testOutboxQuery,
  testReadUpToBody,
  testStatusBody,
} from '@azauto/shared';
import { z } from 'zod';

/** 2-modul so'rov sxemalari (2.18). */

const clientParams = z.object({ clientId: z.uuid() });
const idParams = z.object({ id: z.uuid() });

export const listRequest = { query: conversationsQuery };
export const clientRequest = { params: clientParams };
export const messagesRequest = { params: clientParams, query: messagesQuery };
export const searchRequest = { params: clientParams, query: messageSearchQuery };
export const sendRequest = { params: clientParams, body: sendMessageBody };
export const draftPutRequest = { params: clientParams, body: draftPutBody };
export const aiRequest = {
  params: clientParams.extend({ action: z.enum(['suggest', 'summarize', 'extract']) }),
  body: aiSuggestBody.optional().default({}),
};

export const messageIdRequest = { params: idParams };
export const resendRequest = {
  params: idParams,
  body: z
    .object({ interventionReason: interventionReasonInput.optional() })
    .strict()
    .optional()
    .default({}),
};
export const forwardRequest = { params: idParams, body: forwardMessageBody };

export const templateCreateRequest = { body: templateCreateBody };
export const templatePatchRequest = { params: idParams, body: templatePatchBody };
export const templateIdRequest = { params: idParams };
export const templateOrderRequest = { body: templateOrderBody };
export const templateRenderRequest = { params: idParams, body: templateRenderBody };

export const interventionsRequest = { query: interventionsQuery };
export const interventionReasonRequest = { params: idParams, body: interventionReasonInput };

export const accountCreateRequest = { body: channelAccountCreateBody };
export const accountPatchRequest = { params: idParams, body: channelAccountPatchBody };
export const accountIdRequest = { params: idParams };

export const testInboundRequest = { body: testInboundBody };
export const testStatusRequest = { body: testStatusBody };
export const testReadUpToRequest = { body: testReadUpToBody };
export const testEditRequest = { body: testEditBody };
export const testDeleteRequest = { body: testDeleteBody };
export const testOutboxRequest = { query: testOutboxQuery };
