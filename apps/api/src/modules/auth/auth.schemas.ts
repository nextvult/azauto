import { changePasswordBody, idParams, loginBody } from '@azauto/shared';

export const loginRequest = { body: loginBody };
export const changePasswordRequest = { body: changePasswordBody };
export const sessionIdRequest = { params: idParams };
