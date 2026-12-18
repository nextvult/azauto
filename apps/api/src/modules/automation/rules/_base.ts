import { AUTOMATION_RULES, type AutomationRuleKey } from '@azauto/shared';
import type { RuleDefinition } from '../engine/registry.js';

/** Qoida meta-ma'lumoti `packages/shared` jadvalidan (6.12 seed, 6.4.2 usul). */
export function base(
  key: AutomationRuleKey,
): Pick<
  RuleDefinition,
  'key' | 'group' | 'segments' | 'mechanism' | 'defaultEnabled' | 'canDisable' | 'requires'
> {
  const m = AUTOMATION_RULES[key];
  return {
    key,
    group: m.group,
    segments: m.segments,
    mechanism: m.mechanism,
    defaultEnabled: m.defaultEnabled,
    canDisable: m.canDisable,
    ...(m.requires ? { requires: m.requires } : {}),
  };
}
