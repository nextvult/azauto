import type { Segment } from '@azauto/shared';

/**
 * 7-modul domen hodisalari (7.13, S.4.1). Payload JSON (sana — ISO satr).
 */
declare module '../../lib/domainEvents.js' {
  interface DomainEvents {
    'monitor.alert_raised': {
      checkKey: string;
      subject: string;
      group: string;
      code: string;
      params: Record<string, unknown>;
    };
    'monitor.alert_resolved': { checkKey: string; subject: string };
    'backup.finished': { runId: string; kind: string; status: string; remoteStatus: string };
    'data.job_finished': {
      jobId: string;
      kind: string;
      entity: string;
      status: string;
      requestedById: string;
    };
    'print.job_finished': { jobId: string; status: string; requestedById: string };
    'analytics.rolled_up': { segment: Segment; days: string[] };
  }
}

export {};
