/**
 * 6-modulning ochiq servislari (S.2.11, S.3.7). Boshqa modullar (7, 9) shu fayldan oladi.
 */
export {
  listen,
  registerRule,
  type RuleContext,
  type RuleDefinition,
  type RuleJobData,
} from './engine/registry.js';
export { registerReportSection } from '../../lib/registries.js';
export { getAutomationClientStates } from './engine/projection.js';
export { applyExtractedClientInfo, type ExtractedClientInfo } from './extract.service.js';
