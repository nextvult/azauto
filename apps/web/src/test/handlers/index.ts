import { authHandlers } from './auth';
import { badgesHandlers } from './badges';
import { customFieldsHandlers } from './customFields';
import { pipelineHandlers } from './pipeline';
import { settingsHandlers } from './settings';

/** Setup'da ulanadigan standart handlerlar. Yangi modul o'z faylini shu yerga qo'shadi. */
export const handlers = [
  ...authHandlers,
  ...settingsHandlers,
  ...pipelineHandlers,
  ...customFieldsHandlers,
  ...badgesHandlers,
];

export { createAuthHandlers, refreshUnauthorized } from './auth';
export { createSettingsHandlers } from './settings';
export { createPipelineHandlers, defaultStages } from './pipeline';
export { createCustomFieldsHandlers } from './customFields';
export { createBadgesHandlers, createUnsortedCountHandlers } from './badges';
