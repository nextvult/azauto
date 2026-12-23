import type { DealCard } from '../types';

// Navbat qatori — doska kartochkasi bilan bir xil DTO (board.service `card()`), shuning uchun
// `../types` dagini ishlatamiz; bu yerda faqat navbatga xos turlar.
export type { DealCard, DealCardPage } from '../types';

/** `POST /clients/assign` javobi (`clients.admin` `assignClients`). */
export type AssignResult = { updated: number };

/** Tayinlash oynasidagi xodim: `GET /users` (`users.readBasic`) javobidan kerakli qism. */
export type StaffOption = { id: string; name: string; role: string; isActive: boolean };

/** `GET /deals/:id/accept` javobidan ishlatiladigan qism (to'liq `Deal` ../types da). */
export type AcceptedDeal = Pick<DealCard, 'version'> & { id: string; clientId: string };
