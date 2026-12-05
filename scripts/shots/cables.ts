// The cables (0.24.0, #516 and #548): the Cables window with a TV studio half connected, and the office with the cables shown, plugs and all.
// npm run screenshot -- scripts/shots/cables.ts
//
// A TV news studio with its control room and a master control room, all built and fitted out the way the game does it. The cameras and both mixers
// are drawn to master control, but the line to the antenna is not: its plug stays loose. Paused, with the Cables window open beside the office.

import type { InPage, Shot } from './shot';

async function scene(game: InPage): Promise<void> {
  await game(async (be) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const rooms = await load('/src/sim/rooms.ts');
    const office = await load('/src/sim/commands/office.ts');
    const fixtures = await load('/src/sim/fixtures.ts');
    const control = await load('/src/sim/control.ts');
    const must = (r: { ok: boolean; state: unknown; id?: string; error?: string }) => {
      if (!r.ok) throw new Error(r.error ?? 'refused');
      return { ...r, id: r.id ?? '' };
    };
    be.game.getState().updateSettings({ theme: 'light' });
    be.game.getState().newGame({ playerName: 'Ada Lovelace', companyName: 'Lovelace Broadcasting', headquarters: 'capital' });
    be.game.getState().change((state) => ({ ...state, guide: { ...state.guide, stage: 'off' } }));
    be.game.getState().change((state) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let s: any = { ...state, money: 5_000_000, floorsUnlocked: 2 };
      const plan = rooms.proposeRoom(s, 1, 'tvNewsStudio');
      const studio = must(office.buildRoom(s, { ...plan, type: 'tvNewsStudio' }));
      // A room that comes with all it needs refuses to be fitted out again.
      const fit = (state: unknown, id: string) => {
        const done = fixtures.addMissingEquipment(state, id);
        return done.ok ? done.state : state;
      };
      s = fit(studio.state, studio.id);
      for (const type of ['controlRoom', 'masterControl']) {
        const place = rooms.proposeRoom(s, 1, type) ?? rooms.proposeRoom(s, 2, type);
        if (!place) throw new Error(`no place for ${type}`);
        const built = must(office.buildRoom(s, { ...place, type }));
        s = fit(built.state, built.id);
      }
      // Everything is drawn but the line to the antenna.
      s.wires = control.cablePlan(s).needs.filter((n: { to: string }) => n.to !== 'antenna').map((n: { from: string; to: string }) => ({ from: n.from, to: n.to }));
      return s;
    });
    be.office.getState().setFloor(1);
  });
}

/** Where the three rooms show in the 3D view at first (at 1600×900): drag them to the middle, then zoom in round them. */
const ROOMS_AT = { x: 960, y: 250 };

/** The office with the Cables window folded to its bar, the rooms brought to the middle of the view and zoomed in on. */
const office: Shot['prepare'] = async (page, game) => {
  await scene(game);
  await page.locator('[data-guide="dock-cables"]').click();
  await page.getByRole('button', { name: /minimi[sz]e|fold/i }).first().click();
  const canvas = page.locator('.office3d canvas').first();
  await canvas.waitFor();
  await page.mouse.move(ROOMS_AT.x, ROOMS_AT.y);
  await page.mouse.down();
  await page.mouse.move(800, 480, { steps: 12 });
  await page.mouse.up();
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(60);
  }
};

const shots: Shot[] = [
  { name: 'cables', file: 'website/media/cables.png', viewport: { width: 1600, height: 900 }, settle: 5000, prepare: office },
  // To look at, not to keep: the drawing board beside the office, and a narrow screen.
  {
    name: 'cables-board',
    file: 'dist/shots/cables-board.png',
    viewport: { width: 1600, height: 900 },
    settle: 5000,
    prepare: async (page, game) => {
      await scene(game);
      await page.locator('[data-guide="dock-cables"]').click();
    },
  },
  { name: 'cables-narrow', file: 'dist/shots/cables-narrow.png', viewport: { width: 390, height: 800 }, settle: 5000, prepare: office },
];

export default shots;
