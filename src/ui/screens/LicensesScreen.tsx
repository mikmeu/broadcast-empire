import { REGION_ARTICLES } from '../../wiki/articles';
import { useState } from 'react';
import { AUDIENCES, getRegion, type Medium, type RegionId } from '../../config/world';
import { buyLicense, dropLicense, setAutomation, upgradeTransmitter } from '../../sim/actions';
import { channelAutomationWaiting } from '../../sim/automation';
import { ADS, AUTOMATION, LICENSE_RAMP, LICENSE_RISE, REGULATOR, RENEWAL } from '../../config/balance';
import { AD_LAW_DAY, adLimit } from '../../sim/adMinutes';
import { formatDate } from '../../sim/calendar';
import { holderAdvantage, recordOf } from '../../sim/regulator';
import { barredUntil, freeLicenses, MEDIUM_NAMES, nextTvLicenseYear, playerLicenseCost, playerLicenseMonthly, playerLicensePrice } from '../../sim/licenses';
import { rivalNameOf } from '../../sim/takeovers';
import { ownsTech } from '../../sim/tech';
import { transmitterBlocker, transmitterPrice, transmitterTech, transmitterTier } from '../../sim/transmitters';
import { isUnlocked, lockedReason, regionOpen, tvLicenseBlocker } from '../../sim/unlocks';
import { Icon } from '../Icon';
import type { GameState, License } from '../../sim/state';
import { population, regionShare } from '../../sim/world';
import { Empty, LogoBadge, Meter, Panel, Tag } from '../components';
import { EtheriaMap, type RegionTone } from '../EtheriaMap';
import { confirmThen } from '../ConfirmDialog';
import { formatCompact, formatCount, formatMoney, formatPercent } from '../format';
import { useGame, useGameStore } from '../store';
import { AuctionsPanel } from './ChannelScreen';
import { RivalsPanel } from './RivalsPanel';

/** Who broadcasts in a region in one medium. */
function holders(game: GameState, medium: Medium, regionId: RegionId) {
  const yours = game.licenses
    .filter((l) => l.medium === medium && l.regionId === regionId)
    .map((license) => ({ license, channel: game.channels.find((c) => c.id === license.channelId)! }))
    .filter((x) => x.channel !== undefined);
  const rivals = game.rivals.flatMap((rival) =>
    rival.channels.filter((c) => c.medium === medium && c.regionIds.includes(regionId)).map((channel) => ({ rival, channel })),
  );
  const auctions = game.auctions.filter((a) => a.medium === medium && a.regionId === regionId).length;
  return { yours, rivals, free: freeLicenses(game, medium, regionId), auctions };
}

export function LicensesScreen() {
  const game = useGame();
  const [medium, setMedium] = useState<Medium>('radio');
  const [regionId, setRegionId] = useState<RegionId>(game.headquarters);

  return (
    <div className="stack">
      <div className="map-layout">
        <Panel
          title="Etheria"
          help="etheria"
          actions={
            <span className="segmented" role="tablist" aria-label="Medium">
              {(['radio', 'tv'] as const).map((m) => (
                <button key={m} role="tab" aria-selected={m === medium} className={m === medium ? 'active' : undefined} onClick={() => setMedium(m)}>
                  {m === 'tv' ? 'TV' : 'Radio'}
                </button>
              ))}
            </span>
          }
        >
          <EtheriaMap
            selected={regionId}
            onSelect={setRegionId}
            tone={(id): RegionTone => {
              const h = holders(game, medium, id);
              if (h.yours.length > 0) return 'live';
              if (!regionOpen(game, id)) return 'locked';
              return h.free > 0 ? 'free' : 'plain';
            }}
            caption={(id) => {
              const h = holders(game, medium, id);
              return `${id === game.headquarters ? 'HQ · ' : ''}you ${h.yours.length} · rivals ${h.rivals.length} · free ${h.free}${h.auctions > 0 ? ` · auction ${h.auctions}` : ''}`;
            }}
          />
          <p className="map-legend muted small">
            <span><i className="map-swatch live" /> Live</span>
            <span><i className="map-swatch free" /> Licenses free</span>
            <span><i className="map-swatch locked" /> Not open yet</span>
          </p>
          <p className="muted small">
            {medium === 'tv' ? 'TV' : 'Radio'} licenses per region: yours, rivals’ and the ones still free. Click a region for its
            people and its broadcasters.
          </p>
        </Panel>
        <RegionPanel key={regionId} game={game} medium={medium} regionId={regionId} />
      </div>
      <LicenseSwitch game={game} />
      <AuctionsPanel game={game} />
      <RivalsPanel game={game} />
      <RegulatorPanel game={game} />
    </div>
  );
}

/** A channel manager defends the licences of their channel in a renewal round (0.25.0, #679). Only once you have a channel manager to switch it for. */
function LicenseSwitch({ game }: { game: GameState }) {
  const run = useGameStore((s) => s.run);
  if (!game.employees.some((e) => e.role === 'channelManager')) return null;
  const waiting = channelAutomationWaiting(game, game.channels);
  return (
    <label className="settings-row">
      <input type="checkbox" checked={game.automation.licenses} onChange={(e) => run((s) => setAutomation(s, 'licenses', e.target.checked))} />
      <span>
        Renew licenses by themselves
        <span className="muted small">
          {' '}
          · when a rival wants one of your licenses, its channel manager bids the most that no rival can beat. That costs more than the reserve. Not if it would leave less than {AUTOMATION.reserveDays} days of running costs in the bank.
          {waiting ? ` ${waiting}` : ''}
        </span>
      </span>
    </label>
  );
}

/** The broadcasting authority (0.19.0): its rules, each license's record this term, and the complaints about your channels. */
function RegulatorPanel({ game }: { game: GameState }) {
  const complaints = [...game.complaints].sort((a, b) => b.filedOn - a.filedOn);
  return (
    <Panel title="The broadcasting authority" help="broadcasting-authority">
      <ul className="small">
        <li>A film for adults airs only in the late-night slot.</li>
        <li>A channel airs {REGULATOR.teleshoppingSlots} slot of teleshopping a day at most.</li>
        <li>Every paid vote is counted.</li>
        <li>Ad breaks stay within {adLimit(game.day)} minutes an hour{game.day < AD_LAW_DAY ? ` (${ADS.lawLimit} from ${formatDate(AD_LAW_DAY)})` : ''}.</li>
      </ul>
      <p className="muted small">
        A complaint is decided {REGULATOR.decideDays} days after it comes in. If it is upheld, you pay the fine ({formatMoney(REGULATOR.fine.min)} or {REGULATOR.fine.adDays} days of the channel’s ad income, double for a repeat within a year) and the license’s
        record shows it: each upheld complaint takes {formatPercent(REGULATOR.upheldCut)} off your advantage at the renewal. A lawyer at a desk makes a complaint less likely to be upheld.
      </p>
      {game.licenses.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">License</th>
                <th scope="col">Upheld this term</th>
                <th scope="col">Advantage at renewal</th>
              </tr>
            </thead>
            <tbody>
              {game.licenses.map((license) => {
                const channel = game.channels.find((c) => c.id === license.channelId);
                return (
                  <tr key={license.id}>
                    <th scope="row">
                      {channel?.name ?? 'Channel'} in {getRegion(license.regionId).name}
                    </th>
                    <RecordCells license={license} />
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {complaints.length === 0 ? (
        <Empty>No complaints about your channels.</Empty>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Complaint</th>
                <th scope="col">Fine</th>
                <th scope="col">Decided</th>
                <th scope="col">Outcome</th>
              </tr>
            </thead>
            <tbody>
              {complaints.map((complaint) => (
                <tr key={complaint.id}>
                  <th scope="row">{complaint.text}</th>
                  <td className="num">{formatMoney(complaint.fine)}</td>
                  <td>{formatDate(complaint.decideOn)}</td>
                  <td>{complaint.upheld === null ? 'Open' : complaint.upheld ? 'Upheld' : 'Thrown out'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/** The two cells of a licence's record this term: the complaints upheld and the advantage at renewal. A channel's own page shows them too (0.25.0, #733). */
export function RecordCells({ license }: { license: License }) {
  return (
    <>
      <td className="num">{recordOf(license).upheld}</td>
      <td className="num">{formatPercent(holderAdvantage(license))}</td>
    </>
  );
}

/** A licence's transmitter (0.23.0, #478): its tier, and the button for the next step, or what is missing for it. */
export function TransmitterRow({ game, license }: { game: GameState; license: License }) {
  const run = useGameStore((s) => s.run);
  const tier = transmitterTier(license);
  if (tier >= 3) return <span className="transmitter-row muted small">Transmitter tier 3: the strongest there is.</span>;
  const next = (tier + 1) as 1 | 2 | 3;
  const tech = transmitterTech(next);
  const blocker = transmitterBlocker(game, license.id);
  return (
    <span className="transmitter-row small">
      <span className="muted">Transmitter tier {tier}</span>{' '}
      {ownsTech(game, tech.id) ? (
        <button className="link" disabled={blocker !== null} title={blocker ?? undefined} onClick={() => run((s) => upgradeTransmitter(s, license.id))}>
          Tier {next} · {formatMoney(transmitterPrice(game, license))}
        </button>
      ) : (
        <span className="muted" title={`Research ${tech.name} to open tier ${next}.`}>{tech.name} opens tier {next}</span>
      )}
    </span>
  );
}

function RegionPanel({ game, medium, regionId }: { game: GameState; medium: Medium; regionId: RegionId }) {
  const run = useGameStore((s) => s.run);
  const region = getRegion(regionId);
  const { yours, rivals, free, auctions } = holders(game, medium, regionId);
  const candidates = game.channels.filter((c) => c.medium === medium && !yours.some((y) => y.channel.id === c.id));
  const price = playerLicensePrice(game, medium, regionId);
  const gift = playerLicenseCost(game, medium, regionId) === 0;
  const name = MEDIUM_NAMES[medium];
  const barred = barredUntil(game, medium, regionId);
  const nextYear = nextTvLicenseYear(regionId, game.day);

  return (
    <Panel title={region.name} help={REGION_ARTICLES[regionId]} actions={<span className="muted">{formatCompact(population(regionId, game.day))} people</span>}>
      {regionId === game.headquarters && (
        <p className="small">
          <Tag>Your headquarters</Tag> People here know {game.companyName}: a channel that starts here begins with some reputation.
        </p>
      )}
      <div className="tags">
        {region.mainAudiences.map((id) => <Tag key={id} tone="good">{AUDIENCES.find((a) => a.id === id)!.name}</Tag>)}
      </div>
      <div className="quality-grid">
        {AUDIENCES.map((a) => {
          const share = regionShare(regionId, a.id, game.day);
          return [
            <span key={`${a.id}-name`} className={region.mainAudiences.includes(a.id) ? undefined : 'muted'}>{a.name}</span>,
            <Meter key={`${a.id}-bar`} value={share / 0.4} tone={region.mainAudiences.includes(a.id) ? 'accent' : 'green'} label={`${a.name} ${formatPercent(share)}`} />,
            <span key={`${a.id}-value`} className="muted">{formatPercent(share)}</span>,
          ];
        })}
      </div>
      <p className="muted small">The three tagged audiences are this region’s main ones: twice as common here as in a region where they aren’t.</p>

      <h3>{medium === 'tv' ? 'TV' : 'Radio'} licenses</h3>
      {gift && (
        <p className="small">
          <strong>{game.freeLicences} {game.freeLicences === 1 ? 'license' : 'licenses'} at no cost</strong> left, from a dilemma. The monthly fee is still paid.
        </p>
      )}
      <p className="muted small">
        {free} free at {gift ? `no cost (list price ${formatMoney(price)})` : formatMoney(price)} plus {formatMoney(playerLicenseMonthly(game, medium, regionId, 1))} a month
        {auctions > 0 && ` · ${auctions} being auctioned`}
      </p>
      {medium === 'radio' && (
        <p className="muted small">
          Each radio license you hold makes the next one dearer (+{formatPercent(LICENSE_RISE.price)} of the list price) and raises your radio fees by {formatPercent(LICENSE_RISE.monthly)}, up to {formatPercent(LICENSE_RISE.maxMonthly - 1)}. A new license brings its listeners over {LICENSE_RAMP.days} days.
        </p>
      )}
      {medium === 'tv' && free === 0 && (
        <p className="muted small">
          {nextYear
            ? `No TV license is free here. The next is issued in ${nextYear} and auctioned for a week.`
            : 'All TV licenses here are issued; one only comes free when its holder gives it up or loses it at renewal.'}
        </p>
      )}
      {yours.map(({ license, channel }) => (
        <div key={license.id} className="license-row">
          <LogoBadge logo={channel.logo} size={24} />
          <span>
            <strong>{channel.name}</strong> <Tag tone="good">yours</Tag>
            <span className="muted small"> · until {formatDate(license.expiresOn).slice(4)}</span>
            {license.takenOver && <span className="muted small"> · taken over from {rivalNameOf(game, license.takenOver.from) ?? 'a rival'}</span>}
          </span>
          <button
            className="link danger"
            onClick={() =>
              confirmThen(
                {
                  title: `Stop broadcasting ${channel.name} in ${region.name}?`,
                  text: `The license is given back without a refund${license.transmitter ? ', and its transmitter goes with it' : ''}, and you can’t buy another ${name} license there for ${RENEWAL.barYears} years.`,
                  confirm: 'Drop it',
                  danger: true,
                },
                () => run((s) => dropLicense(s, license.id)),
              )
            }
          >
            Drop
          </button>
          {isUnlocked(game, 'transmitters') && <TransmitterRow game={game} license={license} />}
        </div>
      ))}
      {rivals.map(({ rival, channel }) => (
        <div key={channel.id} className="license-row">
          <LogoBadge logo={channel.logo} size={24} />
          <span>
            {channel.name} <span className="muted small">· {rival.name} · until {formatDate(channel.licenseExpiry[regionId] ?? game.day).slice(4)}</span>
          </span>
          <span className="muted small">{formatCount(Math.round((channel.reputation[regionId] ?? 0) * 100))} rep</span>
        </div>
      ))}
      {yours.length + rivals.length === 0 && <Empty>Nobody broadcasts {name} here yet.</Empty>}
      <p className="muted small">
        Every license runs for {RENEWAL.termYears} years and then goes to a renewal round, where you can bid for a rival’s.
      </p>
      {barred !== undefined && <Tag tone="warning">You can’t buy a {name} license here until {formatDate(barred).slice(4)}</Tag>}

      {!regionOpen(game, regionId) ? (
        <p className="muted small" title={lockedReason('regions')}>
          <Icon name="locked" size={13} /> Not yet. {lockedReason('regions')}
        </p>
      ) : candidates.length === 0 ? (
        <p className="muted small">{game.channels.some((c) => c.medium === medium) ? `All your ${name} channels broadcast here.` : `Start a ${name} channel in On air, under Channels, to buy a license here.`}</p>
      ) : (
        <>
          <div className="row">
            {candidates.map((c) => (
              <button key={c.id} className="primary" disabled={free === 0 || barred !== undefined || (medium === 'tv' && tvLicenseBlocker(game, c.id) !== null)} onClick={() => run((s) => buyLicense(s, c.id, regionId))}>
                {free === 0 ? `No free license for ${c.name}` : `Buy for ${c.name} · ${gift ? 'no cost' : formatMoney(price)}`}
              </button>
            ))}
          </div>
          {medium === 'tv' && (free > 0 || auctions > 0) && [...new Set(candidates.map((c) => tvLicenseBlocker(game, c.id)).filter((b): b is string => b !== null))].map((blocker) => (
            <p key={blocker} className="muted small" title={blocker}>
              <Icon name="locked" size={13} /> {blocker}
            </p>
          ))}
        </>
      )}
    </Panel>
  );
}
