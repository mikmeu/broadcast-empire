import { beforeEach, describe, expect, it } from 'vitest';
import { useShowForm } from './showFormView';

describe('the Show window’s request (#736)', () => {
  beforeEach(() => useShowForm.setState({ request: null, created: null, asked: 0 }));

  it('asks for a new show of a sort, and raises asked', () => {
    useShowForm.getState().newShow('radio', 'c1');
    expect(useShowForm.getState()).toMatchObject({ request: { sort: 'radio', channelId: 'c1' }, asked: 1 });
  });

  it('asks for a show that is there, and raises asked again for a second request', () => {
    useShowForm.getState().edit('s1', 'c1');
    useShowForm.getState().edit('s2', 'c1');
    expect(useShowForm.getState()).toMatchObject({ request: { showId: 's2', channelId: 'c1' }, asked: 2 });
  });

  it('keeps where a request came from, so a form from Staffing leaves On air alone (#788)', () => {
    useShowForm.getState().edit('s1', 'c1', 'staffing');
    expect(useShowForm.getState().request).toEqual({ showId: 's1', channelId: 'c1', from: 'staffing' });
    useShowForm.getState().edit('s1', 'c1');
    expect(useShowForm.getState().request).toEqual({ showId: 's1', channelId: 'c1' });
  });

  it('keeps the show that was made, and hands it over once', () => {
    useShowForm.getState().newShow('radio', 'c1');
    useShowForm.getState().done('s9');
    expect(useShowForm.getState().request).toBeNull();
    expect(useShowForm.getState().take()).toBe('s9');
    expect(useShowForm.getState().take()).toBeNull();
  });

  it('keeps nothing when it is done without a show', () => {
    useShowForm.getState().edit('s1', 'c1');
    useShowForm.getState().done();
    expect(useShowForm.getState()).toMatchObject({ request: null, created: null });
  });
});
