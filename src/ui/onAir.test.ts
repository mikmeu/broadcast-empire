import { beforeEach, describe, expect, it } from 'vitest';
import { shownContentTab, useOnAir } from './onAir';
import { useShowForm } from './showFormView';

describe('which channel is open in On air (#733)', () => {
  beforeEach(() => useOnAir.setState({ section: 'channels', channelId: null, openChannelId: null, channelTab: 'settings' }));

  it('opens a channel on a tab and makes the schedule follow it', () => {
    useOnAir.getState().open('c2', 'licences');
    expect(useOnAir.getState()).toMatchObject({ section: 'channels', openChannelId: 'c2', channelId: 'c2', channelTab: 'licences' });
  });

  it('opens on Settings unless a tab is named', () => {
    useOnAir.getState().open('c1');
    expect(useOnAir.getState().channelTab).toBe('settings');
  });

  it('keeps the open channel while the schedule shows, and pressing Channels leads back to the list', () => {
    useOnAir.getState().open('c1');
    useOnAir.getState().show('schedule', 'c1');
    expect(useOnAir.getState().openChannelId).toBe('c1');
    useOnAir.getState().show('channels');
    expect(useOnAir.getState().openChannelId).toBeNull();
  });

  it('opens on the Staffing and Ratings tabs (#734)', () => {
    useOnAir.getState().open('c1', 'ratings');
    expect(useOnAir.getState().channelTab).toBe('ratings');
    useOnAir.getState().open('c1', 'staffing');
    expect(useOnAir.getState().channelTab).toBe('staffing');
  });

  it('goes back to the list from a channel’s page', () => {
    useOnAir.getState().open('c1');
    useOnAir.getState().closeChannel();
    expect(useOnAir.getState().openChannelId).toBeNull();
  });

  it('opens the Content page on Series, and on Library while content is locked (#753)', () => {
    expect(useOnAir.getState().contentTab).toBe('series');
    expect(shownContentTab('series', true)).toBe('series');
    expect(shownContentTab('market', true)).toBe('market');
    expect(shownContentTab('series', false)).toBe('library');
  });

  it('opens the schedule of a channel and asks for the form of its show (#736)', () => {
    const asked = useShowForm.getState().asked;
    useOnAir.getState().edit('c2', 's1');
    expect(useOnAir.getState()).toMatchObject({ section: 'schedule', channelId: 'c2' });
    expect(useShowForm.getState().request).toEqual({ showId: 's1', channelId: 'c2' });
    expect(useShowForm.getState().asked).toBe(asked + 1);
  });
});
