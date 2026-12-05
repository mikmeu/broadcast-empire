// The Milestones window with its tabs, wide and at 375 px (#520).
// npm run screenshot -- scripts/shots/milestones.ts   (into dist/shots/, which git leaves out)

import type { Shot } from './shot';

const open: Shot['prepare'] = async (page, game) => {
  await game((be) => {
    be.game.getState().updateSettings({ theme: 'light' });
    be.game.getState().newGame({ playerName: 'Ada Lovelace', companyName: 'Lovelace Broadcasting', headquarters: 'capital' });
    be.game.getState().change((state) => ({
      ...state,
      guide: { ...state.guide, stage: 'off' },
      xp: 400,
      milestones: [{ id: 'onAir', day: 1 }, { id: 'firstMonth', day: 31 }],
    }));
  });
  await page.click('[data-guide="dock-milestones"]');
};

const shots: Shot[] = [
  { name: 'milestones-wide', file: 'dist/shots/milestones-1280.png', viewport: { width: 1280, height: 800 }, prepare: open },
  { name: 'milestones-narrow', file: 'dist/shots/milestones-375.png', viewport: { width: 375, height: 800 }, prepare: open },
];

export default shots;
