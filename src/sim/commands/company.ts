// The company, the inbox and research.

import { cleanLook, isLook, type Look } from '../../config/looks';
import { toCalendarDate } from '../calendar';
import { cleanName } from '../newGame';
import { decadeBlocker, decadeCost, researchBlocker, researchCost } from '../tech';
import { isUnlocked, lockedReason } from '../unlocks';
import { getTech, type TechId } from '../../config/tech';
import { GRACE, MAX_TODOS, TODO_LENGTH } from '../../config/balance';
import { serversWarning } from '../servers';
import { MAIL_GROUPS, type MailGroup } from '../inbox';
import { marketResearchBlocker } from '../marketResearch';
import { addMessage, type GameState, type Id, type ResearchTask } from '../state';
import { type ActionResult, act, fail } from './core';

/** Changes the name of the player and of the company. The headquarters stay where they are. */
export function renameCompany(state: GameState, playerName: string, companyName: string): ActionResult {
  return act(state, (draft) => {
    if (!cleanName(playerName)) return fail('Fill in your name.');
    if (!cleanName(companyName)) return fail('Give your company a name.');
    draft.playerName = cleanName(playerName);
    draft.companyName = cleanName(companyName);
  });
}

/** Changes what the player looks like: the CEO in the office. */
export function setLook(state: GameState, look: Look): ActionResult {
  return act(state, (draft) => {
    if (!isLook(look)) return fail('Choose a character.');
    draft.look = cleanLook(look);
  });
}

/** Switches a group of e-mail on or off (0.21.0, #349). Mail already in the inbox stays; what was not sent is not sent later. */
export function setMailGroup(state: GameState, group: MailGroup, on: boolean): ActionResult {
  return act(state, (draft) => {
    if (!MAIL_GROUPS.some((g) => g.id === group)) return fail('There is no such group of e-mail.');
    draft.mailOff = on ? draft.mailOff.filter((g) => g !== group) : draft.mailOff.includes(group) ? draft.mailOff : [...draft.mailOff, group];
  });
}

/** Adds a line to the to-do list (#500). Time, money and the random draws are not touched. */
export function addTodo(state: GameState, text: string): ActionResult {
  return act(state, (draft) => {
    const line = text.replace(/\s+/g, ' ').trim();
    if (!line) return fail('Write what you want to do.');
    if (line.length > TODO_LENGTH) return fail(`Keep it to ${TODO_LENGTH} letters.`);
    if (draft.todos.length >= MAX_TODOS) return fail(`The list holds ${MAX_TODOS} lines. Clear some first.`);
    draft.todos.push({ id: draft.nextTodoId, text: line, done: false, day: draft.day });
    draft.nextTodoId += 1;
  });
}

/** Ticks a line of the to-do list off, or back on. */
export function setTodoDone(state: GameState, id: number, done: boolean): ActionResult {
  return act(state, (draft) => {
    const todo = draft.todos.find((t) => t.id === id);
    if (!todo) return fail('That line is no longer on the list.');
    todo.done = done;
  });
}

/** Takes a line off the to-do list. */
export function removeTodo(state: GameState, id: number): ActionResult {
  return act(state, (draft) => {
    if (!draft.todos.some((t) => t.id === id)) return fail('That line is no longer on the list.');
    draft.todos = draft.todos.filter((t) => t.id !== id);
  });
}

/** Takes every ticked line off the to-do list. */
export function clearDoneTodos(state: GameState): ActionResult {
  return act(state, (draft) => {
    draft.todos = draft.todos.filter((t) => !t.done);
  });
}

/** Opens an e-mail in the inbox: it is read. */
export function readMessage(state: GameState, messageId: number): ActionResult {
  return act(state, (draft) => {
    const message = draft.messages.find((m) => m.id === messageId);
    if (!message) return fail('That e-mail is no longer in the inbox.');
    message.read = true;
  });
}

/** Sets an e-mail back to unread (#501), so you can find it again. */
export function unreadMessage(state: GameState, messageId: number): ActionResult {
  return act(state, (draft) => {
    const message = draft.messages.find((m) => m.id === messageId);
    if (!message) return fail('That e-mail is no longer in the inbox.');
    message.read = false;
  });
}

/** Marks every e-mail in the inbox as read. */
export function readAllMessages(state: GameState): ActionResult {
  return act(state, (draft) => {
    for (const message of draft.messages) message.read = true;
  });
}

/** Sets what a researcher works on (0.25.0, #666): research points, or market research for the Ratings window, which needs a head of R&D at work. */
export function setResearchTask(state: GameState, employeeId: Id, task: ResearchTask): ActionResult {
  return act(state, (draft) => {
    const employee = draft.employees.find((e) => e.id === employeeId);
    if (!employee || employee.role !== 'researcher') return fail('Only a researcher has a task to set.');
    const waiting = task === 'market' ? marketResearchBlocker(draft) : null;
    if (waiting) return fail(waiting);
    employee.researchTask = task;
  });
}

export function research(state: GameState, techId: TechId): ActionResult {
  return act(state, (draft) => {
    if (!isUnlocked(draft, 'research')) return fail(lockedReason('research'));
    const tech = getTech(techId);
    const blocker = researchBlocker(draft, tech);
    if (blocker) return fail(blocker === 'Not enough research points' ? `${tech.name} needs ${researchCost(tech, toCalendarDate(draft.day).year)} research points.` : `${tech.name}: ${blocker.toLowerCase()}.`);
    draft.researchPoints -= researchCost(tech, toCalendarDate(draft.day).year);
    draft.techs.push(techId);
    addMessage(draft, 'good', `We have completed research on ${tech.name}. You have now unlocked ${tech.description.charAt(0).toLowerCase()}${tech.description.slice(1)}`, undefined, techId === 'socialMedia' ? 'marketing' : undefined, 'researcher', 'research');
    // The PC era (0.25.0, #634): from now on every channel needs a server, and every 15 PCs share one.
    if (techId === 'personalComputer') {
      draft.grace ??= {};
      draft.grace.servers = draft.day + GRACE.days;
      addMessage(draft, 'warning', serversWarning(draft.grace.servers));
    }
  });
}

/** Opens a decade of the tree with research points, so its technologies can be researched early. */
export function openDecade(state: GameState, decade: number): ActionResult {
  return act(state, (draft) => {
    if (!isUnlocked(draft, 'research')) return fail(lockedReason('research'));
    const blocker = decadeBlocker(draft, decade);
    if (blocker) return fail(blocker === 'Not enough research points' ? `The ${decade}s need ${decadeCost(decade)} research points.` : `The ${decade}s: ${blocker.toLowerCase()}.`);
    draft.researchPoints -= decadeCost(decade);
    draft.decadeReached = decade;
    addMessage(draft, 'good', `We have opened up the ${decade}s. Their technologies can now be researched, even before their years.`, undefined, 'research', 'researcher', 'research');
  });
}
