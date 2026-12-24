import { useState } from 'react';
import { CAMPAIGN_MEDIA, CAMPAIGN_MEDIUM_IDS, MARKETING, OWN_EVENT_LIMITS, type CampaignMedium } from '../../config/balance';
import { formatDate } from '../../sim/calendar';
import { AUDIENCES, REGIONS, type RegionId } from '../../config/world';
import { startCampaign, targetRegions } from '../../sim/actions';
import { campaignForecast, freeMarketers, mediumBlocker, reservedMarketers } from '../../sim/marketing';
import { hasPrinter, weeklyCost } from '../../sim/economy';
import { mayLead, SENIORITY_NAMES } from '../../sim/grades';
import { employeesWithDesk } from '../../sim/office';
import type { Id } from '../../sim/state';
import { Empty, Panel, Tag } from '../components';
import { formatCount, formatMoney } from '../format';
import { useGame, useGameStore } from '../store';
import type { ScreenProps } from '../App';

const regionName = (id: RegionId) => REGIONS.find((r) => r.id === id)?.name ?? id;

/** The form for a campaign, in a window of its own (0.26.0, #792). It closes once a campaign has started. */
export function NewCampaignScreen({ onClose }: ScreenProps) {
  const game = useGame();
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
  // Someone chosen for a planned event takes no campaign that runs into its last weeks (#793).
  const reserved = reservedMarketers(game, game.day + weeks * 7 - 1);
  const chosen = team.filter((id) => freeIds.has(id) && !reserved.has(id));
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
            const before = useGameStore.getState().game?.campaigns.length ?? 0;
            run((s) => startCampaign(s, { name, targetId, medium, regions, team: chosen, dailyBudget, weeks }));
            // A refused start leaves the form filled in.
            if ((useGameStore.getState().game?.campaigns.length ?? 0) > before) onClose();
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
                  disabled={reserved.has(e.id) || (!chosen.includes(e.id) && chosen.length >= MARKETING.teamSize)}
                  onChange={(ev) => setTeam(toggle(chosen, e.id, ev.target.checked))}
                />
                <span>
                  {e.name} <Tag tone={mayLead(e, medium) ? undefined : 'warning'}>{e.seniority ? SENIORITY_NAMES[e.seniority] : 'Marketer'}</Tag>
                  <span className="muted small"> · skill {Math.round(e.skill)}</span>
                  {reserved.has(e.id) && <span className="muted small"> · on the team of “{reserved.get(e.id)!.name}” from {formatDate(reserved.get(e.id)!.day - OWN_EVENT_LIMITS.teamDays)}</span>}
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
    </Panel>
  );
}
