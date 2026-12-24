import { AUDIENCES, REGIONS, type RegionId } from '../../config/world';
import { AUTOMATION, CAMPAIGN_MEDIA, MARKETING, SOCIAL } from '../../config/balance';
import { acceptProposal, closeSocialAccount, declineProposal, openSocialAccount, setAutomation, setCampaignBudget, stopCampaign } from '../../sim/actions';
import { automationWaiting } from '../../sim/automation';
import { campaignForecast, campaignOutcome, campaignTargetName, campaignWeek, freeMarketers } from '../../sim/marketing';
import { formatDate } from '../../sim/calendar';
import { weeklyCost } from '../../sim/economy';
import { employeesWithDesk } from '../../sim/office';
import type { GameState } from '../../sim/state';
import { Empty, Meter, Panel, Tag } from '../components';
import { Icon } from '../Icon';
import { formatCount, formatMoney, formatPercent } from '../format';
import { MARKETING_TABS, marketingDots, marketingTabLock, openMarketingTab, openProposals, useMarketingTab } from '../marketingTabs';
import { useGame, useGameStore } from '../store';
import type { ScreenProps } from '../App';

const regionName = (id: RegionId) => REGIONS.find((r) => r.id === id)?.name ?? id;

/** Four tabs (0.26.0, #792): the campaigns running, what the manager proposes, the promotion now and the social accounts. */
export function MarketingScreen({ onGo }: ScreenProps) {
  const game = useGame();
  const notify = useGameStore((s) => s.notify);
  const picked = openMarketingTab(useMarketingTab((s) => s.tab));
  const setTab = useMarketingTab((s) => s.setTab);
  // A tab that is not open yet falls back to Running.
  const tab = marketingTabLock(game, picked) ? 'running' : picked;
  const dots = marketingDots(game);

  return (
    <div className="stack">
      <div className="segmented top-tabs" role="tablist" aria-label="Marketing window">
        {MARKETING_TABS.map((t) => {
          const lock = marketingTabLock(game, t.id);
          return lock ? (
            <button key={t.id} role="tab" data-guide={`marketing-tab-${t.id}`} aria-selected={false} aria-disabled="true" className="locked" data-sound="denied" title={lock} onClick={() => notify(lock)}>
              <Icon name="locked" size={13} /> {t.label}
            </button>
          ) : (
            <button key={t.id} role="tab" data-guide={`marketing-tab-${t.id}`} aria-selected={t.id === tab} className={t.id === tab ? 'active' : undefined} onClick={() => setTab(t.id)}>
              {t.label}
              {dots[t.id] && <span className="dot" role="img" aria-label={t.dot} />}
            </button>
          );
        })}
      </div>
      {tab === 'running' && <RunningCampaigns game={game} onGo={onGo} />}
      {tab === 'proposed' && (
        <Panel title="Proposed campaigns" help="marketing">
          <CampaignSwitch game={game} />
          {openProposals(game).length === 0 && <Empty>No proposals waiting.</Empty>}
          <Proposals game={game} />
        </Panel>
      )}
      {tab === 'promotion' && <PromotionTable game={game} />}
      {tab === 'social' && <SocialPanel game={game} />}
    </div>
  );
}

function RunningCampaigns({ game, onGo }: { game: GameState; onGo: ScreenProps['onGo'] }) {
  const marketers = game.employees.filter((e) => e.role === 'marketing');
  const free = freeMarketers(game, employeesWithDesk(game));
  return (
    <Panel title="Running campaigns" help="marketing" actions={<span className="muted small">{free.length} of {marketers.length} marketers free</span>}>
      <div className="row">
        <button className="primary" data-guide="new-campaign" disabled={marketers.length === 0} onClick={() => onGo('newCampaign')}>New campaign</button>
      </div>
      {marketers.length === 0 && <Empty>Hire marketing staff on the Staff screen to run campaigns.</Empty>}
      {game.campaigns.length === 0 ? (
        <Empty>No campaigns running.</Empty>
      ) : (
        game.campaigns.map((c) => <CampaignRow key={c.id} game={game} campaignId={c.id} />)
      )}
    </Panel>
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
