import { useState } from 'react';
import { AUTOMATION, CAMPAIGN_MEDIA, CAMPAIGN_MEDIUM_IDS, MARKETING, SOCIAL, type CampaignMedium } from '../../config/balance';
import { AUDIENCES, REGIONS, type RegionId } from '../../config/world';
import { acceptProposal, closeSocialAccount, declineProposal, openSocialAccount, setAutomation, setCampaignBudget, startCampaign, stopCampaign, targetRegions } from '../../sim/actions';
import { automationWaiting } from '../../sim/automation';
import { campaignForecast, campaignOutcome, campaignTargetName, campaignWeek, freeMarketers, mediumBlocker } from '../../sim/marketing';
import { formatDate } from '../../sim/calendar';
import { hasPrinter, weeklyCost } from '../../sim/economy';
import { mayLead, SENIORITY_NAMES } from '../../sim/grades';
import { employeesWithDesk } from '../../sim/office';
import type { GameState, Id } from '../../sim/state';
import { Empty, Meter, Panel, Tag } from '../components';
import { formatCount, formatMoney, formatPercent } from '../format';
import { useGame, useGameStore } from '../store';

const regionName = (id: RegionId) => REGIONS.find((r) => r.id === id)?.name ?? id;

export function MarketingScreen() {
  const game = useGame();
  return (
    <div className="two-col">
      <div className="stack">
        <NewCampaign game={game} />
        <PromotionTable game={game} />
      </div>
      <div className="stack">
        <Panel title="Running campaigns">
          {game.campaigns.length === 0 ? (
            <Empty>No campaigns running.</Empty>
          ) : (
            game.campaigns.map((c) => <CampaignRow key={c.id} game={game} campaignId={c.id} />)
          )}
        </Panel>
        <SocialPanel game={game} />
      </div>
    </div>
  );
}

/** One account per channel, run by a marketer: a following that builds slowly and reaches the young most. */
function SocialPanel({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const has = game.techs.includes('socialMedia');
  return (
    <Panel title="Social media">
      {!has ? (
        <p className="muted small">Research “Social media” (2008) to open an account for a channel.</p>
      ) : game.channels.length === 0 ? (
        <Empty>No channels yet.</Empty>
      ) : (
        <>
          <p className="muted small">
            A marketer runs an account for a channel. It costs {formatMoney(weeklyCost(game, SOCIAL.weeklyCost))} a week, builds a following over months, and adds up to{' '}
            <Tag>+{formatPercent(SOCIAL.maxPromotion)}</Tag> appeal, mostly among teens and students. It shares the cap with campaigns.
          </p>
          {game.channels.map((c) => {
            const marketer = game.employees.find((e) => e.id === c.social?.marketerId);
            return (
              <article className="deal-card" key={c.id}>
                <header>
                  <h3>{c.name}</h3>
                  {c.social ? (
                    <button className="link danger" onClick={() => run((s) => closeSocialAccount(s, c.id))}>Close account</button>
                  ) : (
                    <button onClick={() => run((s) => openSocialAccount(s, c.id))}>Open account</button>
                  )}
                </header>
                {c.social ? (
                  <div className="row muted small">
                    <span className="stat">Following <Meter value={c.social.following} tone="yellow" /> {formatPercent(c.social.following)}</span>·
                    <span>{marketer ? `run by ${marketer.name}` : 'no marketer: the following is fading'}</span>
                  </div>
                ) : (
                  <span className="muted small">No account.</span>
                )}
              </article>
            );
          })}
        </>
      )}
    </Panel>
  );
}

/** What the Marketing manager proposes (0.25.0, #597): nothing starts or is paid until you accept. */
function Proposals({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const desked = employeesWithDesk(game);
  const open = game.campaignProposals.filter((p) => !p.declined && game.day < p.expiresOn);
  if (open.length === 0) return null;
  return (
    <div className="stack-sm">
      <h3>Proposals</h3>
      {open.map((p) => {
        const { input } = p;
        const team = input.team.map((id) => game.employees.find((e) => e.id === id)?.name ?? 'nobody');
        const forecast = campaignForecast(game, input, desked);
        const end = game.day + input.weeks * 7;
        const event = game.ownEvents.filter((e) => e.status === 'planned' && e.day >= game.day && e.day <= end).sort((a, b) => a.day - b.day)[0];
        return (
          <article className="deal-card" key={p.id}>
            <header>
              <h3>{input.name}</h3>
              <span className="muted small">lapses {formatDate(p.expiresOn)}</span>
            </header>
            <div className="row muted small">
              <span>{campaignTargetName(game, input.targetId)}</span>·<span>{CAMPAIGN_MEDIA[input.medium].name}</span>·<span>{formatMoney(weeklyCost(game, input.dailyBudget))} a day for {input.weeks} weeks, {formatMoney(weeklyCost(game, input.dailyBudget) * 7 * input.weeks)} in all</span>
            </div>
            <div className="row muted small">
              <span>{input.regions.map(regionName).join(', ')}</span>·<span>team: {team.join(', ')}</span>
            </div>
            <div className="row muted small">
              <span>Should bring +{formatCount(forecast.low)} to +{formatCount(forecast.high)} listeners in a slot</span>
            </div>
            {event && <Tag tone="warning">“{event.name}” is planned for {formatDate(event.day)}, within this campaign. An event takes its team from the free marketers.</Tag>}
            <div className="row">
              <button className="primary" onClick={() => run((s) => acceptProposal(s, p.id))}>Accept</button>
              <button className="link danger" onClick={() => run((s) => declineProposal(s, p.id))}>Decline</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

/** The Marketing manager proposes campaigns (0.25.0, #597; started them by himself in 0.24.0, #567), up to the budget a day that you set. */
function CampaignSwitch({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const waiting = automationWaiting(game, 'marketing');
  const { min, max, step } = MARKETING.dailyBudget;
  return (
    <div className="stack-sm">
      <label className="settings-row">
        <input type="checkbox" checked={game.automation.campaigns} onChange={(e) => run((s) => setAutomation(s, 'campaigns', e.target.checked))} />
        <span>
          Propose campaigns
          <span className="muted small">
            {' '}
            · your Marketing manager proposes a {AUTOMATION.campaignWeeks}-week campaign for the channel or show with the most listeners and the least promotion left, in the medium that should bring the most for the money, in all its regions, with the lowest grade who may lead it and free juniors to help. Nothing starts or is paid until you accept it; a proposal lapses after {AUTOMATION.proposalDays} days, and one you decline holds that target back for {AUTOMATION.declineDays / 7} weeks. He keeps {AUTOMATION.reserveDays} days of running costs in the bank.
            {waiting ? ` ${waiting}` : ''}
          </span>
        </span>
      </label>
      <label>
        Most he spends a day on one campaign: {formatMoney(game.automation.campaignBudget)}
        <input type="range" min={min} max={max} step={step} value={game.automation.campaignBudget} onChange={(e) => run((s) => setCampaignBudget(s, Number(e.target.value)))} />
      </label>
    </div>
  );
}

function NewCampaign({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  const [name, setName] = useState('');
  const [targetId, setTargetId] = useState(game.channels[0]?.id ?? '');
  const [medium, setMedium] = useState<CampaignMedium>('newspaperSmall');
  // Regions the player took off; a new target starts with all of its regions.
  const [off, setOff] = useState<RegionId[]>([]);
  const [team, setTeam] = useState<Id[]>([]);
  // A new campaign starts small: the smallest budget and a short run.
  const [dailyBudget, setDailyBudget] = useState<number>(MARKETING.dailyBudget.min);
  const [weeks, setWeeks] = useState<number>(4);

  const desked = employeesWithDesk(game);
  const marketers = game.employees.filter((e) => e.role === 'marketing');
  const free = freeMarketers(game, desked);
  const freeIds = new Set(free.map((e) => e.id));
  const reach = targetRegions(game, targetId);
  const regions = reach.filter((r) => !off.includes(r));
  const chosen = team.filter((id) => freeIds.has(id));
  const led = chosen.some((id) => mayLead(game.employees.find((e) => e.id === id)!, medium));
  const plan = { targetId, medium, regions, team: chosen, dailyBudget, weeks };
  const ready = !!name.trim() && !!targetId && regions.length > 0 && chosen.length > 0 && led && !mediumBlocker(game, medium, targetId);
  const forecast = ready ? campaignForecast(game, plan, desked) : null;
  const weeklyPrice = weeklyCost(game, dailyBudget) * 7;
  const toggle = <T,>(list: T[], item: T, on: boolean) => (on ? [...list.filter((x) => x !== item), item] : list.filter((x) => x !== item));

  return (
    <Panel title="New campaign" help="marketing" actions={<span className="muted small">{free.length} of {marketers.length} marketers free</span>}>
      <p className="muted small">
        A campaign makes a channel or show more appealing in the regions you choose while it runs; the effect fades slowly after it ends. Each
        marketer runs one campaign at a time.
      </p>
      {marketers.length === 0 ? (
        <Empty>Hire marketing staff on the Staff screen to run campaigns.</Empty>
      ) : (
        <form
          className="stack-sm"
          onSubmit={(e) => {
            e.preventDefault();
            run((s) => startCampaign(s, { name, targetId, medium, regions, team: chosen, dailyBudget, weeks }));
          }}
        >
          <label>
            Name
            <input type="text" value={name} maxLength={MARKETING.nameLength} placeholder="Campaign name" onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Promote
            <select value={targetId} onChange={(e) => { setTargetId(e.target.value); setOff([]); }}>
              <optgroup label="Channels">
                {game.channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
              <optgroup label="Shows">
                {game.shows.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </optgroup>
            </select>
          </label>
          <label>
            Medium
            <select value={medium} onChange={(e) => setMedium(e.target.value as CampaignMedium)}>
              {CAMPAIGN_MEDIUM_IDS.map((id) => {
                const reason = mediumBlocker(game, id, targetId);
                return <option key={id} value={id} disabled={!!reason}>{CAMPAIGN_MEDIA[id].name} ({CAMPAIGN_MEDIA[id].grade}){reason ? ` – ${reason}` : ''}</option>;
              })}
            </select>
          </label>
          <p className="muted small">{CAMPAIGN_MEDIA[medium].about} Needs a {CAMPAIGN_MEDIA[medium].grade} marketer or better, and reaches {CAMPAIGN_MEDIA[medium].leans.length >= AUDIENCES.length ? 'everyone' : CAMPAIGN_MEDIA[medium].leans.join(', ')} best. The result may stray ±{Math.round(CAMPAIGN_MEDIA[medium].spread * 100)}% from the forecast.</p>
          <fieldset className="wrap-row">
            <legend>Regions</legend>
            {reach.length === 0 && <span className="muted small">This target is not on the air anywhere yet.</span>}
            {reach.map((r) => (
              <label key={r} className="settings-row">
                <input type="checkbox" checked={!off.includes(r)} onChange={(e) => setOff(toggle(off, r, !e.target.checked))} />
                <span>{regionName(r)}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="wrap-row">
            <legend>Team (1 to {MARKETING.teamSize})</legend>
            {free.length === 0 && <span className="muted small">Every marketer is busy or has no desk.</span>}
            {free.map((e) => (
              <label key={e.id} className="settings-row">
                <input
                  type="checkbox"
                  checked={chosen.includes(e.id)}
                  disabled={!chosen.includes(e.id) && chosen.length >= MARKETING.teamSize}
                  onChange={(ev) => setTeam(toggle(chosen, e.id, ev.target.checked))}
                />
                <span>
                  {e.name} <Tag tone={mayLead(e, medium) ? undefined : 'warning'}>{e.seniority ? SENIORITY_NAMES[e.seniority] : 'Marketer'}</Tag>
                  <span className="muted small"> · skill {Math.round(e.skill)}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="row">
            <label>
              Budget a day: {formatMoney(dailyBudget)}
              <input type="range" min={MARKETING.dailyBudget.min} max={MARKETING.dailyBudget.max} step={MARKETING.dailyBudget.step} value={dailyBudget} onChange={(e) => setDailyBudget(Number(e.target.value))} />
            </label>
            <label>
              Runs {weeks} {weeks === 1 ? 'week' : 'weeks'}
              <input type="range" min={MARKETING.runtime.min} max={MARKETING.runtime.max} step={1} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} />
            </label>
          </div>
          <div className="preview">
            {forecast ? (
              <>
                <span className="stat">+{formatCount(forecast.low)} to +{formatCount(forecast.high)} listeners in a slot, on average</span>
                <div className="muted small">
                  Total cost {formatMoney(weeklyPrice * weeks)}, paid daily{hasPrinter(game) && ', 10% less for your printer'} · peaks in week {Math.min(weeks, MARKETING.peakWeek)}{weeks > MARKETING.peakWeek ? `, then wears out` : ''}
                </div>
              </>
            ) : chosen.length > 0 && !led ? (
              <Tag tone="warning">{CAMPAIGN_MEDIA[medium].name} needs a {CAMPAIGN_MEDIA[medium].grade} marketer or better on the team.</Tag>
            ) : (
              <span className="muted small">Name it and choose the regions and a team to see what it should bring.</span>
            )}
          </div>
          <button className="primary" type="submit" data-guide="start-campaign" disabled={!ready}>Start campaign</button>
        </form>
      )}
      <CampaignSwitch game={game} />
      <Proposals game={game} />
    </Panel>
  );
}

function CampaignRow({ game, campaignId }: { game: GameState; campaignId: string }) {
  const run = useGameStore((s) => s.run);
  const campaign = game.campaigns.find((c) => c.id === campaignId)!;
  const team = campaign.team.map((id) => game.employees.find((e) => e.id === id)?.name ?? 'nobody');
  const week = Math.min(campaign.weeks, campaignWeek(campaign.startDay, game.day));
  return (
    <article className="deal-card">
      <header>
        <h3>{campaign.name}</h3>
        <span className="muted small">week {week} of {campaign.weeks} · {campaign.endDay - game.day} days left</span>
      </header>
      <div className="row muted small">
        <span>{campaignTargetName(game, campaign.targetId)}</span>·<span>{CAMPAIGN_MEDIA[campaign.medium].name}</span>·<span>{formatMoney(weeklyCost(game, campaign.dailyBudget))} a day</span>
      </div>
      <div className="row muted small">
        <span>{campaign.regions.map(regionName).join(', ')}</span>·<span>team: {team.join(', ')}</span>
      </div>
      <div className="row muted small">
        <span>Should bring +{formatCount(campaign.expected.low)} to +{formatCount(campaign.expected.high)} listeners in a slot</span>
        {campaign.weeks > MARKETING.peakWeek && <span>·peaks in week {MARKETING.peakWeek}</span>}
      </div>
      <div className="row">
        <button className="link danger" onClick={() => run((s) => stopCampaign(s, campaign.id))} title={`It would have brought about ${formatCount(campaignOutcome(campaign))} listeners in a slot`}>Stop campaign</button>
      </div>
    </article>
  );
}

function PromotionTable({ game }: { game: GameState }) {
  const ids = Object.keys(game.promotion);
  return (
    <Panel title="Promotion now">
      {ids.length === 0 ? (
        <Empty>Nothing is being promoted.</Empty>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Channel or show, and region</th>
                {AUDIENCES.map((a) => <th key={a.id} scope="col" className="num">{a.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {ids.flatMap((id) => {
                const regions = Object.keys(game.promotion[id] ?? {}) as RegionId[];
                return regions.map((region, i) => (
                  <tr key={`${id}-${region}`}>
                    <th scope="row">{i === 0 ? <>{campaignTargetName(game, id)} · </> : <span className="muted">↳ </span>}{regionName(region)}</th>
                    {AUDIENCES.map((a) => {
                      const level = game.promotion[id]?.[region]?.[a.id] ?? 0;
                      return <td key={a.id} className="num">{level > 0.005 ? `+${formatPercent(level)}` : '–'}</td>;
                    })}
                  </tr>
                ));
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">
        Extra appeal from marketing, per region and audience. A show gets its own promotion plus its channel’s, up to{' '}
        <Tag>+{formatPercent(MARKETING.maxPromotion)}</Tag>.
      </p>
    </Panel>
  );
}
