import { uuid } from '@/lib/uuid';
import type { DistributionMember, DistributionResponse } from '../types';

let n = 0;

export function makeMember(over: Partial<DistributionMember> = {}): DistributionMember {
  n += 1;
  return { userId: uuid(), receivesLeads: true, name: `Xodim ${n}`, onShiftNow: true, ...over };
}

export function makeDistribution(over: Partial<DistributionResponse> = {}): DistributionResponse {
  return {
    segment: 'RETAIL',
    mode: 'FIRST_REPLY',
    lastAssignedUserId: null,
    version: 0,
    members: [],
    ...over,
  };
}
