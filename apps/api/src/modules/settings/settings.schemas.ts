import { settingScopeField, settingsPatchBody } from '@azauto/shared';
import { z } from 'zod';

export const patchSettingsRequest = { body: settingsPatchBody };
export const resetSettingRequest = {
  params: z.object({ key: z.string().min(1).max(100) }),
  query: z.object({ scope: settingScopeField.default('GLOBAL') }),
};
