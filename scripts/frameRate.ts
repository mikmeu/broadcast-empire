// Measures the frame rate of the town in a real browser, with the traffic moving: frame time, draw calls and triangles per frame.
// Usage: npx tsx scripts/frameRate.ts [seconds]          the town (60 s)
//        npx tsx scripts/frameRate.ts hall [seconds]     a full event hall (20 s a scene)
//
// The town: a new company in Coaxia with all floors open, drawn with motion on, from the first morning on.
//
// The hall (#541): an event hall of 4 and of 8 blocks of seating on floor 1, with a host and a technician, in March 1995, paused. The office day is the month,
// so the day of the month sets the clock: the 16th is about 2:45 pm (seated, in the second act), the 13th about 1:15 pm (in a break) and the 29th about 8:30 pm
// (leaving). Each scene is measured twice, with a planned event in the hall that month and without one, and the table gives the difference. A row more than
// 10% over the same hall without an event is marked. The 8-block hall is widened to 24×12, as in scripts/eventHallCost.ts: only the crowd is measured.
// The camera stays as the player first sees the floor.
//
// The browser draws without a graphics card (SwiftShader), so the numbers compare one build with another on the same machine; they do not predict a laptop.
// Run it before and after a change to the drawing, and compare. A few % is chance: if two runs disagree, run it again with more seconds.

import { existsSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { createServer } from 'vite';

const hallView = process.argv[2] === 'hall';
const seconds = Number(process.argv[hallView ? 3 : 2] ?? (hallView ? 20 : 60));
const EDGE = '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const executablePath = process.env.SCREENSHOT_BROWSER || (process.platform === 'darwin' && existsSync(EDGE) ? EDGE : undefined);

type Result = { frames: number; mean: number; worst: number; calls: number; triangles: number };

/** Frame time, draw calls and triangles per frame over `ms` milliseconds of the page as it is. */
function measure(page: Page, ms: number): Promise<Result> {
  return page.evaluate(
    (ms) =>
      new Promise<Result>((done) => {
        const w = window as unknown as { __draw: { calls: number; triangles: number } };
        w.__draw.calls = 0;
        w.__draw.triangles = 0;
        const times: number[] = [];
        let last = performance.now();
        const start = last;
        const tick = (now: number) => {
          times.push(now - last);
          last = now;
          if (now - start < ms) requestAnimationFrame(tick);
          else {
            const frames = times.length;
            done({ frames, mean: times.reduce((a, b) => a + b, 0) / frames, worst: Math.max(...times), calls: w.__draw.calls / frames, triangles: w.__draw.triangles / frames });
          }
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

const server = await createServer({ logLevel: 'warn', server: { port: 5191, open: false } });
await server.listen();
const url = server.resolvedUrls?.local[0] ?? 'http://localhost:5191/';
const browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript('globalThis.__name = (fn) => fn');
  // Count what is drawn: every draw call of both kinds of WebGL context, and the triangles in them.
  await context.addInitScript(`
    window.__draw = { calls: 0, triangles: 0 };
    for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      const wrap = (name, triangles) => {
        const original = proto[name];
        if (!original) return;
        proto[name] = function (...args) { window.__draw.calls++; window.__draw.triangles += triangles(args); return original.apply(this, args); };
      };
      wrap('drawElements', (a) => a[1] / 3);
      wrap('drawArrays', (a) => a[2] / 3);
      wrap('drawElementsInstanced', (a) => (a[1] / 3) * a[4]);
      wrap('drawArraysInstanced', (a) => (a[2] / 3) * a[3]);
    }
  `);
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => (window as unknown as { broadcastEmpire?: { game: { getState(): { ready: boolean } } } }).broadcastEmpire?.game.getState().ready, null, { timeout: 60_000 });

  if (!hallView) {
    await page.evaluate(
      `((be) => {
        be.game.getState().newGame({ playerName: 'Ada Lovelace', companyName: 'Lovelace Broadcasting', headquarters: 'capital' });
        be.game.getState().change((s) => ({ ...s, floorsUnlocked: 6, guide: { ...s.guide, stage: 'off' } }));
      })(window.broadcastEmpire)`,
    );
    await page.waitForTimeout(8000);
    const result = await measure(page, seconds * 1000);
    console.log(`${seconds} s in Coaxia: ${result.frames} frames, ${result.mean.toFixed(1)} ms a frame (worst ${result.worst.toFixed(0)}), ${result.calls.toFixed(0)} draw calls and ${Math.round(result.triangles)} triangles a frame`);
  } else {
    // Builds the hall in the page, as scripts/shots/event-hall.ts does, and says what the scene shows.
    const scene = (blocks: number, dayOfMonth: number, withEvent: boolean) =>
      page.evaluate(
        async ([blocks, dayOfMonth, withEvent]) => {
          const be = (window as unknown as { broadcastEmpire: { game: { getState(): any }; office: { getState(): any } } }).broadcastEmpire;
          const load = (path: string) => import(/* @vite-ignore */ path);
          const rooms = await load('/src/sim/rooms.ts');
          const office = await load('/src/sim/commands/office.ts');
          const fixtures = await load('/src/sim/fixtures.ts');
          const calendar = await load('/src/sim/calendar.ts');
          const unlocks = await load('/src/sim/unlocks.ts');
          const layout = await load('/src/office/layout.ts');
          const must = (r: { ok: boolean; state: unknown; id?: string; error?: string }) => {
            if (!r.ok) throw new Error(r.error ?? 'refused');
            return r;
          };
          be.game.getState().newGame({ playerName: 'Ada Lovelace', companyName: 'Lovelace Broadcasting', headquarters: 'capital' });
          be.game.getState().change((state: any) => ({ ...state, guide: { ...state.guide, stage: 'off' } }));
          be.game.getState().change((state: any) => {
            let s: any = unlocks.unlockAll({ ...state, day: calendar.toDay(1995, 3, dayOfMonth), money: 50_000_000, floorsUnlocked: 2 });
            const built = must(office.buildRoom(s, { ...rooms.proposeRoom(s, 1, 'eventHall'), type: 'eventHall' }));
            s = must(fixtures.addMissingEquipment(built.state, built.id)).state;
            // A bigger hall than the building would let you rent, so that eight blocks fit.
            if (blocks > 4) s = { ...s, rooms: s.rooms.map((r: any) => (r.roomId === built.id ? { ...r, w: 24, h: 12 } : r)) };
            for (let n = 2; n < blocks; n++) s = must(fixtures.autoPlaceFurniture(s, built.id, 'audienceSeating')).state;
            s = fixtures.stockHall(s, built.id, { bars: Math.ceil(blocks / 2), stalls: Math.ceil(blocks / 3), toilets: blocks > 4 ? 0 : blocks });
            const technician = { ...structuredClone(s.employees[0]), id: 'tech-1', name: 'Tess Nician', role: 'technician', location: null };
            const host = { ...structuredClone(s.employees[0]), id: 'host-1', name: 'Hugo Hostmann', role: 'host', fame: 40 };
            s.employees = [...s.employees, technician, host];
            s.channels = [{ id: 'tv1', name: 'Lovelace TV', logo: { shape: 'circle', color: '#000', initials: 'LT' }, medium: 'tv', managerId: null, schedule: [], reputation: {}, social: null, adMinutes: 5 }];
            s.ownEvents = withEvent
              ? [fixtures.ownEventFixture({ id: 'ev1', name: 'Spring Concert', channelId: 'tv1', channelName: 'Lovelace TV', venue: built.id, venueName: 'the event hall', hostId: host.id, day: s.day, status: 'planned' })]
              : [];
            return s;
          });
          be.office.getState().setFloor(1);
          const state = be.game.getState().game;
          return { clock: calendar.formatHour(calendar.hourAt(state.day)), people: layout.peopleOnFloor(state, 1, layout.beatAt(state.day)).length };
        },
        [blocks, dayOfMonth, withEvent] as const,
      );

    const moments: [string, number][] = [['seated', 16], ['in a break', 13], ['leaving', 29]];
    const pct = (a: number, b: number) => ((b - a) / a) * 100;
    console.log(`${seconds} s a scene, March 1995, floor 1, paused (ms a frame; draw calls and triangles a frame)`);
    console.log('blocks  moment      clock     people  without  with    diff     worst (w/o, with)  calls (w/o, with)  triangles (w/o, with)');
    const over: string[] = [];
    for (const blocks of [4, 8]) {
      for (const [name, dayOfMonth] of moments) {
        const plain = await scene(blocks, dayOfMonth, false);
        await page.waitForTimeout(3000);
        const without = await measure(page, seconds * 1000);
        const played = await scene(blocks, dayOfMonth, true);
        await page.waitForTimeout(3000);
        const withEvent = await measure(page, seconds * 1000);
        const diff = pct(without.mean, withEvent.mean);
        const flag = diff > 10 ? '  costs more than 10%' : '';
        if (diff > 10) over.push(`${blocks} blocks, ${name}`);
        console.log(
          `${String(blocks).padEnd(7)} ${name.padEnd(11)} ${played.clock.padEnd(9)} ${`${plain.people}/${played.people}`.padEnd(7)} ${without.mean.toFixed(1).padStart(7)} ${withEvent.mean.toFixed(1).padStart(5)} ${`${diff >= 0 ? '+' : ''}${diff.toFixed(1)}%`.padStart(8)}` +
            `   ${without.worst.toFixed(0)}, ${withEvent.worst.toFixed(0)}`.padEnd(20) +
            `${without.calls.toFixed(0)}, ${withEvent.calls.toFixed(0)}`.padEnd(19) +
            `${Math.round(without.triangles)}, ${Math.round(withEvent.triangles)}${flag}`,
        );
      }
    }
    console.log(over.length ? `An event costs more than 10% in: ${over.join('; ')}.` : 'No event costs more than 10% over the same hall without one.');
  }
} finally {
  await browser.close();
  await server.close();
}
