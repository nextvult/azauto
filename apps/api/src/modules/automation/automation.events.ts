import type { FiringAction } from '@azauto/shared';

/** 6-modul hodisalari (6.9.1, S.4.1). */
declare module '../../lib/domainEvents.js' {
  interface DomainEvents {
    'automation.rule_changed': {
      key: string;
      enabled: boolean;
      dryRun: boolean;
      actorId: string | null;
    };
    'automation.fired': {
      ruleKey: string;
      firingId: string;
      action: FiringAction;
      clientId: string | null;
      dealId: string | null;
      taskId: string | null;
    };
    'follow_up_chain.changed': {
      dealId: string;
      clientId: string;
      status: string;
      step: number;
      nextStepAt: string | null;
    };
  }
}

export {};
