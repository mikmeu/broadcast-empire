import { describe, expect, it } from 'vitest';
import { MAX_TODOS, TODO_LENGTH } from '../config/balance';
import { addTodo, clearDoneTodos, removeTodo, setTodoDone } from './actions';
import type { ActionResult } from './actions';
import { createInitialState } from './newGame';
import { SAVE_VERSION, fromSaveFile, toSaveFile } from './save';
import type { GameState } from './state';

function ok(result: ActionResult): GameState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

describe('the to-do list (#500)', () => {
  it('starts empty', () => {
    const s = createInitialState(1);
    expect(s.todos).toEqual([]);
    expect(s.nextTodoId).toBe(1);
  });

  it('adds a line, trimmed, with the day it was written', () => {
    const s = ok(addTodo(createInitialState(1), '  Hire a   cleaner  '));
    expect(s.todos).toEqual([{ id: 1, text: 'Hire a cleaner', done: false, day: s.day }]);
    expect(s.nextTodoId).toBe(2);
  });

  it('ticks a line off and on again, and deletes it', () => {
    let s = ok(addTodo(ok(addTodo(createInitialState(1), 'One')), 'Two'));
    s = ok(setTodoDone(s, 1, true));
    expect(s.todos.map((t) => t.done)).toEqual([true, false]);
    s = ok(setTodoDone(s, 1, false));
    expect(s.todos[0]!.done).toBe(false);
    s = ok(removeTodo(s, 1));
    expect(s.todos.map((t) => t.text)).toEqual(['Two']);
  });

  it('clears the ticked lines and keeps the others', () => {
    let s = ok(addTodo(ok(addTodo(ok(addTodo(createInitialState(1), 'A')), 'B')), 'C'));
    s = ok(setTodoDone(ok(setTodoDone(s, 1, true)), 3, true));
    expect(ok(clearDoneTodos(s)).todos.map((t) => t.text)).toEqual(['B']);
  });

  it('never reuses an id', () => {
    let s = ok(addTodo(createInitialState(1), 'A'));
    s = ok(removeTodo(s, 1));
    expect(ok(addTodo(s, 'B')).todos[0]!.id).toBe(2);
  });

  it('refuses an empty line, a long one and a line past the cap', () => {
    const s = createInitialState(1);
    expect(addTodo(s, '   ').ok).toBe(false);
    expect(addTodo(s, 'x'.repeat(TODO_LENGTH + 1)).ok).toBe(false);
    expect(addTodo(s, 'x'.repeat(TODO_LENGTH)).ok).toBe(true);
    let full = s;
    for (let i = 0; i < MAX_TODOS; i++) full = ok(addTodo(full, `Line ${i}`));
    expect(addTodo(full, 'One too many').ok).toBe(false);
  });

  it('refuses a line that is not there', () => {
    const s = createInitialState(1);
    expect(setTodoDone(s, 9, true).ok).toBe(false);
    expect(removeTodo(s, 9).ok).toBe(false);
  });

  it('touches nothing else in the game', () => {
    const s = createInitialState(1);
    const next = ok(addTodo(s, 'Look at the ratings'));
    expect({ ...next, todos: [], nextTodoId: 1 }).toEqual(s);
  });

  it('a save from version 92 loads with an empty list', () => {
    const old = JSON.parse(JSON.stringify(toSaveFile(createInitialState(1), 1))) as { version: number; state: Record<string, unknown> };
    delete old.state.todos;
    delete old.state.nextTodoId;
    old.version = 92;
    const { version, state } = fromSaveFile(old);
    expect(version).toBe(SAVE_VERSION);
    expect(state.todos).toEqual([]);
    expect(state.nextTodoId).toBe(1);
  });

  it('keeps the list in the save', () => {
    const s = ok(setTodoDone(ok(addTodo(ok(addTodo(createInitialState(1), 'A')), 'B')), 1, true));
    const back = fromSaveFile(JSON.parse(JSON.stringify(toSaveFile(s, 1)))).state;
    expect(back.todos).toEqual(s.todos);
    expect(back.nextTodoId).toBe(3);
  });
});
