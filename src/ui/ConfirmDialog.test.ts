import { describe, expect, it, vi } from 'vitest';
import { confirmThen, useConfirm } from './ConfirmDialog';

describe('the confirm window (#785)', () => {
  it('runs the action only when the player says yes', async () => {
    const run = vi.fn();
    confirmThen({ title: 'Fire Sam?' }, run);
    expect(useConfirm.getState().asked?.title).toBe('Fire Sam?');
    useConfirm.getState().answer(false);
    await Promise.resolve();
    expect(run).not.toHaveBeenCalled();
    expect(useConfirm.getState().asked).toBeNull();

    confirmThen({ title: 'Fire Sam?' }, run);
    useConfirm.getState().answer(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('says no to a question that is replaced by another', async () => {
    const first = useConfirm.getState().ask({ title: 'One?' });
    const second = useConfirm.getState().ask({ title: 'Two?' });
    expect(await first).toBe(false);
    useConfirm.getState().answer(true);
    expect(await second).toBe(true);
  });
});
