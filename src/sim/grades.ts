// Grades (0.24.0, #518, #558): junior, medior and senior. Production, sales and marketing have all three, the other specialist jobs a junior
// and a senior. Hosts, managers and support staff have none. Skill decides the grade someone should have; they are promoted by hand (or by the
// HR manager), one grade at a time, and paid more for it. Someone short of the grade their skill wants loses morale (see `ambition` in upkeep.ts).
// Nothing here draws a random number.

import { CAMPAIGN_MEDIA, GRADES, type CampaignMedium } from '../config/balance';
import { salaryFor } from './economy';
import type { Employee, GameState, Person, Role, Seniority } from './state';

const THREE: readonly Seniority[] = ['junior', 'medior', 'senior'];
const TWO: readonly Seniority[] = ['junior', 'senior'];

const THREE_GRADES: ReadonlySet<Role> = new Set<Role>(['production', 'journalist', 'sales', 'marketing']);
const TWO_GRADES: ReadonlySet<Role> = new Set<Role>(['writer', 'editor', 'engineer', 'reporter', 'meteorologist', 'scheduler', 'researcher', 'lawyer', 'callAgent']);

/** A grade as the player reads it. */
export const SENIORITY_NAMES: Record<Seniority, string> = { junior: 'Junior', medior: 'Medior', senior: 'Senior' };

/** The grades of a job, lowest first; none for hosts, managers and support staff. */
export function gradesFor(role: Role): readonly Seniority[] {
  return THREE_GRADES.has(role) ? THREE : TWO_GRADES.has(role) ? TWO : [];
}

/** The grade someone's skill wants, or undefined for a job without grades. */
export function wantedSeniority(person: Pick<Person, 'role' | 'skill'>): Seniority | undefined {
  const grades = gradesFor(person.role);
  if (grades.length === 0) return undefined;
  if (grades.length === 3) return person.skill >= GRADES.three.senior ? 'senior' : person.skill >= GRADES.three.medior ? 'medior' : 'junior';
  return person.skill >= GRADES.two.senior ? 'senior' : 'junior';
}

/** How many grades someone is short of the one their skill wants; 0 without a grade of their own (an old test person) or without grades. */
export function gradesShort(person: Pick<Person, 'role' | 'skill' | 'seniority'>): number {
  const wanted = wantedSeniority(person);
  if (!wanted || !person.seniority) return 0;
  const grades = gradesFor(person.role);
  return Math.max(0, grades.indexOf(wanted) - grades.indexOf(person.seniority));
}

/** The pay of a grade of a job, of the going rate. */
export function raiseFor(role: Role, seniority: Seniority | undefined): number {
  if (!seniority) return 1;
  const grades = gradesFor(role);
  if (grades.length === 3) return GRADES.raise.three[seniority];
  if (grades.length === 2) return GRADES.raise.two[seniority as 'junior' | 'senior'] ?? 1;
  return 1;
}

/** What someone is paid at their grade: the going rate for their skill, raised for the grade, to the nearest €50. */
export function goingRate(person: Pick<Person, 'role' | 'skill' | 'fame' | 'seniority'>, game: Pick<GameState, 'difficulty'> & Partial<Pick<GameState, 'headquarters'>>, seniority: Seniority | undefined = person.seniority): number {
  return Math.round((salaryFor(person.role, person.skill, person.fame, game) * raiseFor(person.role, seniority)) / 50) * 50;
}

/** The grade a person is promoted to next: one up, never past what their skill wants. Undefined when there is none. */
export function nextSeniority(person: Pick<Person, 'role' | 'skill' | 'seniority'>): Seniority | undefined {
  if (gradesShort(person) === 0) return undefined;
  const grades = gradesFor(person.role);
  return grades[grades.indexOf(person.seniority!) + 1];
}

/** How well a salesperson works at their job: GRADES.work.shortFactor for each grade short of what it asks for (0.24.0, #559). 1 without a grade. */
export function salesJobFactor(e: Pick<Employee, 'role' | 'seniority' | 'salesJob'>): number {
  if (e.role !== 'sales' || !e.seniority) return 1;
  const asked = GRADES.work.salesJob[e.salesJob ?? 'deals'];
  const short = Math.max(0, THREE.indexOf(asked) - THREE.indexOf(e.seniority));
  return GRADES.work.shortFactor ** short;
}

/** Whether a marketer's grade is enough to lead a medium (0.24.0, #566). Without a grade, any medium. */
export function mayLead(e: Pick<Employee, 'seniority'>, medium: CampaignMedium): boolean {
  return meetsGrade(e, CAMPAIGN_MEDIA[medium].grade);
}

/** Whether someone has a grade or higher (0.24.0, #568). Without a grade (an old test person), any. */
export function meetsGrade(e: Pick<Employee, 'seniority'>, grade: Seniority): boolean {
  return !e.seniority || THREE.indexOf(e.seniority) >= THREE.indexOf(grade);
}

/** Whether someone is senior, or has no grade (an old test person). */
export const isSenior = (e: Pick<Employee, 'seniority'>): boolean => !e.seniority || e.seniority === 'senior';

/** Why someone cannot be promoted a grade today, or null if they can. */
export function seniorityBlocker(employee: Employee): string | null {
  if (gradesFor(employee.role).length === 0) return 'Hosts, managers and support staff have no grades.';
  const wanted = wantedSeniority(employee);
  if (!employee.seniority || !wanted || gradesShort(employee) === 0) return `${employee.name} is not ready for a higher grade: their skill does not ask for one.`;
  if (employee.contract?.held) return `${employee.name} is held to a contract and works no more.`;
  if (employee.leaving) return `${employee.name} is leaving.`;
  if (employee.away) return `${employee.name} is away.`;
  return null;
}
