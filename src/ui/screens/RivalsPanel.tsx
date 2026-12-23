// The Competition panel (moved here from On air in 0.26.0, #787): the rivals, and buying a rival's licence or the whole rival.

import { useState } from 'react';
import { TAKEOVER, WHOLE_TAKEOVER, MAX_PLAYER_CHANNELS } from '../../config/balance';
import { PERSONALITIES } from '../../config/rivals';
import { REGIONS, getRegion, type RegionId } from '../../config/world';
import { takeOverLicense, takeOverRival } from '../../sim/actions';
import { licenseRise, playerLicenseMonthly, startReputation } from '../../sim/licenses';
import { moveNote, rivalPurse, rivalStance, rivalValue, rivalryWaits, shareAgainst } from '../../sim/rivals';
import type { GameState, Rival, RivalChannel } from '../../sim/state';
import { findRivalChannel, isPublic, takeoverBlocker, takeoverChannels, takeoverPremium, takeoverPrice, takeoverTerms, wholeTakeoverBlocker, wholeTakeoverPrice, wholeTakeoverTerms } from '../../sim/takeovers';
import { isUnlocked } from '../../sim/unlocks';
import { LogoBadge, Meter, Panel, Tag } from '../components';
import { formatMoney, formatPercent } from '../format';
import { useGameStore } from '../store';

const STANCE_WORDS = { ignores: 'Ignores you', watches: 'Watches you', fights: 'Fights you' } as const;
const STANCE_TONES = { ignores: undefined, watches: 'warning', fights: 'danger' } as const;
const PURSE_WORDS = { short: 'Short of money', comfortable: 'Comfortable', flush: 'Flush' } as const;

/** How a rival regards you, how much it has to spend, and what it is worth. */
function RivalRegard({ game, rival }: { game: GameState; rival: Rival }) {
  const stance = rivalStance(rival);
  const waits = rivalryWaits(game);
  const share = shareAgainst(game, rival);
  return (
    <>
      <Tag tone={STANCE_TONES[stance]}>{STANCE_WORDS[stance]}{waits ? ` ${waits}` : ''}</Tag>
      {!waits && share > 0 && <span className="muted small">you have {Math.round(share * 100)}% of the listeners you share</span>}
      <Tag>{PURSE_WORDS[rivalPurse(rival)]}</Tag>
      <span className="muted small">
        Worth {formatMoney(rivalValue(game, rival))}
        {rival.personality === 'highbrow' ? ', not for sale' : ''}
      </span>
    </>
  );
}

/** The card for buying a rival channel's licence in one region (#476): the price and what comes with it, and the channel that takes it. */
function TakeoverCard({ game, rival, channel, regionId, onDone }: { game: GameState; rival: Rival; channel: RivalChannel; regionId: RegionId; onDone: () => void }) {
  const run = useGameStore((s) => s.run);
  const channels = takeoverChannels(game, channel, regionId);
  const [chosen, setChosen] = useState('');
  const channelId = channels.some((c) => c.id === chosen) ? chosen : (channels[0]?.id ?? '');
  const { price } = takeoverTerms(game, rival, channel, regionId);
  const fee = playerLicenseMonthly(game, channel.medium, regionId, 1);
  const blocker = takeoverBlocker(game, channel.id, regionId, channelId || undefined);
  const reputation = Math.max(startReputation(game, regionId), TAKEOVER.reputation * (channel.reputation[regionId] ?? 0));
  const rise = channel.medium === 'radio' ? licenseRise(game, 1) / licenseRise(game, 0) - 1 : 0;
  return (
    <article className="deal-card">
      <header>
        <h3>Buy {channel.name}’s licence · {getRegion(regionId).name}</h3>
        <button className="link" onClick={onDone}>Close</button>
      </header>
      <div className="row muted small">
        <span>{formatMoney(price)}</span>·<span>{takeoverPremium(rival).toFixed(1)}× its value, for its rivalry and money</span>·
        <span>{formatMoney(fee)}/month in fees{rise > 0 ? `, and your radio fees rise by ${formatPercent(rise)}` : ''}</span>
      </div>
      <p className="muted small">
        You start with {Math.round(reputation * 100)} reputation there and {Math.round(TAKEOVER.listeners * 100)}% of its people at first. {rival.name} keeps the money.
      </p>
      {channels.length === 0 ? (
        <span className="muted small">{blocker}</span>
      ) : (
        <form
          className="row bid-form"
          onSubmit={(e) => {
            e.preventDefault();
            run((s) => takeOverLicense(s, channel.id, regionId, channelId));
            onDone();
          }}
        >
          <label>
            Channel
            <select value={channelId} onChange={(e) => setChosen(e.target.value)}>
              {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <button className="primary" type="submit" disabled={blocker !== null} title={blocker ?? undefined}>Buy</button>
          {blocker && <span className="muted small">{blocker}</span>}
        </form>
      )}
    </article>
  );
}

/** The card for buying a whole rival (#477): which channels to keep, the hosts who join, and what you pay and get back. */
function WholeTakeoverCard({ game, rival, onDone }: { game: GameState; rival: Rival; onDone: () => void }) {
  const run = useGameStore((s) => s.run);
  const room = Math.max(0, MAX_PLAYER_CHANNELS - game.channels.length);
  // Kept by default while there is room, the first channels first.
  const [closed, setClosed] = useState<string[] | null>(null);
  const keep = rival.channels.filter((c, i) => (closed ? !closed.includes(c.id) : i < room)).map((c) => c.id);
  const toggle = (id: string) => setClosed(rival.channels.filter((c) => (keep.includes(c.id) ? c.id === id : c.id !== id)).map((c) => c.id));
  const terms = wholeTakeoverTerms(game, rival, keep);
  const blocker = wholeTakeoverBlocker(game, rival.id, keep);
  const gain = terms.revenue - terms.fees - terms.salaries;
  return (
    <article className="deal-card">
      <header>
        <h3>Buy {rival.name} outright</h3>
        <button className="link" onClick={onDone}>Close</button>
      </header>
      <div className="row muted small">
        <span>You pay {formatMoney(terms.price)}</span>·<span>and get its {formatMoney(terms.money)} back</span>·
        <span>{takeoverPremium(rival).toFixed(1)}× + {WHOLE_TAKEOVER.extraPremium} its value</span>
      </div>
      <div className="column">
        {rival.channels.map((c) => (
          <label key={c.id} className="row small">
            <input type="checkbox" checked={keep.includes(c.id)} onChange={() => toggle(c.id)} />
            {keep.includes(c.id) ? 'Keep' : 'Close'} {c.name}{c.medium === 'tv' ? ' (TV)' : ''}, {c.regionIds.length} region{c.regionIds.length === 1 ? '' : 's'}
          </label>
        ))}
      </div>
      <p className="muted small">
        A closed channel’s licences go free. A kept one comes with its shows and hosts, but without studios or crews: give it some before it airs.
        Kept channels earn about {formatMoney(terms.revenue)} a year and cost {formatMoney(terms.fees)} a year in licence fees (your radio fees rise); the hosts cost {formatMoney(terms.salaries)} a year. That is {gain >= 0 ? '' : '−'}{formatMoney(Math.abs(gain))} a year.
      </p>
      <div className="small">
        <strong>Hosts who join:</strong>{' '}
        {terms.hosts.length === 0 ? 'none' : terms.hosts.map((h) => `${h.name} (fame ${Math.round(h.fame)}, ${formatMoney(h.salary)}/month)`).join(', ')}
      </div>
      <div className="row bid-form">
        <button className="primary" disabled={blocker !== null} title={blocker ?? undefined} onClick={() => { run((s) => takeOverRival(s, rival.id, keep)); onDone(); }}>
          Buy {rival.name}
        </button>
        {blocker && <span className="muted small">{blocker}</span>}
      </div>
    </article>
  );
}

export function RivalsPanel({ game }: { game: GameState }) {
  const regionName = (id: string) => REGIONS.find((r) => r.id === id)?.name ?? id;
  const open = isUnlocked(game, 'takeovers');
  const wholeOpen = isUnlocked(game, 'wholeTakeover');
  const [buying, setBuying] = useState<{ channelId: string; regionId: RegionId } | null>(null);
  const [buyingRival, setBuyingRival] = useState<string | null>(null);
  const card = buying && findRivalChannel(game, buying.channelId);
  const wholeCard = game.rivals.find((r) => r.id === buyingRival);
  return (
    <Panel title="Competition" help="rivals">
      {card && buying && <TakeoverCard game={game} rival={card.rival} channel={card.channel} regionId={buying.regionId} onDone={() => setBuying(null)} />}
      {wholeCard && <WholeTakeoverCard game={game} rival={wholeCard} onDone={() => setBuyingRival(null)} />}
      {game.rivals.map((rival) => (
        <div key={rival.id} className="rival-block">
          <div className="rival-head">
            <strong>{rival.name}</strong> <Tag>{PERSONALITIES[rival.personality].label}</Tag>
            {wholeOpen && !isPublic(rival) && <button className="link" onClick={() => setBuyingRival(rival.id)}>Buy outright {formatMoney(wholeTakeoverPrice(game, rival))}</button>}
          </div>
          <div className="rival-head">
            <RivalRegard game={game} rival={rival} />
          </div>
          {moveNote(rival, false, game.day) && <div className="muted small">{moveNote(rival, false, game.day)}</div>}
          {rival.channels.map((rc) => {
            const reps = Object.values(rc.reputation);
            const avg = reps.reduce((a, b) => a + (b ?? 0), 0) / Math.max(1, reps.length);
            return (
              <div key={rc.id} className="rival">
                <LogoBadge logo={rc.logo} size={28} />
                <div>
                  <div>
                    {rc.name} {rc.medium === 'tv' && <Tag>TV</Tag>}
                  </div>
                  <div className="muted small">
                    {rc.regionIds.map((r, i) => {
                      const blocker = open ? takeoverBlocker(game, rc.id, r) : 'locked';
                      // A licence that can be bought gets a link, even when the money is short (the card says so); the rest give their reason.
                      const buyable = blocker === null || blocker.startsWith('Not enough money');
                      return (
                        <span key={r}>
                          {i > 0 && ', '}
                          {regionName(r)}
                          {buyable ? (
                            <>
                              {' '}
                              <button className="link" onClick={() => setBuying({ channelId: rc.id, regionId: r })}>Buy {formatMoney(takeoverPrice(game, rival, rc, r))}</button>
                            </>
                          ) : (
                            open && blocker.includes('last region') && <span title={blocker}> (last region)</span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <span className="stat">
                  <Meter value={avg} tone="green" label={`Reputation ${Math.round(avg * 100)}`} /> {Math.round(avg * 100)}
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </Panel>
  );
}
