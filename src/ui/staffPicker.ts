// The lists of people the show form, the segment rows and the breaking-news strip pick from (0.25.0, #737): who is shown, and in what order.
// Like segmentRows.ts it holds no React, so it can be tested.

export type PickerFilter = 'free' | 'all';

/**
 * The people to show, free ones first, each group in the order the list already has. Under Free the full ones are left out, unless they are picked:
 * someone you picked never vanishes, so you can always unpick them. Under All everyone shows.
 */
export function pickerList<T>(people: readonly T[], { isFree, picked, filter }: { isFree: (p: T) => boolean; picked: (p: T) => boolean; filter: PickerFilter }): T[] {
  const free = people.filter(isFree);
  const full = people.filter((p) => !isFree(p));
  return [...free, ...(filter === 'all' ? full : full.filter(picked))];
}
