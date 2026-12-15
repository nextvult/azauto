import type { ClientVehicle } from '../types';

/** Mashina avtosaqlash navbati kaliti (F.11.1). */
export const VEHICLE_ENTITY = 'vehicle';

/** Ro'yxat va tanlovlarda mashina nomi: «Model · yil». */
export function vehicleTitle(v: Pick<ClientVehicle, 'model' | 'year'>): string {
  return v.year ? `${v.model} · ${v.year}` : v.model;
}
