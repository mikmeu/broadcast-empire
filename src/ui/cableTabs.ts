import type { ChainLink, ChainPoint } from '../sim/control';

/** One tab of the Cables window (0.25.0, #630): the points and lines drawn in it, and how many cables are left to draw there. */
export interface CableTab {
  id: string;
  label: string;
  count: number;
  points: ChainPoint[];
  links: ChainLink[];
}

/** A group of tabs: Studios (one tab per studio), MCR and Distribution. */
export interface CableTabGroup {
  id: 'studios' | 'mcr' | 'security' | 'servers' | 'distribution';
  label: string;
  count: number;
  tabs: CableTab[];
}

const toMcr = (l: ChainLink) => l.to.startsWith('mcr:');
/** The lines of the security cameras (0.25.0, #633): a camera to the security room or a board, and a board to the security room. */
const SECURITY = 'security';
const isSecurity = (l: ChainLink) => l.owner === SECURITY;
/** The lines of the servers (0.25.0, #634): the owner is `servers:` and the floor. */
const SERVERS = 'servers:';
const isServers = (owner: string | null) => owner?.startsWith(SERVERS) ?? false;
/** A camera, microphone or rack-to-master-control line: its debt is counted from what is short, not line by line. */
const isSource = (l: ChainLink) => l.from.startsWith('camera:') || l.from.startsWith('mic:') || l.from.startsWith('server:');

function tabOf(id: string, label: string, links: ChainLink[], points: ChainPoint[], short = 0): CableTab {
  const ids = new Set(links.flatMap((l) => [l.from, l.to]));
  const count = links.filter((l) => l.due && !isSource(l)).length + short;
  return { id, label, count, points: points.filter((p) => ids.has(p.id)), links };
}

/**
 * Sorts the lines of the cable drawing into tabs: the lines of a studio that do not end at master control go to its own
 * tab (so does the line of a mixer to a switch board, #631), every line into master control to MCR (a switch board's too), and master control to the antenna and the dish to Distribution. Empty tabs
 * are left out. The counts add up to `cableDebt().count`. `short` is what `cableDebt` says each studio is short of.
 */
export function cableTabs(chain: { points: ChainPoint[]; links: ChainLink[] }, short: ReadonlyMap<string, number>, nameOf: (roomId: string) => string): CableTabGroup[] {
  const { points, links } = chain;
  // A studio out of reach of master control and of every switch board has no line to show, only the cable it is short of.
  const owners = [...new Set([...links.filter((l) => l.owner && !toMcr(l) && !isSecurity(l) && !isServers(l.owner)).map((l) => l.owner!), ...[...short].filter(([owner, n]) => n > 0 && owner !== SECURITY && owner !== 'mcr' && !isServers(owner)).map(([owner]) => owner)])];
  // The servers (#634): one tab for each floor, for the PCs of the floor, the boards drawn from it and the racks they go to.
  const floors = [...new Set([...links.filter((l) => isServers(l.owner) && !toMcr(l)).map((l) => l.owner!), ...[...short].filter(([owner, n]) => n > 0 && isServers(owner)).map(([owner]) => owner)])].sort((a, b) => Number(a.slice(SERVERS.length)) - Number(b.slice(SERVERS.length)));
  const servers = floors.map((owner) => tabOf(owner, nameOf(owner), links.filter((l) => l.owner === owner && !toMcr(l)), points, short.get(owner) ?? 0));
  const studios = owners.map((owner) => tabOf(owner, nameOf(owner), links.filter((l) => l.owner === owner && !toMcr(l)), points, short.get(owner) ?? 0));
  const mcr = tabOf('mcr', 'MCR', links.filter(toMcr), points, short.get('mcr') ?? 0);
  const security = tabOf(SECURITY, 'Security', links.filter(isSecurity), points, short.get(SECURITY) ?? 0);
  const distribution = tabOf('distribution', 'Distribution', links.filter((l) => l.owner === null && !toMcr(l)), points);
  // The antenna is there before any master control room; it shows alone.
  distribution.points = points.filter((p) => p.kind === 'antenna' || p.kind === 'dish' || distribution.links.some((l) => l.from === p.id || l.to === p.id));
  const groups: CableTabGroup[] = [];
  if (studios.length > 0) groups.push({ id: 'studios', label: 'Studios', count: studios.reduce((n, t) => n + t.count, 0), tabs: studios });
  if (mcr.links.length > 0) groups.push({ id: 'mcr', label: 'MCR', count: mcr.count, tabs: [mcr] });
  if (security.links.length > 0 || security.count > 0) groups.push({ id: 'security', label: 'Security', count: security.count, tabs: [security] });
  if (servers.length > 0) groups.push({ id: 'servers', label: 'Servers', count: servers.reduce((n, t) => n + t.count, 0), tabs: servers });
  if (distribution.points.length > 0) groups.push({ id: 'distribution', label: 'Distribution', count: distribution.count, tabs: [distribution] });
  return groups;
}
