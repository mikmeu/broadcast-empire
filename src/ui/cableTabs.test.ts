import { describe, expect, it } from 'vitest';
import { sensibleBot } from '../sim/bots';
import { cableChain, cableDebt, withEveryCable } from '../sim/control';
import { createInitialState } from '../sim/newGame';
import type { Furniture, GameState, RentedRoom } from '../sim/state';
import type { FurnitureType, RoomType } from '../config/office';
import { cableTabs } from './cableTabs';

let n = 0;
const item = (type: FurnitureType): Furniture => ({ id: `t${++n}`, type, x: 0, y: 0, turn: 0, tier: 1, condition: 100, boughtOn: 0 });
const room = (id: string, type: RoomType, x: number, y: number, kit: FurnitureType[]): RentedRoom => ({ roomId: id, name: id, type, floor: 1, x, y, w: 3, h: 3, door: { x, z: y }, furniture: kit.map(item), cleanliness: 100, issue: null });
const game = (rooms: RentedRoom[], extra: Partial<GameState> = {}): GameState => ({ ...structuredClone(createInitialState(1)), rooms, ...extra });
const onAir = () => true;
const mcr = () => room('mcr', 'masterControl', 8, 0, ['mcrDesk', 'monitorWall']);
const news = () => room('tv', 'tvNewsStudio', 0, 0, ['camera', 'camera', 'studioLights', 'studioLights', 'newsDesk']);
const control = () => room('ctl', 'controlRoom', 3, 0, ['controlDesk', 'audioMixer']);
const tabsOf = (s: GameState) => cableTabs(cableChain(s, onAir), cableDebt(s).short, (id) => id);

describe('the tabs of the Cables window (#630)', () => {
  it('every line lands in exactly one tab', () => {
    const weather = room('w', 'weatherStudio', 0, 3, ['greenScreen', 'weatherDesk', 'camera', 'studioLights']);
    const radio = room('r', 'radioStudio', 0, 9, ['mixingDesk', 'onAirLight']);
    const s = game([news(), control(), mcr(), weather, radio]);
    const keys = tabsOf(s).flatMap((g) => g.tabs.flatMap((t) => t.links.map((l) => `${l.from}>${l.to}`)));
    const all = cableChain(s, onAir).links.map((l) => `${l.from}>${l.to}`);
    expect([...keys].sort()).toEqual([...all].sort());
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('the counts add up to the cables to draw', () => {
    const rooms = () => [news(), control(), mcr(), room('r', 'radioStudio', 0, 9, ['mixingDesk', 'onAirLight'])];
    for (const s of [game(rooms()), withEveryCable(game(rooms())), game(rooms().slice(0, 2))]) {
      const groups = tabsOf(s);
      expect(groups.reduce((sum, g) => sum + g.count, 0)).toBe(cableDebt(s).count);
      for (const g of groups) expect(g.count).toBe(g.tabs.reduce((sum, t) => sum + t.count, 0));
    }
  });

  it('the cameras a studio is short of count in its own tab; the mixers in MCR; the antenna in Distribution', () => {
    const groups = tabsOf(game([news(), control(), mcr()]));
    expect(groups.map((g) => g.id)).toEqual(['studios', 'mcr', 'distribution']);
    expect(groups[0]!.tabs.map((t) => [t.id, t.count])).toEqual([['tv', 2]]);
    expect(groups[1]!.count).toBe(2);
    expect(groups[2]!.count).toBe(1);
  });

  it('a radio studio with its own desk has no tab of its own; one that borrows a mixer does', () => {
    const own = tabsOf(game([room('r', 'radioStudio', 0, 0, ['mixingDesk', 'onAirLight']), mcr()]));
    expect(own.map((g) => g.id)).toEqual(['mcr', 'distribution']);
    const lent = tabsOf(game([room('r', 'radioStudio', 0, 0, ['onAirLight']), room('ctl', 'controlRoom', 3, 0, ['audioMixer']), mcr()]));
    expect(lent[0]!.tabs.map((t) => t.id)).toEqual(['r']);
  });

  it('the weather studio’s camera shows in the tab of the news studio', () => {
    const weather = room('w', 'weatherStudio', 0, 3, ['greenScreen', 'weatherDesk', 'camera', 'studioLights']);
    const camera = weather.furniture.find((f) => f.type === 'camera')!.id;
    const tab = tabsOf(game([news(), control(), mcr(), weather]))[0]!.tabs.find((t) => t.id === 'tv')!;
    expect(tab.links.some((l) => l.from === `camera:${camera}`)).toBe(true);
    expect(tab.points.some((p) => p.id === `camera:${camera}`)).toBe(true);
  });

  describe('switch boards (#631)', () => {
    const board = (): RentedRoom => ({ ...room('sw', 'switchRoom', 36, 0, ['switchBoard']), w: 1, h: 2 });
    const radio = () => room('r', 'radioStudio', 40, 0, ['mixingDesk', 'onAirLight']);

    it('the line of a studio to its board is in the tab of the studio, and the line of the board on is in MCR only', () => {
      const s = game([radio(), mcr(), board()], { wires: [{ from: 'studio:r', to: 'board:sw' }] });
      const groups = tabsOf(s);
      expect(groups.map((g) => g.id)).toEqual(['studios', 'mcr', 'distribution']);
      expect(groups[0]!.tabs.map((t) => [t.id, t.links.map((l) => `${l.from}>${l.to}`)])).toEqual([['r', ['studio:r>board:sw']]]);
      expect(groups[1]!.tabs[0]!.links.map((l) => `${l.from}>${l.to}`)).toEqual(['board:sw>mcr:mcr']);
      expect(groups[1]!.tabs[0]!.points.map((p) => p.kind).sort()).toEqual(['board', 'mcr']);
      expect(groups[2]!.tabs[0]!.links.map((l) => `${l.from}>${l.to}`)).toEqual(['mcr:mcr>antenna']);
      expect(groups.reduce((sum, g) => sum + g.count, 0)).toBe(cableDebt(s).count);
    });

    it('a studio with no board in reach counts the cable it is short of in its own tab', () => {
      const s = game([radio(), mcr()]);
      const groups = tabsOf(s);
      expect(groups[0]!.tabs.map((t) => [t.id, t.count])).toEqual([['r', 1]]);
      expect(groups.reduce((sum, g) => sum + g.count, 0)).toBe(cableDebt(s).count);
      expect(cableDebt(s).count).toBe(2);
    });
  });

  describe('security cameras (#633)', () => {
    const security = () => room('sec', 'securityRoom', 0, 12, ['securityDesk', 'securityMonitors']);
    const hall = (x: number) => room('hall', 'office', x, 20, ['securityCamera']);
    const board = (x: number): RentedRoom => ({ ...room('sw', 'switchRoom', x, 12, ['switchBoard']), w: 1, h: 2 });

    it('the lines of the cameras and the boards to the security room are in a Security tab, and the counts add up', () => {
      const s = game([mcr(), security(), hall(40), board(36)]);
      for (const wired of [s, withEveryCable(s)]) {
        const groups = tabsOf(wired);
        const tab = groups.find((g) => g.id === 'security')!.tabs[0]!;
        expect(tab.links.map((l) => l.to).sort()).toEqual(['board:sw', 'security:sec']);
        expect(groups.some((g) => g.id === 'studios')).toBe(false);
        expect(groups.reduce((sum, g) => sum + g.count, 0)).toBe(cableDebt(wired).count);
      }
      expect(tabsOf(s).find((g) => g.id === 'security')!.count).toBe(1);
    });

    it('a camera with no board in reach counts the cable it is short of in the Security tab', () => {
      const s = game([mcr(), security(), hall(40)]);
      const tab = tabsOf(s).find((g) => g.id === 'security')!;
      expect(tab.count).toBe(1);
      expect(tabsOf(s).reduce((sum, g) => sum + g.count, 0)).toBe(cableDebt(s).count);
    });
  });

  describe('servers (#634)', () => {
    const office = () => ({ ...room('off', 'office', 0, 20, ['workstation', 'workstation']), furniture: [0, 1].map(() => ({ ...item('workstation'), tier: 3 })) });
    const library = () => room('lib', 'library', 12, 20, ['serverRack']);
    const withPc = (s: GameState): GameState => ({ ...s, techs: [...s.techs, 'personalComputer'] });

    it('the PCs and racks are in a Servers tab for their floor, the feed to master control in MCR, and the counts add up', () => {
      const s = withPc(game([mcr(), office(), library()]));
      for (const wired of [s, withEveryCable(s)]) {
        const groups = tabsOf(wired);
        const servers = groups.find((g) => g.id === 'servers')!;
        expect(servers.tabs.map((t) => t.id)).toEqual(['servers:1']);
        expect(servers.tabs[0]!.links.every((l) => !l.to.startsWith('mcr:'))).toBe(true);
        expect(groups.find((g) => g.id === 'mcr')!.tabs[0]!.links.some((l) => l.from.startsWith('server:'))).toBe(true);
        expect(groups.reduce((sum, g) => sum + g.count, 0)).toBe(cableDebt(wired).count);
      }
      expect(tabsOf(withEveryCable(s)).reduce((sum, g) => sum + g.count, 0)).toBe(0);
    });

    it('a channel with no line from a rack to master control counts in the MCR tab, whichever rack', () => {
      // The company of the test player has a channel on a license.
      const s = withPc({ ...sensibleBot(createInitialState(1)), rooms: [mcr(), library(), { ...library(), roomId: 'lib2', name: 'lib2', x: 24 }] });
      const debt = cableDebt(s);
      expect(debt.short.get('mcr') ?? 0).toBeGreaterThan(0);
      expect(tabsOf(s).find((g) => g.id === 'mcr')!.count).toBe(debt.short.get('mcr'));
      expect(tabsOf(s).reduce((sum, g) => sum + g.count, 0)).toBe(debt.count);
    });
  });

  it('before a master control room only the antenna shows', () => {
    expect(tabsOf(game([room('r', 'radioStudio', 0, 0, ['mixingDesk', 'onAirLight'])])).map((g) => g.id)).toEqual(['distribution']);
  });
});
