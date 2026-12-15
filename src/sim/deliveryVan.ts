// Your own delivery van (0.25.0, #611): bought in the Garage, driven by a post room clerk on the driver task, at the hours you set. It replaces the
// hired courier on the days it drives. The numbers are in DELIVERY_VAN (config/balance.ts). Nothing here draws from the random stream.

import { DELIVERY, DELIVERY_VAN } from '../config/balance';
import { OFFICE_DAY } from '../config/world';
import { isUnlocked } from './unlocks';
import { worthAt } from './tech';
import type { Desks } from './office';
import type { DeliveryVan, Employee, GameState } from './state';
import { taskOf } from './upkeep';

/** Why the van can't be bought, or null: the merchandise level opens it, and you have one van at most. */
export function deliveryVanBlocker(state: GameState): string | null {
  if (!isUnlocked(state, 'merchandise')) return 'The delivery van opens with merchandise.';
  return state.deliveryVan ? 'You have a delivery van already.' : null;
}

/** What the van sells for on a day: as a news van does, less as it ages. */
export const deliveryVanValue = (van: DeliveryVan, day: number): number => Math.round(van.price * worthAt(day - van.boughtOn));

/** The clerk at a sorting case who drives the van, or null. */
export function driverOf(state: GameState, desked: Desks): Employee | null {
  return state.employees.find((e) => e.role === 'clerk' && taskOf(e) === 'driver' && desked.has(e.id)) ?? null;
}

/** Whether your own van drives today: you own it and a driver is at work. Else the hired courier comes. */
export const vanDrives = (state: GameState, desked: Desks): boolean => !!state.deliveryVan && state.deliveryVan.runs.length > 0 && !!driverOf(state, desked);

/** Hours a trip can be set to: the whole hours of the office day. */
export const RUN_HOURS: readonly number[] = Array.from({ length: OFFICE_DAY.to - OFFICE_DAY.from }, (_, i) => OFFICE_DAY.from + i);

/** Why these trip hours are not allowed, or null: one to `maxRuns`, each a whole hour in office hours, none twice. */
export function runsBlocker(runs: readonly number[]): string | null {
  if (runs.length > DELIVERY_VAN.maxRuns) return `The van makes ${DELIVERY_VAN.maxRuns} trips a day at most.`;
  if (runs.some((h) => !Number.isInteger(h) || h < OFFICE_DAY.from || h >= OFFICE_DAY.to)) return 'A trip starts on a whole hour in office hours.';
  if (new Set(runs).size !== runs.length) return 'Two trips cannot start at the same hour.';
  return null;
}

/** The hours the goods are brought and taken, by who comes: the van's own trips, or the courier's two. Sorted. */
export function tripHours(state: GameState, desked: Desks): { hours: number[]; own: boolean } {
  if (state.deliveryVan && vanDrives(state, desked)) return { hours: [...state.deliveryVan.runs].sort((a, b) => a - b), own: true };
  return { hours: [DELIVERY.morning, DELIVERY.afternoon], own: false };
}
