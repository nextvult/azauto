import {
  idParams,
  userCreateBody,
  userListQuery,
  userPasswordBody,
  userUpdateBody,
} from '@azauto/shared';

export const listUsersRequest = { query: userListQuery };
export const userIdRequest = { params: idParams };
export const createUserRequest = { body: userCreateBody };
export const updateUserRequest = { params: idParams, body: userUpdateBody };
export const setPasswordRequest = { params: idParams, body: userPasswordBody };
