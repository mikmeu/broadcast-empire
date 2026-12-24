import { Fragment, useState } from 'react';
import { AUTOMATION, AWARDS, CALLS, EDITORS, HOST_CONTRACTS, JOURNALISTS, LEGAL, LIFE, MAX_SHOWS_PER_PERSON, MEETINGS, NEWS_VAN, PARTY, POACH, PSYCHOLOGY, RECRUITING, SCHEDULERS, SECURITY, SEVERANCE_MONTHS, STRIKES, TALENT, TRAINING, WEATHER, WORKSHOP, WRITERS } from '../../config/balance';
import { BEAT_NAMES, getGenre } from '../../config/genres';
import { callChannelMeeting, callMeeting, declinePoachOffer, declineRaise, endStrike, endTemp, grantRaise, fire, hire, renewContract, endContract, giveParkingBay, takeParkingBay, hireFlexWorker, hireTemp, coachHost, letFlexWorkerGo, matchPoachOffer, placeFlexWorker, poachHost, agreeRivalHost, promote, promoteGrade, sendOnTraining, sendToTalentProgramme, setBackupHost, setChannelMeetingMinutes, setFlexFocus, setMeetingMinutes, setMonthlyChannelMeeting, setMonthlyMeeting, setMeetingRoom, setChannelMeetingRoom, setAutomation, setClerkTask, setResearchTask, throwParty } from '../../sim/actions';
import { marketResearchBlocker } from '../../sim/marketResearch';
import { formatDate } from '../../sim/calendar';
import { breakFine, contractsToRenew, payForLength, showsLeft } from '../../sim/hostContracts';
import { ageOf, flexBlocker, freeFlexWorkers, retiresOn, tempPrice } from '../../sim/life';
import { isPoachableManager, poachCooldown, poachTargets } from '../../sim/poaching';
import { automationWaiting } from '../../sim/automation';
import { boredom, boreOutShare } from '../../sim/boredom';
import { demandsOf } from '../../sim/demands';
import { SENIORITY_NAMES, goingRate, nextSeniority, seniorityBlocker } from '../../sim/grades';
import { TASK_NAMES } from '../../sim/engineers';
import { investigationOf } from '../../sim/investigations';
import { segmentsLine, segmentsWorked } from '../segmentRows';
import { engineeredShows, hostSkill, scheduledChannels, showLoad } from '../../sim/broadcast';
import { sameSlot, standInFor } from '../../sim/backup';
import { SHIFT_NAMES, vanCrews } from '../../sim/newsVans';
import { studioServed } from '../../sim/weather';
import { noDesk } from '../../sim/staffing';
import { SUPPORT_ROLES, employeesWithDesk, needsDesk, ownDesk, roomName } from '../../sim/office';
import { channelMeetingBlocker, channelPlan, meetingBlocker, meetingRooms, meetingSeats, teamPlan, type MeetingPlan, strikeBonus, strikeDay, teamMorale } from '../../sim/morale';
import { TEAMS, TEAM_IDS, channelMembers, departmentMembers, isAway, isStriking, liftOf, notWorking, onStrike, teamMembers, teamOf } from '../../sim/teams';
import { moraleParts, sharedMorale, technicianTitle } from '../../sim/upkeep';
import { partyBlocker, partyLift, partyPlaces, partyRooms, planParty } from '../../sim/party';
import { TALLY_NAMES, describeMorale, thoughtContext, thoughtTally, thoughtsOf, type Thought, type ThoughtContext } from '../../sim/thoughts';
import { FURNITURE } from '../../config/office';
import { packingBlocker } from '../../sim/merchandise';
import { DEPARTMENT_NAMES, hasCourses, inHouseCourse, onAirtime, onDeals, onOrders, onTill, promotionBlocker, promotionDepartment, talentBlocker, talentCost, trainingBlocker, trainingCost, workshops, xpForNextLevel } from '../../sim/staff';
import { bayRent, salaryFor } from '../../sim/economy';
import { freeBays } from '../../sim/commands/staff';
import type { ClerkTask, Department, Employee, FlexFocus, FlexWorker, GameState, Id, Meeting, Person, RentedRoom, ResearchTask, Role, TeamId } from '../../sim/state';
import { Avatar } from '../Avatar';
import { Icon, type IconName } from '../Icon';
import { FEATURES } from '../../config/unlocks';
import { canHire, isUnlocked } from '../../sim/unlocks';
import { coachBlocker, hasVisited, isCoached, isUnsafe, visitsToday } from '../../sim/conduct';
import { Empty, KindTabs, LockNote, Meter, Panel, Tag } from '../components';
import { formatMoney, formatPercent } from '../format';
import { confirmThen } from '../ConfirmDialog';
import { CONTROLS_FROM, GROUPS, GROUP_SUBS, TEAMS_SUBS, TEAM_TABS, awayStaff, groupOf, hostsWithoutBackup, listStaff, needsAttention, openSub, openTop, sortsFor, topDots, useStaffList, visiblePoolGroups, visibleStaffGroups, type GroupId, type StaffSort, type StaffTop } from '../staffList';
import { useGame, useGameStore } from '../store';

/** The tasks of a post room clerk (0.25.0, #611), for the picker; '' is everything. */
const CLERK_TASKS: Record<'' | ClerkTask, string> = { '': 'Everything', letters: 'Letters', packages: 'Packages', driver: 'Drive the van' };
/** What the tag of a clerk at a sorting case says. */
const CLERK_TAGS: Record<'' | ClerkTask, string> = { '': 'Sorts the post and the goods', letters: 'Sorts the post', packages: 'Sorts the packages', driver: 'Drives the delivery van' };

const ROLE_NAMES: Record<Role, string> = {
  host: 'Hosts',
  production: 'Production',
  writer: 'Writers',
  editor: 'Video editors',
  engineer: 'Audio engineers',
  scheduler: 'Music schedulers',
  channelManager: 'Channel managers',
  manager: 'Department managers',
  sales: 'Sales',
  marketing: 'Marketing',
  researcher: 'R&D',
  cleaner: 'Cleaners',
  technician: 'Technicians',
  maintenance: 'Maintenance',
  cook: 'Cooks',
  clerk: 'Post room clerks',
  guard: 'Guards',
  talentManager: 'Talent managers',
  recruiter: 'Recruiters',
  lawyer: 'Lawyers',
  callAgent: 'Call agents',
  reporter: 'Reporters',
  journalist: 'Journalists',
  meteorologist: 'Meteorologists',
  psychologist: 'Psychologists',
};

/** A journalist's beat as the player reads it (0.25.0, #700). */

/** Technicians look after computers once the personal computer is researched. */
const roleName = (game: GameState, role: Role) => (role === 'technician' ? `${technicianTitle(game)}s` : ROLE_NAMES[role]);

const ROLE_HELP: Record<Role, string> = {
  host: 'Present shows. Skill counts in full in their best genres.',
  production: 'Make shows. Each genre needs a number of them.',
  writer: 'Write sitcoms, soaps and reality TV, which have no host, and make kids’ shows and radio drama better. Each needs a place in a writers’ room.',
  editor: 'Edit produced TV shows, two each, and make them better. Each needs an editing desk in an editing room.',
  engineer: 'Look after the sound of one radio station, which you choose in its channel screen: every produced show on it goes stale more slowly. Each needs an audio desk in an audio room.',
  scheduler: `Look after one radio station that specialises in music, so that its music shows are more appealing, up to ${Math.round(SCHEDULERS.bonus * 100)}% for the best. Each needs a scheduling desk in a music scheduling office.`,
  channelManager: 'Every channel needs one to broadcast.',
  manager: 'Boost the skill of up to 8 people in their department. With a skill above 50, the heads of Sales, Marketing and HR also take work off your hands, once their level is open.',
  sales: 'Bring in sponsor offers every Monday.',
  marketing: 'Each runs one campaign, one account or one event team at a time.',
  researcher: 'Earn research points every day for the tech tree.',
  cleaner: 'Clean the dirtiest room each day. Dirty rooms lower morale, output and show quality.',
  technician: 'Repair the most worn workstation or studio item each day, before it breaks.',
  maintenance: 'Fix the lighting and heating when they fail.',
  cook: 'Cook hot meals at a stove in the canteen, which lifts everyone’s morale. Each needs a stove of their own.',
  clerk: 'Sort the post in the post room. Letters lift everyone’s morale, and fan mail makes the hosts famous faster. With the time the letters leave over, they sort the gift shop’s goods and parcels. Each needs a sorting case.',
  guard: `Keep fans away from the famous hosts (fame ${SECURITY.minFame} or more), ${SECURITY.hostsEach} hosts each, the most famous first. A host nobody guards is on edge, and now and then a fan gets in. Each needs a security desk in a security room.`,
  talentManager: `Give courses in the workshop, for ${WORKSHOP.salaryMonths} month of salary instead of ${TRAINING.salaryMonths}, and as many at once as there are training seats. They run the talent programme for weak hosts too. Each needs a trainer’s desk in a workshop.`,
  recruiter: `Bring up to ${RECRUITING.extraEach} better candidates into the pool each month, for the jobs you have (${RECRUITING.max} count at most). They find someone in the place of a host who works out their notice. Each needs a workstation.`,
  lawyer: `Defend your shows when they are sued: each lawyer takes ${Math.round(LEGAL.lawyerCut * 100)} points off the chance of losing in court (${LEGAL.lawyers} count at most), and settling costs ${Math.round(LEGAL.settle.lawyer * 100)}% of the claim instead of ${Math.round(LEGAL.settle.alone * 100)}%. Each needs a workstation.`,
  callAgent: `Answer the phone: listeners phoning in to the radio talk shows (free, and the shows are better for it), then viewers paying to vote on game shows, talent shows and reality TV, then, with what is left, more orders for the gift shop. Each answers about ${CALLS.each} calls a day. Each needs a call desk in a call centre.`,
  reporter: `Crew a news van, one each, so that the news shows of its shift draw ${Math.round((NEWS_VAN.lift - 1) * 100)}% more. Each needs a workstation in an office, and a van to go out in.`,
  journalist: `Make the news, sports and talk shows, in the place of production staff: ${JOURNALISTS.showsEach.junior} shows each for a junior, ${JOURNALISTS.showsEach.medior} for a medior or senior. A junior works at ${Math.round(JOURNALISTS.fit.junior * 100)}% on every beat; a medior or senior in full on their own beat, and at ${Math.round(JOURNALISTS.fit.offBeat * 100)}% on another. A junior on a talk show makes a libel case more likely. A junior grows towards ${Math.round(JOURNALISTS.experience.juniorMax * 100)}% with their days on a beat, ${JOURNALISTS.experience.mentorFactor} times as fast with a medior or senior of the beat on the show.`,
  meteorologist: `Present the weather at a weather desk, one each, so that the news made in the TV news studio or radio talk studio next door draws ${Math.round((WEATHER.lift - 1) * 100)}% more, less for a weak or unhappy one. Sports and talk shows gain nothing. Each needs a weather desk in a weather studio.`,
  psychologist: `Look after the reality shows: with one at work, a reality show is sued for an injury ${Math.round(PSYCHOLOGY.injuryCut * 100)}% less often (the best one counts). Can coach a host who is unsafe to work with, for ${PSYCHOLOGY.coachDays} days, so that they can stay. When free, sees one bored person a day, who is ${Math.round(PSYCHOLOGY.visitRelief * 100)}% less bored for ${PSYCHOLOGY.visitDays} days. Each needs a room of their own, with a couch.`,
};

type TeamTab = (typeof TEAM_TABS)[number];

/**
 * The Staff window (0.18.0, #113; 0.25.0, #604): HR, a tab for each group of staff, and Teams. Each group has
 * the people employed and, to hire, its pool; the hosts also have the rival hosts, the market and the back-ups.
 * What needs a quick answer, strike warnings and offers from rivals, stays above them, on every tab.
 */
export function StaffScreen() {
  const game = useGame();
  const payroll = game.employees.reduce((sum, e) => sum + e.salary, 0) + game.flexWorkers.reduce((sum, f) => sum + f.salary, 0);
  const view = useStaffList();
  const dots = topDots(game);
  // A group with nobody working there and nothing to hire for has no tab yet.
  const groups = GROUPS.filter((g) => hasStaffOrPool(game, g.id));
  const tops: { id: StaffTop; label: string; dot: string }[] = [
    { id: 'hr', label: 'HR', dot: 'Someone is away and nobody stands in' },
    ...groups.map((g) => ({ id: g.id, label: g.label, dot: 'Someone here needs attention, or your recruiter has found someone' })),
    { id: 'teams', label: 'Teams', dot: 'A team is unhappy' },
  ];
  const picked = openTop(game, view.top);
  const top = tops.some((t) => t.id === picked) ? picked : tops[1]!.id;

  return (
    <Panel title="Your team" help="staff" actions={<span className="muted">Payroll {formatMoney(payroll)} / month</span>}>
      <Unrest game={game} onTeams={() => view.setTop('teams')} />
      <PoachOffers game={game} />
      <AwardRaises game={game} />
      <ContractsToRenew game={game} />
      <div className="segmented top-tabs" role="tablist" aria-label="Staff window">
        {tops.map((t) => (
          <button key={t.id} role="tab" data-guide={`staff-tab-${t.id}`} aria-selected={t.id === top} className={t.id === top ? 'active' : undefined} onClick={() => view.setTop(t.id)}>
            {t.label}
            {dots[t.id] && <span className="dot" role="img" aria-label={t.dot} />}
          </button>
        ))}
      </div>
      {top === 'hr' && <HrTab game={game} />}
      {top === 'teams' && <TeamsTab game={game} />}
      {groups.some((g) => g.id === top) && <GroupTab key={top} game={game} group={top as GroupId} />}
    </Panel>
  );
}

/** Whether a group has someone working in it, or a kind of staff the company can hire. */
const hasStaffOrPool = (game: GameState, group: GroupId) => visibleStaffGroups(game).some((g) => g.id === group) || visiblePoolGroups(game).some((g) => g.id === group);

/** One group of staff: its sub-tabs, and under them the people, the pool, or for hosts the rivals and the back-ups (#604). */
function GroupTab({ game, group }: { game: GameState; group: GroupId }) {
  const view = useStaffList();
  const sub = openSub(game, group, view.subs[group]);
  const subs = GROUP_SUBS[group];
  const found = (roles: Role[]) => game.candidates.some((c) => roles.includes(c.role) && c.foundFor);
  const roles = GROUPS.find((g) => g.id === group)!.roles;
  return (
    <>
      <div className="segmented sub-tabs" role="tablist" aria-label={`${GROUPS.find((g) => g.id === group)!.label}: section`}>
        {subs.map((s) => (
          <button key={s.id} role="tab" data-guide={`staff-sub-${group}-${s.id}`} aria-selected={s.id === sub} className={s.id === sub ? 'active' : undefined} onClick={() => view.setSub(group, s.id)}>
            {s.label}
            {(s.id === 'hiring' || s.id === 'market') && found(roles) && <span className="dot" role="img" aria-label="Your recruiter has found someone" />}
            {s.id === 'backups' && hostsWithoutBackup(game).length > 0 && <span className="dot" role="img" aria-label="Some hosts on the air have no back-up" />}
          </button>
        ))}
      </div>
      {sub === 'employed' && <StaffList game={game} group={group} />}
      {(sub === 'hiring' || sub === 'market') && <HiringPool game={game} group={group} />}
      {sub === 'rivals' && <RivalHosts game={game} />}
      {sub === 'backups' && <BackupMatrix game={game} />}
    </>
  );
}

/** The people you employ in a group; a row for the kinds of staff in a group that has several. */
function StaffList({ game, group }: { game: GameState; group: GroupId }) {
  const view = useStaffList();
  const context = thoughtContext(game);
  const allTabs = visibleStaffGroups(game).find((g) => g.id === group)?.tabs ?? [];
  const inTab = (tab: TeamTab) => game.employees.filter((e) => tab.roles.includes(e.role));
  if (allTabs.length === 0) return <Empty>Nobody works here yet. Hire from the {group === 'hosts' ? 'Host market' : 'Hiring'} tab.</Empty>;
  // Until the player picks a tab, the first one that has people in it is shown.
  const tab = allTabs.find((t) => t.id === view.tab) ?? allTabs.find((t) => inTab(t).length > 0) ?? allTabs[0]!;
  // The search, the sort and the toggles count only while they are on screen. A sort a tab does not offer leaves it in the order of hiring.
  const controls = game.employees.length > CONTROLS_FROM;
  const sortOf = (t: TeamTab) => (view.sort && sortsFor(t.roles).includes(view.sort) ? view.sort : null);
  const listed = (t: TeamTab) => (controls ? listStaff(game, inTab(t), { ...view, sort: sortOf(t) }) : inTab(t));
  const people = listed(tab);
  const filtering = controls && (view.query.trim() !== '' || view.attention || view.lowMorale || view.away);
  const elsewhere = filtering && people.length === 0 ? allTabs.filter((t) => t.id !== tab.id && listed(t).length > 0) : [];
  const attention = (t: TeamTab) => inTab(t).some((e) => needsAttention(game, e));
  const note = 'Someone here needs attention';
  const items = allTabs.map((t) => ({ id: t.id, label: t.label, count: listed(t).length, dot: attention(t) ? note : undefined }));

  return (
    <>
      {group === 'management' && (
        <p className="small">
          <strong>{game.playerName}</strong> <span className="muted">· CEO of {game.companyName}. That’s you.</span>
        </p>
      )}
      <KindTabs tabs={items} tab={tab.id} onTab={view.setTab} label="Kind of staff" guide="team" />
      {controls && <ListControls sorts={sortsFor(tab.roles)} sort={sortOf(tab)} />}
      {people.length === 0 ? (
        filtering && inTab(tab).length > 0 ? (
          <Empty>
            Nobody here matches.{' '}
            {elsewhere.length > 0 ? `${andList(elsewhere.map((t) => t.label))} ${elsewhere.length === 1 ? 'has' : 'have'} someone who does.` : 'Nobody on the other tabs does either.'}
          </Empty>
        ) : (
          <Empty>{tab.none}</Empty>
        )
      ) : (
        tab.roles.map((role) => {
          const inRole = people.filter((e) => e.role === role);
          return (
            inRole.length > 0 && (
              <div key={role} className="person-group">
                {tab.roles.length > 1 && <h3>{roleName(game, role)}</h3>}
                {inRole.map((e) => <EmployeeRow key={e.id} game={game} employee={e} context={context} />)}
              </div>
            )
          );
        })
      )}
    </>
  );
}

/** The flex workers (0.20.2, #265): on the payroll, and each stands in for someone who is away. */
function FlexWorkers({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const share = Math.round(TRAINING.standIn * 100);
  return (
    <div className="flex-workers">
      {game.flexWorkers.map((f) => {
        const covering = game.employees.find((e) => e.away?.temp?.flexId === f.id);
        return (
          <div key={f.id} className="flex-worker">
            <span>
              <strong>{f.name}</strong> <span className="muted">· flex worker · {formatMoney(f.salary)}/mo</span>
            </span>
            <Tag tone={covering ? 'warning' : 'good'}>{covering ? `Stands in for ${covering.name} until ${formatDate(covering.away!.until - 1)}` : 'Free'}</Tag>
            <FlexPlace game={game} flex={f} covering={covering} />
            <FlexFocusSelect flex={f} />
            <button title={`Let ${f.name} go. Severance is ${SEVERANCE_MONTHS} months of pay.${covering ? ` ${covering.name} has nobody then.` : ''}`} onClick={() => run((s) => letFlexWorkerGo(s, f.id))}>
              Let go
            </button>
          </div>
        );
      })}
      <button
        title={`A flex worker is on your payroll and stands in by themselves for anyone who is away, at ${share}% of their skill, so you need not hire a temp each time. Not for hosts. When nobody is away they cost the pay and do nothing.`}
        onClick={() => run((s) => hireFlexWorker(s))}
      >
        Take on a flex worker · {formatMoney(LIFE.flex.salary)}/mo
      </button>
    </div>
  );
}

/** Who a flex worker may be put on today: everyone away but the hosts (#499). */
const flexTargets = (game: GameState) => game.employees.filter((e) => flexBlocker(game, e) === null);

/** Picks whom a flex worker stands in for today (0.23.1, #499). When that person is back, the game places them again by itself. */
function FlexPlace({ game, flex, covering }: { game: GameState; flex: FlexWorker; covering: Employee | undefined }) {
  const run = useGameStore((s) => s.run);
  const targets = flexTargets(game).filter((e) => e.id !== covering?.id);
  return (
    <label className="backup-select">
      <span className="small">Stands in for</span>
      <select
        value=""
        disabled={targets.length === 0}
        title={targets.length === 0 ? 'Nobody else is away.' : 'Pick who they stand in for. Whoever they stood in for loses them, and an agency temp on the person you pick goes. When that person is back, the game places them again by itself.'}
        onChange={(e) => e.target.value && run((s) => placeFlexWorker(s, flex.id, e.target.value))}
      >
        <option value="">{covering ? `${covering.name} (now)` : 'Nobody (free)'}</option>
        {targets.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name} · {roleName(game, e.role).toLowerCase()}
            {e.away!.temp ? (e.away!.temp.flexId ? ` · flex: ${e.away!.temp.name}` : ' · agency temp') : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

const FOCUS_NAMES: Record<FlexFocus, string> = { channelManager: 'Channel managers only', production: 'Production only' };

/** Picks whom a flex worker stands in for by themselves from now on (0.23.1, #499). */
function FlexFocusSelect({ flex }: { flex: FlexWorker }) {
  const run = useGameStore((s) => s.run);
  return (
    <label className="backup-select">
      <span className="small">Covers by themselves</span>
      <select
        value={flex.focus ?? ''}
        title="Who they stand in for without you asking, now and in the future. Anyone but a host, or only channel managers, or only the production team. Where you put them yourself stays as it is."
        onChange={(e) => run((s) => setFlexFocus(s, flex.id, (e.target.value || null) as FlexFocus | null))}
      >
        <option value="">Anyone but a host</option>
        {(Object.keys(FOCUS_NAMES) as FlexFocus[]).map((k) => (
          <option key={k} value={k}>
            {FOCUS_NAMES[k]}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * The HR tab (0.25.0, #604): the head of HR's switches, the flex workers, and everyone who is ill or on leave today:
 * until when, who stands in for them, and a link to their row.
 */
function HrTab({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const view = useStaffList();
  const away = awayStaff(game);
  // A free flex worker who may be put on someone nobody covers (#499). One each, in the order of the list.
  const free = freeFlexWorkers(game);
  const placed = new Set<string>();
  const helper = (e: Employee) => {
    if (e.away!.temp || flexBlocker(game, e) !== null) return undefined;
    const flex = free.find((f) => !placed.has(f.id));
    if (flex) placed.add(flex.id);
    return flex;
  };
  const standIn = (e: Employee) => {
    const backup = standInFor(game, e);
    if (backup) return `${backup.name} (back-up) stands in`;
    const temp = e.away!.temp;
    return temp ? `${temp.name}${temp.flexId ? ' (flex worker)' : ' (agency temp)'} stands in` : 'nobody does their work';
  };
  return (
    <>
      <HrSwitch game={game} />
      <FlexWorkers game={game} />
      <h3>Away now ({away.length})</h3>
      {away.length === 0 ? (
        <Empty>Nobody is ill or on leave.</Empty>
      ) : (
        <div className="away-list">
          {away.map(({ employee, group, tab }) => {
            const { reason, until } = employee.away!;
            const flex = helper(employee);
            return (
              <div key={employee.id} className="away-row">
                <span>
                  <button
                    className="link"
                    title={`Go to ${employee.name}`}
                    onClick={() => {
                      view.setTab(tab);
                      view.setSub(group, 'employed');
                      view.setTop(group);
                    }}
                  >
                    {employee.name}
                  </button>{' '}
                  <span className="muted">· {roleName(game, employee.role).toLowerCase()} · </span>
                  {reason === 'leave' ? 'on leave' : 'ill'} until {formatDate(until - 1)} <Tag tone={employee.away!.temp || standInFor(game, employee) ? 'warning' : 'danger'}>{standIn(employee)}</Tag>
                </span>
                {flex && (
                  <button title={`${flex.name} is a free flex worker. Put them on ${employee.name}.`} onClick={() => run((s) => placeFlexWorker(s, flex.id, employee.id))}>
                    Put {flex.name} on it
                  </button>
                )}
                <TempButton game={game} employee={employee} />
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

/** Hires an agency temp for someone who is away, or sends the temp away. */
function TempButton({ game, employee }: { game: GameState; employee: Employee }) {
  const run = useGameStore((s) => s.run);
  if (!isAway(game, employee)) return null;
  return employee.away!.temp ? (
    <button title={`${employee.away!.temp.name} stands in until ${employee.name} is back. Send them away to stop paying the agency; nobody does the work then.`} onClick={() => run((s) => endTemp(s, employee.id))}>
      Send temp away
    </button>
  ) : (
    <button
      title={`An agency sends a temp for ${formatMoney(tempPrice(employee))} a month while ${employee.name} is away, until they are back. The temp does ${Math.round(TRAINING.standIn * 100)}% of their skill${employee.role === 'host' ? ', and brings no fame' : ''}.`}
      onClick={() => run((s) => hireTemp(s, employee.id))}
    >
      Hire a temp · {formatMoney(tempPrice(employee))}/mo
    </button>
  );
}

/**
 * The back-ups of the hosts as a grid (0.25.0, #604): a row for each host, a cell for each other host who could cover
 * for them, with that host's skill in the genre of the row's host. A click picks them; the picked one is marked.
 */
function BackupMatrix({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const hosts = game.employees.filter((e) => e.role === 'host');
  if (hosts.length < 2) return <Empty>Back-ups need two hosts at least.</Empty>;
  const without = new Set(hostsWithoutBackup(game).map((h) => h.id));
  return (
    <>
      <p className="muted small">
        Pick who presents a host’s shows too while they are ill, for up to {LIFE.backup.maxDays} days. Each cell is the back-up’s skill in the row host’s genre. ⚠ means they are on the air at the same time, so they cannot stand in. A temp you hire wins over a back-up.
      </p>
      <div className="table-scroll">
        <table className="data-table backup-grid">
          <thead>
            <tr>
              <th scope="col">Host</th>
              {hosts.map((o) => (
                <th key={o.id} scope="col">
                  {o.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hosts.map((host) => {
              const shows = game.shows.filter((s) => s.hostId === host.id);
              const genre = shows[0]?.genre ?? host.specialties[0]!;
              return (
                <tr key={host.id} className={without.has(host.id) ? 'no-backup' : undefined}>
                  <th scope="row" title={without.has(host.id) ? `${host.name} is on the air and has no back-up` : undefined}>
                    {host.name}
                    <span className="muted small"> · {shows.length > 0 ? shows.map((s) => s.name).join(', ') : 'no show'}</span>
                  </th>
                  {hosts.map((o) => {
                    if (o.id === host.id) return <td key={o.id} className="muted">–</td>;
                    const chosen = host.backupId === o.id;
                    const held = !!host.contract?.held;
                    const unavailable = isAway(game, o) || !!o.contract?.held;
                    const clash = sameSlot(game, host, o);
                    const skill = formatPercent(hostSkill(o, genre));
                    return (
                      <td key={o.id}>
                        <button
                          className={`grid-cell${chosen ? ' chosen' : ''}${unavailable ? ' unavailable' : ''}`}
                          aria-pressed={chosen}
                          disabled={held}
                          aria-label={`${o.name} as back-up for ${host.name}: ${skill} in ${getGenre(genre).name}`}
                          title={`${chosen ? `Stop ${o.name} being` : `Make ${o.name}`} the back-up of ${host.name}. ${skill} in ${getGenre(genre).name}.${clash ? ' On the air at the same time.' : ''}${isAway(game, o) ? ' Away today.' : ''}${o.contract?.held ? ' Held to their contract.' : ''}${held ? ` ${host.name} is held to their contract.` : ''}`}
                          onClick={() => run((s) => setBackupHost(s, host.id, chosen ? null : o.id))}
                        >
                          {skill}
                          {clash && ' ⚠'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

const SORT_LABELS: Record<StaffSort, string> = { name: 'Name', age: 'Age', skill: 'Skill', morale: 'Morale', shows: 'Shows', salary: 'Salary', hired: 'Hired', fame: 'Fame' };

/** Names in a sentence: “Hosts, Writers and Audio”. */
const andList = (names: string[]) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** The search, the sorts and the two toggles above the list of staff (0.17.0, #70). */
function ListControls({ sorts, sort }: { sorts: StaffSort[]; sort: StaffSort | null }) {
  const { query, dir, attention, lowMorale, away, setQuery, sortBy, toggleAttention, toggleLowMorale, toggleAway } = useStaffList();
  return (
    <div className="list-controls">
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find someone by name" aria-label="Find someone by name" />
      <div className="segmented" role="group" aria-label="Sort by">
        {sorts.map((s) => (
          <button key={s} className={s === sort ? 'active' : undefined} aria-pressed={s === sort} title={s === sort ? 'Click again to turn the order round' : undefined} onClick={() => sortBy(s)}>
            {SORT_LABELS[s]}
            {s === sort && (dir === 'up' ? ' ↑' : ' ↓')}
          </button>
        ))}
      </div>
      <div className="segmented" role="group" aria-label="Show only">
        <button className={attention ? 'active' : undefined} aria-pressed={attention} title="Only those without a desk, a show or a channel, or with an offer from a rival" onClick={toggleAttention}>
          Needs attention
        </button>
        <button className={lowMorale ? 'active' : undefined} aria-pressed={lowMorale} title={`Only those whose morale is under ${STRIKES.below}, where a team threatens to strike`} onClick={toggleLowMorale}>
          Low morale
        </button>
        <button className={away ? 'active' : undefined} aria-pressed={away} title="Only those who are ill or on leave" onClick={toggleAway}>
          Away
        </button>
      </div>
    </div>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Teams that threaten to strike or are on strike (0.15.0): a strike can be ended with a bonus. */
function Unrest({ game, onTeams }: { game: GameState; onTeams: () => void }) {
  const run = useGameStore((s) => s.run);
  return TEAM_IDS.map((team) => {
    const unrest = game.unrest[team];
    const who = capital(TEAMS[team].inText);
    if (isStriking(game, team)) {
      const bonus = strikeBonus(game, team);
      return (
        <div key={team} className="banner danger" role="alert">
          <span>
            <strong>{who} are on strike</strong> until {formatDate(unrest!.strikeUntil!)}: nothing they do gets done. A bonus of {Math.round(STRIKES.bonusMonths * 100)}% of a month’s salary each ends it today.
          </span>
          <button className="primary" disabled={game.money < bonus} onClick={() => run((s) => endStrike(s, team))}>Pay {formatMoney(bonus)}</button>
        </div>
      );
    }
    if (unrest?.warnedOn == null) return null;
    return (
      <div key={team} className="banner warning" role="alert">
        <span>
          <strong>{who} threaten to strike</strong> on {formatDate(strikeDay(unrest.warnedOn))} unless their morale is back at {STRIKES.below} or more: it is {Math.round(teamMorale(game, team) ?? 0)} now. A meeting, a cleaner or a cook may help; see{' '}
          <button className="link" onClick={onTeams}>Teams</button>.
        </span>
      </div>
    );
  });
}

/**
 * The teams of the company (0.15.0): how they feel, whether they are calm,
 * and their meetings in a meeting room. What lifts everyone's morale is
 * listed under them.
 */
function TeamsTab({ game }: { game: GameState }) {
  const view = useStaffList();
  const sub = view.teamsSub;
  return (
    <>
      <div className="segmented sub-tabs" role="tablist" aria-label="Teams: section">
        {TEAMS_SUBS.map((s) => (
          <button key={s.id} role="tab" data-guide={`staff-sub-teams-${s.id}`} aria-selected={s.id === sub} className={s.id === sub ? 'active' : undefined} onClick={() => view.setTeamsSub(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      {sub === 'teams' ? <Teams game={game} /> : <Morale game={game} />}
    </>
  );
}

/**
 * What lifts everyone's morale and what weighs on it (#785): the office party, the lifts of the canteen, the meals and the post,
 * what people say, and who is bored.
 */
function Morale({ game }: { game: GameState }) {
  const view = useStaffList();
  const shared = sharedMorale(game, employeesWithDesk(game));
  const said = thoughtTally(game).filter((t) => TALLY_NAMES[t.kind]).slice(0, 4);
  const parts = [
    shared.canteen > 0 && `the canteen +${Math.round(shared.canteen)}`,
    shared.meals > 0 && `hot meals +${Math.round(shared.meals)}`,
    shared.post > 0 && `the post +${Math.round(shared.post)}`,
    partyLift(game) > 0 && `the party +${Math.round(partyLift(game))}`,
  ].filter(Boolean);
  const bored = game.employees
    .map((employee) => ({ employee, share: boreOutShare(game, employee) }))
    .filter((b) => b.share > 0)
    .sort((a, b) => b.share - a.share);
  const open = (employee: Employee) => {
    view.setTop(groupOf([employee.role]));
    view.setTab(TEAM_TABS.find((t) => t.roles.includes(employee.role))!.id);
    view.setSub(groupOf([employee.role]), 'employed');
  };
  return (
    <Panel title="Morale" help="morale">
      <OfficeParty game={game} />
      <p className="muted small">
        Morale lifted for everyone: {parts.length > 0 ? parts.join(', ') : 'nothing yet (a canteen, a cook and a post room each add to it)'}. A team whose morale stays under {STRIKES.below} for {STRIKES.warnAfter} days threatens to strike.
      </p>
      {said.length > 0 && (
        <p className="muted small">
          What people say: {said.map(({ kind, count }) => `${count} ${TALLY_NAMES[kind]}`).join(', ')}.
        </p>
      )}
      <h3>Bored</h3>
      {bored.length === 0 ? (
        <p className="muted small">Nobody is bored of their work.</p>
      ) : (
        <>
          <p className="muted small">
            Doing the same work for years costs morale. New work, a new TV or radio in the canteen, the psychologist or the party eases it.
          </p>
          <ul className="bored-list">
            {bored.map(({ employee, share }) => (
              <li key={employee.id}>
                <button className="link" onClick={() => open(employee)} title={`Open ${employee.name} in the staff list`}>
                  {employee.name}
                </button>
                <span className="stat">
                  Boredom <Meter value={share} tone="yellow" label={`Boredom ${Math.round(share * 100)}%`} /> {Math.round(share * 100)}%
                </span>
                <span className="muted small">same work since {formatDate(employee.sameWorkSince!)}</span>
                {employee.quitting && <Tag tone="danger">Leaves on {formatDate(employee.quitting.on)}</Tag>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

function Teams({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const desked = employeesWithDesk(game);
  const rooms = meetingRooms(game);
  const teams = TEAM_IDS.filter((team) => teamMembers(game, team).length > 0);
  if (teams.length === 0) return <Empty>No teams yet: they form as you hire people.</Empty>;
  return (
    <Panel title="Teams" help="morale">
      <ul className="teams">
        {teams.map((team) => {
          const { name, ledBy } = TEAMS[team];
          const people = teamMembers(game, team);
          const morale = teamMorale(game, team) ?? 0;
          const meeting = game.meetings[team];
          const blocked = ledBy ? meetingBlocker(game, team, desked) : null;
          // The production staff of a channel with a channel manager meet with them instead (0.17.0).
          const crews = team === 'production' ? game.channels.filter((c) => c.managerId) : [];
          const left = departmentMembers(game, team).length;
          return (
            <Fragment key={team}>
              <li>
                <span className="team-name">
                  <strong>{name}</strong> <span className="muted small">· {people.length}{crews.length > 0 && ` · ${left} meet with its manager`}</span>
                </span>
                <span className="stat">
                  Morale <Meter value={morale / 100} tone="green" label={`Morale ${Math.round(morale)}`} /> {Math.round(morale)}
                </span>
                <span className="tags">
                  <TeamTag game={game} team={team} />
                  <LiftTag game={game} meeting={meeting} />
                </span>
                {ledBy && (
                  <MeetingControls
                    blocked={blocked}
                    plan={() => teamPlan(game, team)}
                    people={departmentMembers(game, team).length}
                    rooms={rooms}
                    choice={meeting?.roomChoice ?? null}
                    onRoom={(roomId) => run((s) => setMeetingRoom(s, team, roomId))}
                    monthly={meeting?.monthly ?? false}
                    minutes={meeting?.minutes ?? true}
                    onCall={() => run((s) => callMeeting(s, team))}
                    onMonthly={(monthly) => run((s) => setMonthlyMeeting(s, team, monthly))}
                    onMinutes={(minutes) => run((s) => setMeetingMinutes(s, team, minutes))}
                  />
                )}
              </li>
              {crews.map((channel) => {
                const crew = channelMembers(game, channel.id);
                const crewMorale = crew.length > 0 ? crew.reduce((sum, e) => sum + e.morale, 0) / crew.length : null;
                const channelMeeting = game.channelMeetings[channel.id];
                return (
                  <li key={channel.id} className="team-channel">
                    <span className="team-name">
                      <strong>{name} · {channel.name}</strong> <span className="muted small">· {crew.length}</span>
                    </span>
                    <span className="stat">
                      {crewMorale !== null && (
                        <>
                          Morale <Meter value={crewMorale / 100} tone="green" label={`Morale ${Math.round(crewMorale)}`} /> {Math.round(crewMorale)}
                        </>
                      )}
                    </span>
                    <span className="tags">
                      <LiftTag game={game} meeting={channelMeeting} />
                    </span>
                    <MeetingControls
                      blocked={channelMeetingBlocker(game, channel.id, desked)}
                      plan={() => channelPlan(game, channel.id)}
                      people={crew.length}
                      rooms={rooms}
                      choice={channelMeeting?.roomChoice ?? null}
                      onRoom={(roomId) => run((s) => setChannelMeetingRoom(s, channel.id, roomId))}
                      monthly={channelMeeting?.monthly ?? false}
                      minutes={channelMeeting?.minutes ?? true}
                      onCall={() => run((s) => callChannelMeeting(s, channel.id))}
                      onMonthly={(monthly) => run((s) => setMonthlyChannelMeeting(s, channel.id, monthly))}
                      onMinutes={(minutes) => run((s) => setChannelMeetingMinutes(s, channel.id, minutes))}
                    />
                  </li>
                );
              })}
            </Fragment>
          );
        })}
      </ul>
    </Panel>
  );
}

/** The yearly office party (#615): the room it is held in, what it costs and lifts, and the button. You plan it yourself; it does not come by itself. */
function OfficeParty({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const rooms = partyRooms(game);
  const [chosen, setChosen] = useState<Id | ''>('');
  const roomId = rooms.some((r) => r.roomId === chosen) ? chosen : rooms[0]?.roomId;
  const plan = planParty(game, roomId);
  const blocked = partyBlocker(game, roomId);
  const last = game.officeParty;
  return (
    <div className="team-meeting">
      <strong>Office party</strong>
      {rooms.length > 0 && (
        <label className="small" title="A canteen or an event hall. The hall has a stage and music: it lifts more and costs more">
          Room{' '}
          <select value={roomId ?? ''} onChange={(e) => setChosen(e.target.value)}>
            {rooms.map((r) => (
              <option key={r.roomId} value={r.roomId}>
                {r.name} ({r.type === 'eventHall' ? 'event hall' : 'canteen'}, {partyPlaces(game, r)} places)
              </option>
            ))}
          </select>
        </label>
      )}
      <button disabled={blocked !== null} title={blocked ?? ''} onClick={() => roomId && run((s) => throwParty(s, roomId))}>
        Throw the party
      </button>
      {plan && <span className="muted small">{formatMoney(plan.cost)} · +{plan.lift} morale for {PARTY.lasts} days, less boredom for {PARTY.boredDays} · room for {Math.min(plan.places, game.employees.length)} of {game.employees.length}</span>}
      {blocked && <span className="muted small">{blocked}</span>}
      {last && <Tag tone={partyLift(game) > 0 ? 'good' : undefined}>Held on {formatDate(last.on)}{partyLift(game) > 0 ? `, +${last.lift} morale until ${formatDate(last.on + PARTY.lasts)}` : ''}</Tag>}
    </div>
  );
}

/** When a team last met, and its lift while it lasts. */
function LiftTag({ game, meeting }: { game: GameState; meeting: Meeting | undefined }) {
  const lift = liftOf(meeting, game.day);
  if (lift <= 0 || meeting?.on == null) return null;
  return <Tag tone="good">Met on {formatDate(meeting.on).slice(4)} · +{lift} until {formatDate(meeting.on + MEETINGS.lasts).slice(4)}</Tag>;
}

/** The Meeting button and “Every month” of a team, or of a channel's production team. */
function MeetingControls({ blocked, plan, people, rooms, choice, onRoom, monthly, minutes, onCall, onMonthly, onMinutes }: { blocked: string | null; plan: () => MeetingPlan | null; people: number; rooms: RentedRoom[]; choice: Id | null; onRoom: (roomId: Id | null) => void; monthly: boolean; minutes: boolean; onCall: () => void; onMonthly: (monthly: boolean) => void; onMinutes: (minutes: boolean) => void }) {
  const next = plan();
  const crowded = next !== null && next.standing > 0;
  const title = next ? `${next.room.name}: ${next.seats} seats for ${people}. +${next.lift} morale for ${MEETINGS.lasts} days; today they get ${Math.round(next.work * 100)}% of their work done.` : '';
  return (
    <span className="team-meeting">
      <button disabled={blocked !== null} title={blocked ?? title} onClick={onCall}>
        Meeting
      </button>
      {rooms.length > 0 && (
        <label className="small" title="The meeting room they meet in. If it is taken that day, they get the largest free one">
          Room{' '}
          <select value={rooms.some((r) => r.roomId === choice) ? choice! : ''} onChange={(e) => onRoom(e.target.value || null)}>
            <option value="">Any free room</option>
            {rooms.map((r) => (
              <option key={r.roomId} value={r.roomId}>
                {r.name} ({meetingSeats(r)} seats)
              </option>
            ))}
          </select>
        </label>
      )}
      {crowded && <Tag tone="warning">Crowded: {next.seats} seats for {people}</Tag>}
      <label className="small" title="They meet by themselves as soon as they may, when a meeting room is free">
        <input type="checkbox" checked={monthly} onChange={(e) => onMonthly(e.target.checked)} /> Every month
      </label>
      <label className="small" title="After each meeting its leader e-mails you the minutes">
        <input type="checkbox" checked={minutes} onChange={(e) => onMinutes(e.target.checked)} /> Minutes
      </label>
    </span>
  );
}

function TeamTag({ game, team }: { game: GameState; team: TeamId }) {
  const unrest = game.unrest[team];
  if (isStriking(game, team)) return <Tag tone="danger">On strike until {formatDate(unrest!.strikeUntil!).slice(4)}</Tag>;
  if (unrest?.warnedOn != null) return <Tag tone="danger">Threatens to strike on {formatDate(strikeDay(unrest.warnedOn)).slice(4)}</Tag>;
  if (unrest) return <Tag tone="warning">Unhappy since {formatDate(unrest.since).slice(4)}</Tag>;
  return null;
}

/** Offers rivals have made to the player's hosts: match the salary or lose the host. */
function PoachOffers({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  return game.poachOffers.map((offer) => {
    const host = game.employees.find((e) => e.id === offer.hostId);
    const rival = game.rivals.find((r) => r.id === offer.rivalId);
    if (!host || !rival) return null;
    return (
      <div key={offer.id} className="banner warning poach-offer" role="alert">
        <span>
          <strong>{rival.name}</strong> has offered <strong>{host.name}</strong>
          {isPoachableManager(host) ? (host.role === 'channelManager' ? ', your channel manager,' : `, your ${DEPARTMENT_NAMES[host.department ?? 'production']} manager,`) : ''} {formatMoney(offer.salary)}/mo
          {offer.fee ? ` and a ${formatMoney(offer.fee)} signing fee from them` : ''} (now {formatMoney(host.salary)}).{offer.reason ? ` ${offer.reason}` : ''} Unless you match it by {formatDate(offer.expiresOn).slice(4)}, they sign, work out a month and go.
        </span>
        <button className="primary" onClick={() => run((s) => matchPoachOffer(s, offer.id))}>Match {formatMoney(offer.salary)}/mo</button>
        <button className="link danger" onClick={() => run((s) => declinePoachOffer(s, offer.id))}>Let them go</button>
      </div>
    );
  });
}

/** The HR manager's switches (0.24.0, #511, #550): once the level is open, an agency temp for everyone who is away with nobody in their place, and renewing host contracts. */
function HrSwitch({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  if (!isUnlocked(game, 'hrManager')) return null;
  const waiting = automationWaiting(game, 'hr');
  return (
    <>
      <label className="settings-row">
        <input type="checkbox" checked={game.automation.temps} onChange={(e) => run((s) => setAutomation(s, 'temps', e.target.checked))} />
        <span>
          Hire temps by themselves
          <span className="muted small">
            {' '}
            · your HR manager takes on an agency temp, at the agency’s price, for everyone who is away with nobody in their place. Not for a host whose back-up stands in, nor where you sent a temp away.
            {waiting ? ` ${waiting}` : ''}
          </span>
        </span>
      </label>
      <label className="settings-row">
        <input type="checkbox" checked={game.automation.contracts} onChange={(e) => run((s) => setAutomation(s, 'contracts', e.target.checked))} />
        <span>
          Renew host contracts by themselves
          <span className="muted small">
            {' '}
            · your HR manager renews every host who presents a show, at the pay they ask and for the length they had. A host who presents nothing is left for you to decide.
            {waiting ? ` ${waiting}` : ''}
          </span>
        </span>
      </label>
      <label className="settings-row">
        <input type="checkbox" checked={game.automation.promotions} onChange={(e) => run((s) => setAutomation(s, 'promotions', e.target.checked))} />
        <span>
          Promote staff by themselves
          <span className="muted small">
            {' '}
            · your HR manager promotes everyone whose skill is past their grade, one grade at a time, at the raise that comes with it. Not if a year of the raise would leave less than {AUTOMATION.reserveDays} days of running costs in the bank.
            {waiting ? ` ${waiting}` : ''}
          </span>
        </span>
      </label>
      <p className="muted small">Your head of HR sums up illness, leave and stand-ins in one report on the 1st. You still hear at once when nobody covers a host, producer or channel manager.</p>
    </>
  );
}

/** Hosts whose contract is nearly up (0.24.0, #550): one panel, a row for each, with the length to renew for. */
function ContractsToRenew({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const [lengths, setLengths] = useState<Record<string, number>>({});
  const hosts = contractsToRenew(game);
  if (hosts.length === 0) return null;
  return (
    <div className="banner warning" role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <strong>Contracts to renew</strong>
      {hosts.map((host) => {
        const shows = lengths[host.id] ?? host.contract!.shows;
        return (
          <div key={host.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span>
              <strong>{host.name}</strong> asks {formatMoney(host.contract!.ask!)}/mo for a year (now {formatMoney(host.salary)}). Ends {formatDate(host.contract!.endsOn).slice(4)}.
            </span>
            <select aria-label={`Contract length for ${host.name}`} value={shows} onChange={(e) => setLengths({ ...lengths, [host.id]: Number(e.target.value) })}>
              {HOST_CONTRACTS.lengths.map((n) => (
                <option key={n} value={n}>
                  {n} shows · {formatMoney(payForLength(host.contract!.ask!, n))}/mo
                </option>
              ))}
            </select>
            <button className="primary" onClick={() => run((s) => renewContract(s, host.id, shows))}>Renew</button>
            <button className="link danger" onClick={() => run((s) => endContract(s, host.id))}>Let go</button>
          </div>
        );
      })}
    </div>
  );
}

/** Hosts who won an award and ask for the going rate at their new fame: pay it, or their morale drops. */
function AwardRaises({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  return game.awards.raises.map((request) => {
    const host = game.employees.find((e) => e.id === request.hostId);
    if (!host) return null;
    return (
      <div key={request.id} className="banner warning poach-offer" role="alert">
        <span>
          <strong>{host.name}</strong> won an award and asks for {formatMoney(request.salary)}/mo (now {formatMoney(host.salary)}). Answer by{' '}
          {formatDate(request.expiresOn).slice(4)}, or their morale drops by {AWARDS.refusedMorale}.
        </span>
        <button className="primary" onClick={() => run((s) => grantRaise(s, request.id))}>Pay {formatMoney(request.salary)}/mo</button>
        <button className="link danger" onClick={() => run((s) => declineRaise(s, request.id))}>Say no</button>
      </div>
    );
  });
}

/** The most famous hosts on rival channels, who can be signed for a fee. */
function RivalHosts({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const [medium, setMedium] = useState<'radio' | 'tv'>('radio');
  const targets = poachTargets(game).filter((t) => t.channel.medium === medium).slice(0, 6);
  const wait = poachCooldown(game);

  return (
    <Panel title="Rival hosts" help="poaching" actions={wait > 0 && <span className="muted small">Next signing in {wait} day{wait === 1 ? '' : 's'}</span>}>
      <p className="muted small">
        Sign a rival’s host for a signing fee of {POACH.signingMonths} months’ salary. Their old show gets worse; you can
        sign one host every {POACH.cooldownDays} days. Sign now and the rival may sue you for breaking their contract, or
        pay half the fee, wait, and they join you the day it ends.
      </p>
      <div className="segmented" role="tablist" aria-label="Medium">
        {(['radio', 'tv'] as const).map((m) => (
          <button key={m} role="tab" aria-selected={m === medium} className={m === medium ? 'active' : undefined} onClick={() => setMedium(m)}>
            {m === 'tv' ? 'TV' : 'Radio'}
          </button>
        ))}
      </div>
      {targets.map((t) => (
        <div key={`${t.channel.id}:${t.slot}`} className="person">
          <Avatar name={t.show.hostName} />
          <div className="person-main">
            <div className="person-name">
              {t.show.hostName} <span className="muted">· “{t.show.name}” on {t.channel.name}</span>
            </div>
            <div className="person-stats">
              <span className="stat">Skill <Meter value={t.skill / 100} label={`Skill ${t.skill}`} /> {t.skill}</span>
              <span className="stat">Fame <Meter value={t.show.hostFame / 100} tone="yellow" label={`Fame ${t.show.hostFame}`} /> {t.show.hostFame}</span>
              <span className="stat">Best at {getGenre(t.show.genre).name}</span>
            </div>
            <div className="muted small">Contract: {t.showsLeft} shows left (ends {formatDate(t.endsOn)})</div>
          </div>
          <div className="person-meta">
            <div>{formatMoney(t.salary)}/mo</div>
            <div className="muted small">{formatMoney(t.fee)} fee</div>
          </div>
          <button
            className="primary"
            disabled={wait > 0}
            title={t.claim > 0 ? `${t.rival.name} may sue for up to ${formatMoney(t.claim)}` : `Nothing to claim: fewer than ${HOST_CONTRACTS.noticeDays} shows are left`}
            onClick={() => run((s) => poachHost(s, t.channel.id, t.slot))}
          >
            Sign now · {formatMoney(t.fee)}
          </button>
          <button disabled={wait > 0} title={`Joins on ${formatDate(t.endsOn)}`} onClick={() => run((s) => agreeRivalHost(s, t.channel.id, t.slot))}>
            Wait · {formatMoney(Math.round(t.fee * POACH.waitFeeShare))}
          </button>
        </div>
      ))}
      {game.agreedHosts.length > 0 && (
        <>
          <h4>Agreed to join</h4>
          {game.agreedHosts.map((a) => (
            <div key={a.id} className="muted small">
              {a.name} · from {a.rivalName} on {formatDate(a.on)} · {formatMoney(a.salary)}/mo
            </div>
          ))}
        </>
      )}
    </Panel>
  );
}

/** The job of one person, for the name line, so it shows whatever tab or state they are in (#498). */
const ROLE_TITLES: Record<Role, string> = {
  host: 'Host',
  production: 'Production',
  writer: 'Writer',
  editor: 'Video editor',
  engineer: 'Audio engineer',
  scheduler: 'Music scheduler',
  channelManager: 'Channel manager',
  manager: 'Department manager',
  sales: 'Sales',
  marketing: 'Marketing',
  researcher: 'R&D',
  cleaner: 'Cleaner',
  technician: 'Technician',
  maintenance: 'Maintenance',
  cook: 'Cook',
  clerk: 'Post room clerk',
  guard: 'Guard',
  talentManager: 'Talent manager',
  recruiter: 'Recruiter',
  lawyer: 'Lawyer',
  callAgent: 'Call agent',
  reporter: 'Reporter',
  journalist: 'Journalist',
  meteorologist: 'Meteorologist',
  psychologist: 'Psychologist',
};

/** `breakdown` is what their morale is made of, and `thought` the first thing on their mind (0.20.0). */
export function PersonDetails({ person, breakdown, thought }: { person: Person; breakdown?: string; thought?: Thought }) {
  const day = useGameStore((s) => s.game?.day ?? 0);
  const technician = useGameStore((s) => (s.game ? technicianTitle(s.game) : 'Technician'));
  const bored = useGameStore((s) => (s.game && isEmployee(person) ? boreOutShare(s.game, person) : 0));
  const age = ageOf({ day }, person);
  const job = person.role === 'technician' ? technician : ROLE_TITLES[person.role];
  return (
    <div className="person-main">
      <div className="person-name">
        {person.name}
        {!person.department && <span className="muted job-title"> · {job}</span>}
        {age !== null && <span className="muted" title={isEmployee(person) && person.bornOn !== undefined ? `Retires on ${formatDate(retiresOn(person.bornOn))}` : undefined}> · {age}</span>}
        {person.department && <span className="muted"> · {DEPARTMENT_NAMES[person.department]} manager</span>}
        {isEmployee(person) && <LevelBadge employee={person} />}
      </div>
      <div className="person-stats">
        <span className="stat">
          Skill <Meter value={person.skill / 100} label={`Skill ${person.skill}`} /> {person.skill}
        </span>
        {isEmployee(person) && (
          <span className="stat" title={breakdown ?? 'Morale follows how clean and sound their workplace is, and rises with a canteen'}>
            Morale <Meter value={person.morale / 100} tone="green" label={`Morale ${Math.round(person.morale)}`} /> {Math.round(person.morale)}
          </span>
        )}
        {bored > 0 && isEmployee(person) && (
          <span className="stat" title={`Same work since ${formatDate(person.sameWorkSince!)}. New work, a new TV or radio in the canteen, the psychologist or the office party eases it.`}>
            Boredom <Meter value={bored} tone="yellow" label={`Boredom ${Math.round(bored * 100)}%`} /> {Math.round(bored * 100)}%
          </span>
        )}
        {person.role === 'host' && (
          <>
            <span className="stat">
              Fame <Meter value={person.fame / 100} tone="yellow" label={`Fame ${Math.round(person.fame)}`} /> {Math.round(person.fame)}
            </span>
            <span className="stat">Best at {person.specialties.map((g) => getGenre(g).name).join(', ')}</span>
          </>
        )}
      </div>
      {thought && (
        <div className={`person-thought ${thought.tone}`} title={`“${thought.text}”`}>
          “{thought.text}”
        </div>
      )}
    </div>
  );
}

const isEmployee = (person: Person): person is Employee => 'level' in person;

function LevelBadge({ employee }: { employee: Employee }) {
  const next = xpForNextLevel(employee.level);
  return (
    <span className="level" title={`${employee.xp} / ${next} XP to level ${employee.level + 1}`}>
      {' '}Lv {employee.level} <Meter value={employee.xp / next} tone="green" label={`${employee.xp} of ${next} XP`} />
    </span>
  );
}

/** Whether someone retires within the notice of it: the tag in the list says so. */
const retiresSoon = (game: GameState, employee: Employee) => employee.bornOn !== undefined && retiresOn(employee.bornOn) - game.day <= LIFE.retireNotice;

/** On leave or ill, or told they will be, and who stands in for them. */
function AwayTag({ game, employee }: { game: GameState; employee: Employee }) {
  const away = employee.away!;
  const ahead = game.day < away.from;
  const what = away.reason === 'leave' ? 'On leave' : 'Ill';
  const text = ahead ? `${what} from ${formatDate(away.from)} to ${formatDate(away.until - 1)}` : `${what} until ${formatDate(away.until - 1)}`;
  const backup = ahead ? null : standInFor(game, employee);
  if (backup) return <Tag tone="warning">{`${text} · ${backup.name} (back-up) stands in`}</Tag>;
  return <Tag tone={away.temp ? 'warning' : 'danger'}>{ahead ? text : away.temp ? `${text} · ${away.temp.name}${away.temp.flexId ? ' (flex)' : ''} stands in` : `${text} · nobody does their work`}</Tag>;
}

/** A host's back-up (0.21.0, #352; #785): who presents their shows too while they are ill. It is picked in the Back-ups tab, which this tag opens. */
function BackupTag({ game, host }: { game: GameState; host: Employee }) {
  const view = useStaffList();
  const backup = host.backupId ? game.employees.find((e) => e.id === host.backupId) : undefined;
  return (
    <button
      className="backup-tag"
      title={`${backup ? `If ${host.name} is ill, ${backup.name} presents their shows as well as their own, for up to ${LIFE.backup.maxDays} days.` : `Nobody presents ${host.name}’s shows while they are ill, unless you hire a temp.`} Open the Back-ups tab to change it.`}
      onClick={() => {
        view.setTop('hosts');
        view.setSub('hosts', 'backups');
      }}
    >
      {backup ? `Back-up: ${backup.name}` : <span className="warning-text">No back-up</span>}
    </button>
  );
}

/** What a post room clerk works on (0.25.0, #611): a native select, so it works on a small screen. The driver option shows only once you have a delivery van. */
function ClerkTaskSelect({ game, clerk }: { game: GameState; clerk: Employee }) {
  const run = useGameStore((s) => s.run);
  return (
    <label className="backup-select">
      <span className="small">Task</span>
      <select
        value={clerk.clerkTask ?? ''}
        aria-label={`Task of ${clerk.name}`}
        title="Everything: the letters first, then the goods and the requests with the time left. Letters: only the staff’s post and the hit lists’ requests. Packages: only the goods in and the parcels out. Drive the van: only your own delivery van, and one clerk at most."
        onChange={(e) => run((s) => setClerkTask(s, clerk.id, (e.target.value || null) as ClerkTask | null))}
      >
        {(Object.keys(CLERK_TASKS) as ('' | ClerkTask)[]).map((id) => (
          <option key={id} value={id} disabled={id === 'driver' && !game.deliveryVan}>
            {CLERK_TASKS[id]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** What a researcher works on (0.25.0, #666): points, or market research for the Ratings window. Market research waits for a head of R&D at work; the choice is kept meanwhile and the work goes to points. */
function ResearchTaskSelect({ game, researcher }: { game: GameState; researcher: Employee }) {
  const run = useGameStore((s) => s.run);
  const waiting = marketResearchBlocker(game);
  return (
    <label className="backup-select">
      <span className="small">Task</span>
      <select
        value={researcher.researchTask ?? 'points'}
        aria-label={`Task of ${researcher.name}`}
        title={`Research points: for the tech tree. Market research: the more of it is done in a week, the more the Ratings window tells about every channel, yours and the rivals’. It needs a head of R&D at work.${waiting ? ` ${waiting}` : ''}`}
        onChange={(e) => run((s) => setResearchTask(s, researcher.id, e.target.value as ResearchTask))}
      >
        <option value="points">Research points</option>
        <option value="market" disabled={waiting !== null && researcher.researchTask !== 'market'}>Market research</option>
      </select>
      {researcher.researchTask === 'market' && waiting && <span className="muted small">{waiting} Making research points meanwhile.</span>}
    </label>
  );
}

function EmployeeRow({ game, employee, context }: { game: GameState; employee: Employee; context: ThoughtContext }) {
  const run = useGameStore((s) => s.run);
  const thought = thoughtsOf(game, employee, context)[0];
  const breakdown = `Morale target: ${describeMorale(moraleParts(game, employee, context.desked, context.shared, context.guarded, context.apart))}`;
  const load = showLoad(game, employee.id);
  const desk = employeesWithDesk(game).get(employee.id);
  const hasDesk = desk !== undefined;
  const own = ownDesk(game, employee);
  const manages = game.channels.find((c) => c.managerId === employee.id);
  const noCourse = hasCourses(employee.role) ? trainingBlocker(game, employee) : null;
  const noTalent = employee.role === 'host' ? talentBlocker(game, employee) : null;
  const workshop = noCourse === null ? inHouseCourse(game) : undefined;
  const away = `${TRAINING.days} days away, with a stand-in at ${Math.round(TRAINING.standIn * 100)}% of their skill. They come back ${TRAINING.skillGain.min} to ${TRAINING.skillGain.max} skill points better.`;
  const headOf = promotionDepartment(employee.role);
  const noPromotion = headOf ? promotionBlocker(game, employee) : null;
  const noCoach = isUnsafe(employee) ? coachBlocker(game, employee, context.desked) : null;
  // A promotion is due when their skill wants a higher grade (0.24.0, #558); the button only shows then, so a row stays as small as it was.
  const nextGrade = seniorityBlocker(employee) === null ? nextSeniority(employee) : undefined;
  const wants = demandsOf(game, employee);

  return (
    <div className="person">
      <Avatar name={employee.name} />
      <PersonDetails person={employee} breakdown={breakdown} thought={thought} />
      <div className="person-meta">
        <div>{formatMoney(employee.salary)}/mo</div>
        <div className="tags">
          {employee.seniority && <Tag tone={nextGrade ? 'warning' : undefined}>{SENIORITY_NAMES[employee.seniority]}{nextGrade ? ` · wants ${nextGrade}` : ''}</Tag>}
          {boredom(game, employee) > 0 && <Tag tone="warning">Bored · same work since {formatDate(employee.sameWorkSince!)}</Tag>}
          {wants.length > 0 && <Tag tone={wants.some((d) => !d.met) ? 'warning' : undefined}>Wants: {wants.map((d) => `${d.text} ${d.met ? '✓' : '✗'}`).join(' · ')}</Tag>}
          {hasVisited(game, employee) && <Tag>Saw the psychologist on {formatDate(employee.visitedOn!)}, half as bored until {formatDate(employee.visitedOn! + PSYCHOLOGY.visitDays)}</Tag>}
          {employee.quitting && <Tag tone="danger">Leaves on {formatDate(employee.quitting.on)} · bored</Tag>}
          {onStrike(game, employee) && <Tag tone="danger">On strike until {formatDate(game.unrest[teamOf(employee.role)!]!.strikeUntil!)}</Tag>}
          {employee.away && <AwayTag game={game} employee={employee} />}
          {retiresSoon(game, employee) && <Tag tone="warning">Retires on {formatDate(retiresOn(employee.bornOn!))}</Tag>}
          {needsDesk(employee.role) && !hasDesk && !notWorking(game, employee) &&<Tag tone="danger">{noDesk(employee)}</Tag>}
          {desk && <Tag>{roomName(game, desk.roomId)}{own?.item.id === desk.itemId ? ' · own place' : ''}</Tag>}
          <AssignmentTag game={game} employee={employee} load={load} manages={manages?.name} />
          {employee.trainingUntil != null && (
            <Tag tone="warning">
              On a course {employee.courseIn != null ? 'in the workshop ' : ''}until {formatDate(employee.trainingUntil)} · a stand-in works
            </Tag>
          )}
          {employee.talentUntil != null && <Tag tone="warning">In the talent programme until {formatDate(employee.talentUntil)}</Tag>}
          {isUnsafe(employee) && (isCoached(employee) ? <Tag tone="warning">Unsafe to work with · coached until {formatDate(employee.conduct!.coachedUntil!)}</Tag> : <Tag tone="danger">Unsafe to work with</Tag>)}
          {employee.contract?.held && <Tag tone="warning">Held to the contract until {formatDate(employee.contract.endsOn)} · presents nothing</Tag>}
          {employee.contract && !employee.contract.held && (
            <Tag tone={employee.contract.ending || employee.contract.endsOn - game.day <= HOST_CONTRACTS.noticeDays ? 'warning' : undefined}>
              Contract: {showsLeft(game, employee)} shows left{employee.contract.ending ? ', not renewed' : ''}
            </Tag>
          )}
          {employee.leaving && <Tag tone="danger">Leaves for {game.rivals.find((r) => r.id === employee.leaving!.rivalId)?.name ?? 'a rival'} on {formatDate(employee.leaving.on)}</Tag>}
        </div>
      </div>
      <TempButton game={game} employee={employee} />
      {employee.role === 'host' && !employee.contract?.held && game.employees.some((e) => e.role === 'host' && e.id !== employee.id) && <BackupTag game={game} host={employee} />}
      {employee.role === 'clerk' && <ClerkTaskSelect game={game} clerk={employee} />}
      {employee.role === 'researcher' && <ResearchTaskSelect game={game} researcher={employee} />}
      {employee.role === 'host' && employee.courtedOn != null && employee.courtedOn + POACH.restDays > game.day && (
        <p className="muted">Rivals leave them alone until {formatDate(employee.courtedOn + POACH.restDays).slice(4)}.</p>
      )}
      {hasCourses(employee.role) && employee.trainingUntil == null && (
        <button
          className="icon-button solid with-price"
          data-guide="send-on-course"
          disabled={noCourse !== null}
          aria-label={`Send ${employee.name} on a course for ${formatMoney(trainingCost(game, employee))}`}
          title={`Course · ${formatMoney(trainingCost(game, employee))}. ${noCourse ?? (workshop ? `In ${workshop.room.name}, with ${workshop.teacher.name}, ${seatsFree(workshop.seats - workshop.pupils.length)}. ${away}` : `Outside. ${away}`)}`}
          onClick={() => run((s) => sendOnTraining(s, employee.id))}
        >
          <Icon name="course" />
          <span>Course</span>
          <span className="price">{formatMoney(trainingCost(game, employee))}</span>
        </button>
      )}
      {isPoachableManager(employee) && (
        employee.parkingBay != null ? (
          <button title={`Their car parks in bay ${employee.parkingBay + 1} every day. Giving it back saves ${formatMoney(bayRent(game))} a month.`} onClick={() => run((s) => takeParkingBay(s, employee.id))}>
            Give back parking space
          </button>
        ) : (
          <button
            disabled={freeBays(game).length === 0}
            title={freeBays(game).length === 0 ? 'There is no free bay in the car park.' : `A bay of their own for ${formatMoney(bayRent(game))} a month. Their car parks there every day.`}
            onClick={() => run((s) => giveParkingBay(s, employee.id))}
          >
            Parking space · {formatMoney(bayRent(game))}/mo
          </button>
        )
      )}
      {employee.role === 'host' && employee.skill <= TALENT.maxSkill && employee.talentUntil == null && (
        <button
          disabled={noTalent !== null}
          title={noTalent ?? `A year away, presenting nothing. They come back ${TALENT.skillGain.min} to ${TALENT.skillGain.max} skill points better.`}
          onClick={() => run((s) => sendToTalentProgramme(s, employee.id))}
        >
          Talent programme · {formatMoney(talentCost(employee))}
        </button>
      )}
      {nextGrade && (
        <IconButton
          icon="promote"
          primary
          text="Promote"
          label={`Promote to ${nextGrade}`}
          title={`Promote to ${nextGrade} · +${formatMoney(Math.max(0, goingRate(employee, game, nextGrade) - employee.salary))}/mo. Their skill asks for it. They are paid at least ${formatMoney(goingRate(employee, game, nextGrade))}/mo from then on. There is no way back down.`}
          onClick={() => {
            const pay = Math.max(employee.salary, goingRate(employee, game, nextGrade));
            confirmThen({ title: `Promote ${employee.name} to ${nextGrade}?`, text: `They are paid ${formatMoney(pay)}/mo, up from ${formatMoney(employee.salary)}.`, confirm: 'Promote' }, () => run((s) => promoteGrade(s, employee.id)));
          }}
        />
      )}
      {headOf && !game.employees.some((e) => e.role === 'manager' && e.department === headOf) && (
        <IconButton
          icon="promote"
          primary
          text="Head of dept."
          label={`Make head of ${DEPARTMENT_NAMES[headOf]}`}
          title={`Make head of ${DEPARTMENT_NAMES[headOf]}. ${noPromotion ?? 'They leave their work and their desk for a manager’s desk, and are paid as a manager.'}`}
          disabled={noPromotion !== null}
          onClick={() => {
            const { title, text } = promotionWarning(game, employee, headOf);
            confirmThen({ title, text, confirm: 'Promote' }, () => run((s) => promote(s, employee.id)));
          }}
        />
      )}
      {isUnsafe(employee) && !isCoached(employee) && (
        <IconButton
          icon="coach"
          label={`Coach ${employee.name}`}
          title={`Coach · ${noCoach ?? `A psychologist coaches ${employee.name} for ${PSYCHOLOGY.coachDays} days. ${employee.name} stays on the air, and the unhappiness is halved meanwhile.`}`}
          disabled={noCoach !== null}
          onClick={() => run((s) => coachHost(s, employee.id))}
        />
      )}
      {!employee.contract?.held && (
        <IconButton
          icon="fire"
          danger
          text="Fire"
          label={`Fire ${employee.name}`}
          title={`Fire ${employee.name}. You are asked to confirm first; severance is ${SEVERANCE_MONTHS} months of pay.`}
          onClick={() => {
            const severance = isUnsafe(employee) ? 'none, as it is for cause' : formatMoney(employee.salary * SEVERANCE_MONTHS);
            const left = showsLeft(game, employee) ?? 0;
            const within = employee.role === 'host' && left > 0 && !isUnsafe(employee);
            const fine = within
              ? ` ${left} shows are left on their contract: a fine of ${formatMoney(breakFine(employee, game.day))} and a month’s severance, ${severance}.${left >= HOST_CONTRACTS.noticeDays && !employee.leaving ? ` One host in five holds you to it instead: paid until ${formatDate(employee.contract!.endsOn)}, presenting nothing.` : ''}`
              : ` Severance is ${severance}.`;
            confirmThen({ title: `Fire ${employee.name}?`, text: fine.trim(), confirm: 'Fire', danger: true }, () => run((s) => fire(s, employee.id)));
          }}
        />
      )}
    </div>
  );
}

/** A small square button with an icon (0.25.0, #604): what it does is in its label and its tooltip, with the price and why it is off. */
function IconButton({ icon, label, title, onClick, disabled, primary, danger, text }: { icon: IconName; label: string; title: string; onClick: () => void; disabled?: boolean; primary?: boolean; danger?: boolean; text?: string }) {
  return (
    <button className={`icon-button${text ? ' solid' : ''}${primary ? ' primary' : ''}${danger ? ' danger' : ''}`} aria-label={label} title={title} disabled={disabled} onClick={onClick}>
      <Icon name={icon} />
      {text && <span>{text}</span>}
    </button>
  );
}

/** The training seats left in a workshop, in words. */
const seatsFree = (n: number) => (n === 0 ? 'no seat free' : n === 1 ? '1 seat free' : `${n} seats free`);

/** The confirm before a promotion (0.17.0): what they leave, and what they will be paid. */
function promotionWarning(game: GameState, employee: Employee, department: Department): { title: string; text: string } {
  const leaves: string[] = [];
  const shows = game.shows.filter((s) => s.hostId === employee.id || [...(s.jury ?? []), ...s.staffIds, ...s.writerIds, ...s.editorIds].includes(employee.id));
  if (shows.length > 0) leaves.push(shows.map((s) => `“${s.name}”`).join(', '));
  const campaign = game.campaigns.find((c) => c.team.includes(employee.id));
  if (campaign) leaves.push(campaign.team.length > 1 ? `the team of “${campaign.name}”` : `“${campaign.name}”, which ends`);
  const planning = game.ownEvents.find((e) => e.status === 'planned' && e.team && Object.values(e.team).includes(employee.id));
  if (planning) leaves.push(`the team of “${planning.name}”`);
  if (employee.brands?.length) leaves.push(`the brands ${employee.brands.join(', ')}`);
  const desk = employeesWithDesk(game).get(employee.id);
  if (desk) leaves.push(`their desk in ${roomName(game, desk.roomId)}`);
  const salary = Math.max(employee.salary, salaryFor('manager', employee.skill, employee.fame, game));
  return {
    title: `Make ${employee.name} head of ${DEPARTMENT_NAMES[department]}?`,
    text: [leaves.length > 0 ? `They leave ${leaves.join('; ')}.` : null, `They need a ${FURNITURE.managerDesk.name.toLowerCase()}, and are paid ${formatMoney(salary)}/mo.`].filter(Boolean).join(' '),
  };
}

function AssignmentTag({ game, employee, load, manages }: { game: GameState; employee: Employee; load: number; manages?: string }) {
  switch (employee.role) {
    case 'channelManager':
      return manages ? <Tag>Runs {manages}</Tag> : <Tag tone="warning">Unassigned</Tag>;
    case 'marketing':
    {
      const planning = game.ownEvents.find((e) => e.status === 'planned' && e.team && Object.values(e.team).includes(employee.id));
      if (planning) return <Tag>Planning {planning.name}</Tag>;
      return game.campaigns.some((c) => c.team.includes(employee.id)) ? <Tag>Running {game.campaigns.find((c) => c.team.includes(employee.id))!.name}</Tag> : <Tag>Free</Tag>;
    }
    case 'sales':
      if (onDeals(employee)) return <Tag>On deals</Tag>;
      if (onAirtime(employee)) return <Tag>On airtime</Tag>;
      // Without a place the Staff row already says "No till in a gift shop" or "No hand truck in a storage room".
      if (onTill(employee)) return employeesWithDesk(game).has(employee.id) ? <Tag>On the till</Tag> : null;
      if (onOrders(employee)) {
        const blocked = employeesWithDesk(game).has(employee.id) ? packingBlocker(game, employee.id, employeesWithDesk(game)) : null;
        return blocked ? <Tag tone="warning">{blocked}</Tag> : employeesWithDesk(game).has(employee.id) ? <Tag>On orders</Tag> : null;
      }
      return employee.brands?.length ? <Tag>On brands: {employee.brands.join(', ')}</Tag> : <Tag tone="warning">Free</Tag>;
    case 'host': {
      // A host presents one show; one from an older game may still present more.
      const shows = game.shows.filter((s) => s.hostId === employee.id);
      if (employee.talentUntil != null || employee.contract?.held) return null;
      return shows.length === 0 ? <Tag tone="warning">No show</Tag> : <Tag>{shows.length === 1 ? `Presents “${shows[0]!.name}”` : `Presents ${shows.length} shows`}</Tag>;
    }
    case 'production':
      return (
        <Tag tone={load === 0 ? 'warning' : undefined}>
          {load}/{MAX_SHOWS_PER_PERSON} shows
        </Tag>
      );
    case 'journalist': {
      // A junior's fit on the beat they have the most days on (0.25.0, #702).
      const { fullDays, juniorMax } = JOURNALISTS.experience;
      const mostDays = Math.max(0, ...Object.values(employee.beatXp ?? {}));
      const juniorFit = JOURNALISTS.fit.junior + (juniorMax - JOURNALISTS.fit.junior) * Math.min(1, mostDays / fullDays);
      // The story genres of the segments they work (0.25.0, #718).
      const segments = segmentsLine(segmentsWorked(game.shows, employee.id));
      return (
        <Tag tone={load === 0 ? 'warning' : undefined}>
          {employee.beat ? `${BEAT_NAMES[employee.beat]} · ` : ''}
          {employee.seniority === 'junior' ? `${Math.round(juniorFit * 100)}% · ` : ''}
          {load}/{JOURNALISTS.showsEach[employee.seniority ?? 'junior']} shows
          {segments ? ` · ${segments}` : ''}
          {investigationOf(game, employee.id) ? ' · investigating' : ''}
        </Tag>
      );
    }
    case 'writer':
      return (
        <Tag tone={load === 0 ? 'warning' : undefined}>
          Writes {load}/{WRITERS.showsEach} shows
        </Tag>
      );
    case 'editor':
      return (
        <Tag tone={load === 0 ? 'warning' : undefined}>
          Edits {load}/{EDITORS.showsEach} shows
        </Tag>
      );
    case 'engineer': {
      const station = game.channels.find((c) => c.engineerId === employee.id);
      const desked = employeesWithDesk(game);
      // On no station but making a jingle for a TV show (0.25.0, #583): at work, not idle.
      if (!station && employee.task?.kind === 'tvJingle') {
        const jingleShow = game.shows.find((x) => x.id === employee.task!.showId);
        const left = employee.task.daysLeft;
        return <Tag>{TASK_NAMES.tvJingle}{jingleShow ? ` for “${jingleShow.name}”` : ''} · {left} {left === 1 ? 'day' : 'days'} left</Tag>;
      }
      if (!station) return <Tag tone="warning">No station</Tag>;
      if (!desked.has(employee.id)) return null;
      const shows = [...engineeredShows(game, desked).values()].filter((x) => x.engineerId === employee.id).length;
      // Promos and moods unless a task says otherwise; the later tasks name themselves with their days left (0.25.0, #580).
      const taskShow = employee.task?.showId ? game.shows.find((x) => x.id === employee.task!.showId) : undefined;
      const task = employee.task && employee.task.kind !== 'promos' ? `${TASK_NAMES[employee.task.kind]}${taskShow ? ` for “${taskShow.name}”` : ''}${employee.task.sponsor ? ` for ${employee.task.sponsor}` : ''} · ${employee.task.daysLeft} ${employee.task.daysLeft === 1 ? 'day' : 'days'} left` : TASK_NAMES.promos;
      return <Tag tone={shows === 0 ? 'warning' : undefined}>Looks after {station.name} · {shows} {shows === 1 ? 'show' : 'shows'} · {task}</Tag>;
    }
    case 'scheduler': {
      const desked = employeesWithDesk(game);
      if (!desked.has(employee.id)) return null;
      const channelId = [...scheduledChannels(game, desked)].find(([, x]) => x.schedulerId === employee.id)?.[0];
      const channel = game.channels.find((c) => c.id === channelId);
      return channel ? <Tag>Looks after {channel.name}</Tag> : <Tag tone="warning">No music station to look after</Tag>;
    }
    case 'cook':
      return employeesWithDesk(game).has(employee.id) ? <Tag>Cooks for the canteen</Tag> : null;
    case 'clerk':
      return employeesWithDesk(game).has(employee.id) ? <Tag>{CLERK_TAGS[employee.clerkTask ?? '']}</Tag> : null;
    case 'guard':
      return employeesWithDesk(game).has(employee.id) ? <Tag>Keeps the fans away</Tag> : null;
    case 'talentManager': {
      const workshop = workshops(game).find((w) => w.teacher.id === employee.id);
      if (!workshop) return null;
      return <Tag>{workshop.pupils.length === 0 ? 'Gives courses' : `Teaches ${workshop.pupils.length} on a course`} · {seatsFree(workshop.seats - workshop.pupils.length)}</Tag>;
    }
    case 'recruiter':
      return employeesWithDesk(game).has(employee.id) ? <Tag>Looks for people</Tag> : null;
    case 'lawyer':
      return employeesWithDesk(game).has(employee.id) ? <Tag>Defends the shows</Tag> : null;
    case 'psychologist': {
      if (!employeesWithDesk(game).has(employee.id)) return null;
      const coached = game.employees.find((e) => isCoached(e) && e.conduct!.coachId === employee.id);
      if (coached) return <Tag>Coaching {coached.name}</Tag>;
      const seeing = visitsToday(game, employeesWithDesk(game)).find((v) => v.psychologist.id === employee.id)?.visitor;
      return seeing ? <Tag>Seeing {seeing.name} today</Tag> : <Tag>Looks after the reality shows</Tag>;
    }
    case 'callAgent':
      return employeesWithDesk(game).has(employee.id) ? <Tag>Answers the phone</Tag> : null;
    case 'reporter': {
      const desked = employeesWithDesk(game);
      if (!desked.has(employee.id)) return null;
      const vanId = [...vanCrews(game, desked)].find(([, reporter]) => reporter.id === employee.id)?.[0];
      const shift = game.vans.find((v) => v.id === vanId)?.shift;
      return shift ? <Tag>Crews the {SHIFT_NAMES[shift].toLowerCase()} van</Tag> : <Tag tone="warning">No van to crew</Tag>;
    }
    case 'meteorologist': {
      const room = employeesWithDesk(game).get(employee.id)?.roomId;
      if (!room) return null;
      const studio = studioServed(game, room);
      return studio ? <Tag>Presents the weather for {studio.name}</Tag> : <Tag tone="warning">No news studio next door</Tag>;
    }
    default:
      if (!SUPPORT_ROLES.includes(employee.role)) return null;
      return employee.location ? <Tag>Working in {roomName(game, employee.location)}</Tag> : <Tag>Nothing to do</Tag>;
  }
}

/** The pool of one group (0.25.0, #604): the Hiring sub-tab, or the host market; a row of kinds of staff when the group has several. */
function HiringPool({ game, group }: { game: GameState; group: GroupId }) {
  const run = useGameStore((s) => s.run);
  const { poolRole, setPoolRole } = useStaffList();
  // The contract length picked for each host in the pool (0.24.0, #550).
  const [lengths, setLengths] = useState<Record<string, number>>({});
  // Only the jobs the company can hire for yet; the others are named under the list.
  const hirable = game.candidates.filter((c) => canHire(game, c.role, c.department));
  const tabs = visiblePoolGroups(game).find((g) => g.id === group)?.tabs ?? [];
  const later = group === 'business' ? FEATURES.filter((feature) => !isUnlocked(game, feature) && ['sales', 'marketing', 'research'].includes(feature)) : [];
  if (tabs.length === 0)
    return (
      <Panel title={group === 'hosts' ? 'Host market' : 'Hiring pool'} help="staff">
        <Empty>Nobody in this group can be hired yet.</Empty>
        {later.map((feature) => (
          <LockNote key={feature} feature={feature} />
        ))}
      </Panel>
    );
  const role = tabs.some((t) => t.id === poolRole) ? poolRole : tabs[0]!.id;
  const inGroup = (roles: Role[]) => hirable.filter((c) => roles.includes(c.role));
  const found = (roles: Role[]) => (inGroup(roles).some((c) => c.foundFor) ? 'Your recruiter has found someone' : undefined);
  const items = tabs.map((t) => ({ id: t.id, label: roleName(game, t.id), count: inGroup([t.id]).length, dot: found([t.id]) }));
  // Whoever a recruiter found in the place of a leaving host comes first (0.17.0).
  // Then those a rival has made an offer to (0.23.0, #415).
  const candidates = hirable
    .filter((c) => c.role === role)
    .sort((a, b) => Number(!a.foundFor) - Number(!b.foundFor) || Number(!a.rivalOffer) - Number(!b.rivalOffer) || b.skill - a.skill);

  return (
    <Panel title={group === 'hosts' ? 'Host market' : 'Hiring pool'} help="staff" actions={<span className="muted small">New candidates on the 1st</span>}>
      <KindTabs tabs={items} tab={role} onTab={(id) => setPoolRole(id as Role)} label="Role" guide="role" />
      <p className="muted small">{ROLE_HELP[role]}</p>
      {candidates.length === 0 ? (
        <Empty>No candidates left this month.</Empty>
      ) : (
        candidates.map((c, index) => (
          <div key={c.id} className="person">
            <Avatar name={c.name} />
            <PersonDetails person={c} />
            <div className="person-meta">
              <div>
                {formatMoney(c.salary)}/mo{c.seniority && <span className="muted"> · {SENIORITY_NAMES[c.seniority]}</span>}
                {c.beat && <span className="muted"> · {BEAT_NAMES[c.beat]}</span>}
              </div>
              {(c.foundFor || c.rivalOffer) && (
                <div className="tags">
                  {c.foundFor && <Tag tone="good">Found by your recruiter for {game.employees.find((e) => e.id === c.foundFor)?.name ?? 'a leaving host'}</Tag>}
                  {c.rivalOffer && (
                    <Tag tone="danger">Offer from {game.rivals.find((r) => r.id === c.rivalOffer!.rivalId)?.name ?? 'a rival'}: signs on {formatDate(c.rivalOffer.on)}</Tag>
                  )}
                </div>
              )}
            </div>
            {c.role === 'host' && (
              <select
                aria-label={`Contract length for ${c.name}`}
                value={lengths[c.id] ?? HOST_CONTRACTS.defaultShows}
                onChange={(e) => setLengths({ ...lengths, [c.id]: Number(e.target.value) })}
              >
                {HOST_CONTRACTS.lengths.map((n) => (
                  <option key={n} value={n}>
                    {n} shows · {formatMoney(payForLength(c.salary, n))}/mo
                  </option>
                ))}
              </select>
            )}
            <button className="primary" data-guide={index === 0 ? `hire-${role}` : undefined} onClick={() => run((s) => hire(s, c.id, lengths[c.id] ?? HOST_CONTRACTS.defaultShows))}>Hire</button>
          </div>
        ))
      )}
      {later.map((feature) => (
        <LockNote key={feature} feature={feature} />
      ))}
    </Panel>
  );
}
