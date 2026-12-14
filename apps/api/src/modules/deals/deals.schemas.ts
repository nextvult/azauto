import {
  boardColumnParams,
  boardColumnQuery,
  boardQuery,
  dealLoseBody,
  dealPatchBody,
  dealReopenBody,
  dealSpamBody,
  dealStageBody,
  dealWinBody,
  idParams,
  unsortedQuery,
} from '@azauto/shared';

export const boardRequest = { query: boardQuery };
export const boardColumnRequest = { params: boardColumnParams, query: boardColumnQuery };
export const unsortedRequest = { query: unsortedQuery };
export const dealIdRequest = { params: idParams };
export const stageRequest = { params: idParams, body: dealStageBody };
export const winRequest = { params: idParams, body: dealWinBody };
export const loseRequest = { params: idParams, body: dealLoseBody };
export const spamRequest = { params: idParams, body: dealSpamBody };
export const reopenRequest = { params: idParams, body: dealReopenBody };
export const patchRequest = { params: idParams, body: dealPatchBody };
