// The flex workers' controls in the Staff window (0.23.1, #499): "Stands in for", "Covers by themselves" and the quick link in the list of those away (the HR tab, 0.25.0, #604).
// npm run screenshot -- scripts/shots/flex-workers.ts

import type { Page } from 'playwright-core';
import type { InPage, Shot } from './shot';

async function scene(page: Page, game: InPage): Promise<void> {
  await game((be) => {
    be.game.getState().newGame({ playerName: 'Ada Lovelace', companyName: 'Lovelace Broadcasting', headquarters: 'capital' });
    be.game.getState().change((state) => ({ ...state, guide: { ...state.guide, stage: 'off' } }));
    be.game.getState().change((state) => {
      const s = structuredClone(state);
      const [a, b, c] = s.employees.filter((e) => e.role !== 'host');
      for (const e of [a, b, c]) if (e) e.away = { reason: 'sick', from: s.day, until: s.day + 6, temp: null };
      s.flexWorkers = [
        { id: 'flex-1', name: 'Flo Flex', salary: 2_500, hiredOn: s.day, focus: 'production' },
        { id: 'flex-2', name: 'Finn Flex', salary: 2_500, hiredOn: s.day },
      ];
      if (a) a.away!.temp = { name: 'Flo Flex', salary: 0, flexId: 'flex-1' };
      return s;
    });
  });
  await page.getByRole('button', { name: /^Staff/ }).first().click();
  await page.getByRole('tablist', { name: 'Staff window' }).getByText('HR', { exact: true }).click();
}

const shots: Shot[] = [
  { name: 'flex-workers', file: 'dist/shots/flex-workers.png', viewport: { width: 1280, height: 900 }, settle: 1500, prepare: scene },
  { name: 'flex-workers-narrow', file: 'dist/shots/flex-workers-narrow.png', viewport: { width: 390, height: 900 }, settle: 1500, prepare: scene },
];

export default shots;
