import { domainEvents } from '../../lib/domainEvents.js';
import { syncMemberForUser } from '../distribution/distribution.service.js';
import { registerClientsDataEntity } from './clients.import.js';

/** 1-modul tinglovchilari va registr yozuvlari (API va worker ikkalasida). */
export function registerCrm(): void {
  // 1.9.4: yangi faol operator avtomatik a'zo; o'chirilgan/faolsizlantirilgan — chiqariladi.
  domainEvents.on('user.created', (p) => syncMemberForUser(p.userId), {
    id: 'crm.distribution.user_created',
    mode: 'async',
  });
  domainEvents.on('user.updated', (p) => syncMemberForUser(p.userId), {
    id: 'crm.distribution.user_updated',
    mode: 'async',
  });
  domainEvents.on('user.deleted', (p) => syncMemberForUser(p.userId), {
    id: 'crm.distribution.user_deleted',
    mode: 'async',
  });
  registerClientsDataEntity();
}
