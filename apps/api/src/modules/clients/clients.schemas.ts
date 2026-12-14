import {
  clientAssignBody,
  clientCountsQuery,
  clientCreateBody,
  clientIdsBody,
  clientListQuery,
  clientMergeBody,
  clientPatchBody,
  complaintCreateBody,
  complaintResolveBody,
  customFieldsPutBody,
  customFieldsQuery,
  eventsQuery,
  idParams,
  moveSegmentBody,
  productRequestCreateBody,
  productRequestResolveBody,
  trashQuery,
  vehicleInput,
  vehicleModelsQuery,
  vehiclePatch,
} from '@azauto/shared';

export const listRequest = { query: clientListQuery };
export const countsRequest = { query: clientCountsQuery };
export const exportRequest = { query: clientListQuery.omit({ cursor: true, limit: true }) };
export const createRequest = { body: clientCreateBody };
export const idRequest = { params: idParams };
export const patchRequest = { params: idParams, body: clientPatchBody };
export const assignRequest = { body: clientAssignBody };
export const trashRequest = { body: clientIdsBody };
export const trashListRequest = { query: trashQuery };
export const mergeRequest = { body: clientMergeBody };
export const moveSegmentRequest = { params: idParams, body: moveSegmentBody };
export const eventsRequest = { params: idParams, query: eventsQuery };
export const addVehicleRequest = { params: idParams, body: vehicleInput };
export const patchVehicleRequest = { params: idParams, body: vehiclePatch };
export const vehicleModelsRequest = { query: vehicleModelsQuery };
export const complaintCreateRequest = { params: idParams, body: complaintCreateBody };
export const complaintResolveRequest = { params: idParams, body: complaintResolveBody };
export const productRequestCreateRequest = { params: idParams, body: productRequestCreateBody };
export const productRequestResolveRequest = { params: idParams, body: productRequestResolveBody };
export const customFieldsGetRequest = { query: customFieldsQuery };
export const customFieldsPutRequest = { body: customFieldsPutBody };
