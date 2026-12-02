// The token radar's model, version radar-2: one snapshot of the protocol universe in, one ranked
// board out.
//
// The board ranks every rankable pre-token protocol in the snapshot: a protocol is pre-token when
// its record carries no token (no market cap, no CoinGecko id, no symbol), and rankable when it is
// not a product of a token that already trades — the same exclusions the house's watchlist rule
// states (no CEX, no Bridge / Canonical Bridge / Liquid Staking / Liquid Restaking / Restaked BTC
// category, no versioned name, no wrapped / staked / staking name, no exchange-prefixed name). The
// watchlist is the floor: all 40 of its slugs are always on the board. Protocols whose token
// already trades are never ranked; the dashboard sets them aside as the live peer set, because
// they are the model's measuring stick:
//
//   peer multiple   For each category, the median market-cap / TVL of the live-token protocols in
//                   it — what the market actually pays for a dollar of TVL in that line of work —
//                   shrunk toward the global median by the peer count (PEER_SHRINKAGE) and clipped
//                   to [MULTIPLE_FLOOR, MULTIPLE_CAP]. A category with no live peers gets the
//                   global median itself.
//   implied value   tvl_usd x peer multiple x growth multiplier x maturity multiplier, where
//     growth        = 1 + clamp(change_7d, -50, 100) / 100 x 0.35 (a week of TVL momentum moves
//                     the value, but one week never makes or breaks a protocol), and
//     maturity      = 0.70 + 0.50 x min(age_days, 1460) / 1460 (a protocol that has run longer at
//                     scale with no token has the more proven record; unknown age counts 365).
//
// No protocol name is ever special-cased: the same function scores every row, and every figure in
// it comes from the snapshot's own fields.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  peer_shrinkage: number;
  multiple_floor: number;
  multiple_cap: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.35,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.7,
  maturity_range: 0.5,
  maturity_days: 1460,
  unknown_age_days: 365,
  peer_shrinkage: 4,
  multiple_floor: 0.05,
  multiple_cap: 2.5,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 36;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  on_watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    peer_multiple: number;
    peer_count: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's view of one row: the board row itself, farm plan included. */
export interface RadarRow extends BoardRow {}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number | null;
}

/** One category's peer evidence: how many live peers, and the multiples they support. */
export interface CategoryStat {
  category: string;
  peers: number;
  median_multiple: number;
  blended_multiple: number;
}

/** Everything the dashboard needs: the board, the live set, the peer evidence, the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_multiple: number;
  categories: CategoryStat[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  scanned_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The peer evidence the model derives from the snapshot's live-token protocols. */
export interface PeerEvidence {
  globalMultiple: number;
  byCategory: Map<string, CategoryStat>;
}

/**
 * For every category, the median market-cap / TVL of its live-token protocols, shrunk toward the
 * global median by peer count and clipped. Categories are keyed by name; a null category is
 * grouped under 'Uncategorised'.
 */
export function peerEvidence(snapshot: Snapshot, model: ModelConstants = MODEL): PeerEvidence {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (isPreToken(p) || p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const key = p.category ?? 'Uncategorised';
    const ratio = p.mcap_usd / p.tvl_usd;
    const list = ratios.get(key);
    if (list === undefined) ratios.set(key, [ratio]);
    else list.push(ratio);
    all.push(ratio);
  }
  const globalMultiple = all.length > 0 ? median(all) : 0.2;
  const byCategory = new Map<string, CategoryStat>();
  for (const [category, values] of ratios) {
    const med = median(values);
    const blended = (values.length * med + model.peer_shrinkage * globalMultiple) / (values.length + model.peer_shrinkage);
    byCategory.set(category, {
      category,
      peers: values.length,
      median_multiple: round4(med),
      blended_multiple: round4(Math.min(model.multiple_cap, Math.max(model.multiple_floor, blended))),
    });
  }
  return { globalMultiple: round4(globalMultiple), byCategory };
}

/** The peer multiple one protocol is valued at, and how many live peers stand behind it. */
export function peerMultipleFor(p: SnapshotProtocol, evidence: PeerEvidence, model: ModelConstants = MODEL): { multiple: number; peers: number } {
  const stat = evidence.byCategory.get(p.category ?? 'Uncategorised');
  if (stat === undefined) return { multiple: Math.min(model.multiple_cap, Math.max(model.multiple_floor, evidence.globalMultiple)), peers: 0 };
  return { multiple: stat.blended_multiple, peers: stat.peers };
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  evidence: PeerEvidence,
  model: ModelConstants = MODEL,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null; peerMultiple: number; peerCount: number } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const { multiple, peers } = peerMultipleFor(protocol, evidence, model);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult));
  return { implied, growthPct, growthMult, maturityMult, age, peerMultiple: multiple, peerCount: peers };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are products of a token that already trades, per the watchlist rule. */
const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Names that begin with an exchange's name, per the watchlist rule. */
const EXCHANGE_PREFIXES = new Set(['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, and not a wrapped, staked, bridged or
 * exchange product of a token that already trades — the watchlist rule's exclusions, applied at
 * every size, not only above the floor.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  const words = p.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 0);
  if (words.some((w) => w === 'wrapped' || w === 'staked' || w === 'staking')) return false;
  const first = p.name.split(/\s+/)[0] ?? '';
  if (EXCHANGE_PREFIXES.has(first)) return false;
  return true;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const evidence = peerEvidence(snapshot, model);
  const watchlist = new Set(snapshot.watchlist);
  const scored = snapshot.protocols
    .filter(isRankable)
    .map((p) => ({ p, ...impliedValue(p, snapshot.as_of, evidence, model) }));
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    on_watchlist: watchlist.has(s.p.slug),
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      peer_multiple: s.peerMultiple,
      peer_count: s.peerCount,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** A typical swap's gas on a chain, in words: the expensive chains and the cheap ones differ. */
function gasFor(chain: string): string {
  const table: Record<string, string> = {
    Ethereum: 'about $8 of gas', Solana: 'about $0.05 of gas', Base: 'about $0.15 of gas',
    Arbitrum: 'about $0.25 of gas', Optimism: 'about $0.25 of gas', 'BNB Chain': 'about $0.30 of gas',
    Polygon: 'about $0.05 of gas', Avalanche: 'about $0.40 of gas', Sui: 'about $0.05 of gas',
    Aptos: 'about $0.05 of gas', TON: 'about $0.05 of gas', Bitcoin: 'about $1.50 of fees',
    Starknet: 'about $0.10 of gas', Linea: 'about $0.20 of gas', Scroll: 'about $0.20 of gas',
    zkSync: 'about $0.20 of gas', Mantle: 'about $0.10 of gas', Sonic: 'about $0.05 of gas',
    Berachain: 'about $0.10 of gas', Hyperliquid: 'about $0.05 of fees',
  };
  return table[chain] ?? 'about $0.50 of gas';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 300;
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 250_000_000) return 120;
  if (p.tvl_usd >= 50_000_000) return 80;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('cdp')) return `Open a collateral position in ${name} on ${chain}: deposit ETH worth about $${capital * 2} and mint $${capital} of its stablecoin against it, keeping the collateral ratio above 200%.`;
  if (c.includes('lend') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name}'s main lending market on ${chain} and leave the deposit earning; do not borrow against it in the first week.`;
  if (c.includes('dex')) return `Provide $${capital} of liquidity to ${name}'s busiest USDC pair on ${chain}, in range if the pool is concentrated, and keep the LP position open.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position (long and short the same asset in equal size) so the account stays active without directional risk.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC from Ethereum to ${chain} through ${name}, then use the bridged funds in one app on the far side so the trip is real usage, not a round trip.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token in the same wallet.`;
  if (c.includes('yield')) return `Deposit $${capital} of USDC into ${name}'s main vault on ${chain} and keep the vault shares; pick the vault with the deepest TVL, not the highest advertised rate.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and place one position in its most liquid market; let it settle rather than trading in and out.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} curated vault on ${chain} and keep the shares for the full hold period.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold the balance in the farming wallet.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield asset on ${chain} and hold it; check the redemption terms before you mint, as exits can be slow.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} for the longest term offered and keep the policy active.`;
  if (c.includes('option')) return `Buy one small, far-dated option on ${name} with about $${capital} of premium and hold it to expiry.`;
  if (c.includes('privacy')) return `Make one shielded deposit of $${capital} into ${name} on ${chain} and one shielded withdrawal to the same wallet, a week apart.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} through its own app and keep the position open.`;
}

/** The category's second, diversifying action. */
function secondActionFor(p: SnapshotProtocol, capital: number): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const half = Math.max(25, Math.round(capital / 2));
  if (c.includes('lend') || c.includes('cdp')) return `In week two, borrow $${half} of USDC against the position and re-supply it once — a single loop, no more — so the account shows both sides of the market.`;
  if (c.includes('dex') || c.includes('yield')) return `In week two, stake or lock the position's receipt in ${name}'s own gauge or locker if it offers one; if it does not, add $${half} to the same position instead.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `In week two, close the hedge and reopen it at the current price, so the account has trades in more than one week without holding directional risk overnight.`;
  if (p.chains.length > 1) return `In week two, repeat the core action with $${half} on ${p.chains[1]}, so the wallet is active on two of ${name}'s chains, not one.`;
  return `In week two, add $${half} to the position on a different day of the week, so the activity is spread over time rather than landed in one burst.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of
 * names, and the same plan is written to board.json and rendered by the dashboard.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  return [
    {
      text: `Set up one fresh wallet for ${p.name} alone, fund it from your main wallet in a single transfer, and keep its seed phrase offline; one wallet per protocol keeps every farm separable.`,
      cost: `${gas} for the first transaction`,
      time: '10 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(p, capital),
      cost: `${gas} for the extra transactions`,
      time: '10 minutes in week two',
    },
    {
      text: `Repeat one small qualifying action every week — a deposit, a swap, a claim or a vote inside ${p.name}'s own app — on roughly the same weekday, so the wallet reads as a steady user.`,
      cost: `${gas} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the full position for at least ${hold} days, so it is standing in several weekly snapshots and not just on one day.`,
      cost: `the $${capital} stays in the position for ${hold} days`,
      time: `${hold} days`,
    },
    {
      text: `Keep a farm log for ${p.name}: the wallet address, every date, transaction and balance, and a screenshot of the position each week; if a points or rewards page appears, the log is your proof of when you farmed.`,
      cost: 'nothing but the log itself',
      time: '5 minutes a week',
    },
    {
      text: `Claim and exit with care: claim only from a link inside ${p.name}'s own app or its verified announcement, never pay a fee to claim, and unwind by withdrawing to the same wallet you farmed from.`,
      cost: `no fee to check; withdrawing costs ${gas}`,
      time: '15 minutes at the end',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      multiple: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const evidence = peerEvidence(snapshot, model);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_multiple: evidence.globalMultiple,
    categories: [...evidence.byCategory.values()].sort((a, b) => b.peers - a.peers || (a.category < b.category ? -1 : 1)),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    scanned_size: snapshot.protocols.length,
    rows: board,
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, values, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
