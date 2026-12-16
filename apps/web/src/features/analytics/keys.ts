import type { AnalyticsQuery } from './demo';

// F.5.2: analitika so'rov kalitlari.
export const analyticsKeys = {
  all: ['analytics'] as const,
  report: (q: AnalyticsQuery) => ['analytics', 'report', q] as const,
};
