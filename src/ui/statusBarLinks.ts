import { STRIKES } from '../config/balance';
import type { Destination } from './App';

/** The figures of the status bar that open a window when clicked (#797), and which one. */
export const BAR_LINKS = {
  level: { to: 'milestones', name: 'Milestones' },
  money: { to: 'finance', name: 'Finance' },
  result: { to: 'finance', name: 'Finance' },
  listeners: { to: 'broadcast:ratings', name: 'Ratings' },
  viewers: { to: 'broadcast:ratings', name: 'Ratings' },
  research: { to: 'research', name: 'Research' },
  morale: { to: 'office', name: 'Office' },
  prestige: { to: 'milestones', name: 'Milestones' },
  rank: { to: 'broadcast:ratings', name: 'Ratings' },
} as const satisfies Record<string, { to: Destination; name: string }>;
export type BarLink = keyof typeof BAR_LINKS;

/** The tip of a figure that opens a window: "Money: open Finance". */
export function linkTitle(label: string, link: BarLink): string {
  return `${label}: open ${BAR_LINKS[link].name}`;
}

/** The face next to the company's morale: sad when it is as low as a team that threatens to strike. */
export function moraleIsLow(morale: number): boolean {
  return morale < STRIKES.below;
}
