import type { Segment } from '@azauto/shared';

/**
 * 9-modul domen hodisalari (9.24.1, S.4.1). `call.completed` va `call.missed` 3-modulda
 * (`tasks.events.ts`) e'lon qilingan — payload bir xil, bu yerda takrorlanmaydi.
 * Vaqtlar ISO satr (async tinglovchilar JSON oladi).
 */
declare module '../../lib/domainEvents.js' {
  interface DomainEvents {
    'integration.status_changed': {
      integrationId: string;
      kind: string;
      from: string;
      to: string;
      errorCode?: string | null;
    };
    'integration.inbound_failed': { inboxId: string; provider: string; error: string };
    'call.recording_attached': { callId: string };
    'transcript.completed': {
      transcriptId: string;
      subjectType: 'CALL' | 'MESSAGE';
      subjectId: string;
      clientId: string;
      summary: Record<string, unknown> | null;
    };
    'coach.call_evaluated': {
      callId: string;
      userId: string;
      clientId: string | null;
      score: number;
    };
    'coach.daily_report_ready': { userId: string; date: string; grade: string };
    'telegram.staff_linked': { userId: string };
    'telegram.staff_unlinked': { userId: string };
  }
}

export type { Segment };
