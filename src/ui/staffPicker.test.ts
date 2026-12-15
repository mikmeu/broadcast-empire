import { describe, expect, it } from 'vitest';
import { pickerList } from './staffPicker';

interface P {
  id: string;
  free: boolean;
  picked?: boolean;
}

const people: P[] = [
  { id: 'a', free: false },
  { id: 'b', free: true },
  { id: 'c', free: false, picked: true },
  { id: 'd', free: true },
];
const ids = (list: P[]) => list.map((p) => p.id);
const opts = (filter: 'free' | 'all') => ({ isFree: (p: P) => p.free, picked: (p: P) => !!p.picked, filter });

describe('the staff pickers (#737)', () => {
  it('puts free people first, each group in the order it came', () => {
    expect(ids(pickerList(people, opts('all')))).toEqual(['b', 'd', 'a', 'c']);
  });

  it('leaves out the full ones under Free', () => {
    expect(ids(pickerList(people.filter((p) => p.id !== 'c'), opts('free')))).toEqual(['b', 'd']);
  });

  it('keeps a full person who is picked, so they can be unpicked', () => {
    expect(ids(pickerList(people, opts('free')))).toEqual(['b', 'd', 'c']);
  });

  it('shows everyone under All', () => {
    expect(pickerList(people, opts('all'))).toHaveLength(4);
  });
});
