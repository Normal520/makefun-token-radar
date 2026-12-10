// Token Radar, model radar-2: rank pre-token protocols by what a launch would be
// worth, using only numbers already inside the sealed snapshot.
//
// The board ranks every watchlist slug plus the 160 highest-TVL pre-token
// protocols below the watchlist floor. A protocol counts as pre-token when its
// snapshot record carries no token at all: mcap_usd, gecko_id and symbol are
// all null. Protocols whose token already trades are never ranked; they are
// set aside as the live set and shown at the market's own value.
//
// Implied value, all four factors derived from the snapshot itself:
//
//   category multiple  = median(mcap_usd / tvl_usd) over the live-token
//                         protocols in the same category, when that category
//                         has at least 3 such protocols; clamped to
//                         [0.01, 1.5]. Categories with fewer than 3 live
//                         comparables fall back to 0.25. A category median is
//                         a market fact from this snapshot, not a hand-picked
//                         number, and no protocol name is ever special-cased.
//                         A live-token protocol whose market cap is 0 or
//                         missing is not a comparable: zero is not a price.
//   growth multiplier = 1 + clamp(change_7d, -40, +60) / 100 * 0.6
//                         (change_7d null counts as 0).
//   maturity multiplier = 0.7 + min(age_days, 1095) / 1095 * 0.3, where
//                         age_days = as_of - listed_at in days; a missing
//                         listed_at counts as 365 days.
//   chain multiplier  = 1 + min(max(chains - 1, 0), 9) * 0.01
//                         (a protocol live on more chains scores slightly
//                         higher: broader distribution at launch).
//
//   implied_value_usd = round(tvl_usd * category * growth * maturity * chain),
//                       at least $1.
//
// Every factor is printed on the dashboard next to the formula, with the
// category table (median, comparable count, multiple actually used), so a
// reader can re-derive any row from the snapshot alone.

/** One protocol entry: exactly the ten fields the sealed snapshot carries. */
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

/** The whole sealed snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** radar-2's constants. The dashboard prints these beside the formula. */
export interface ModelConstants {
  fallback_multiple: number;
  min_comparables: number;
  multiple_min: number;
  multiple_max: number;
  growth_floor: number;
  growth_cap: number;
  growth_weight: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  chain_step: number;
  chain_cap: number;
}

export const MODEL: ModelConstants = {
  fallback_multiple: 0.25,
  min_comparables: 3,
  multiple_min: 0.01,
  multiple_max: 1.5,
  growth_floor: -40,
  growth_cap: 60,
  growth_weight: 0.6,
  maturity_floor: 0.7,
  maturity_range: 0.3,
  maturity_days: 1095,
  unknown_age_days: 365,
  chain_step: 0.01,
  chain_cap: 9,
};

/** Model version label, shown on the dashboard. */
export const MODEL_VERSION = 'radar-2';

/** Pre-token protocols below the floor carried in addition to the watchlist. */
export const EARLY_ROWS = 160;

/** Live-token protocols shown in the dashboard's separate live view. */
export const LIVE_ROWS = 24;

/** The formula as a human-readable string, printed on the dashboard. */
export const MODEL_FORMULA =
  'implied = TVL x category_multiple x growth x maturity x chains; ' +
  'category_multiple = median(mcap/TVL) of live-token protocols in the same category ' +
  '(min 3 comparables with mcap > 0, clamped 0.01-1.5, else 0.25); ' +
  'growth = 1 + clamp(change_7d, -40, +60)% x 0.6; ' +
  'maturity = 0.7 + min(age_days, 1095)/1095 x 0.3 (age unknown: 365d); ' +
  'chains = 1 + min(chains - 1, 9) x 0.01';

/** One farm step: the action, what it costs, how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json. */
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
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    category_comparables: number;
    category_median: number | null;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact form of one board row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
}

/** A live-token protocol: already trading, shown at the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One category's comparable set, for the dashboard's model table. */
export interface CategoryMultiple {
  category: string;
  comparables: number;
  median: number | null;
  used_multiple: number;
}

/** Everything the dashboard renders. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  model_formula: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  category_multiples: CategoryMultiple[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why a snapshot cannot be scored. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A finite number, else `fallback`. */
function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Whole days from `listedAt` to `asOf`, at least 0; null when either date is missing or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Median of a non-empty sorted number list. */
function medianOf(sorted: number[]): number {
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The category comparable table: for every category present in the snapshot,
 * the live-token protocols' mcap/TVL ratios, their median, and the multiple
 * radar-2 actually uses (median clamped to [0.01, 1.5] when at least
 * `min_comparables` ratios exist, else the 0.25 fallback). A market cap of 0
 * is not a price, so it never counts as a comparable. Computed once per
 * snapshot, from the snapshot alone; no name is ever looked up. Medians and
 * multiples are kept at full precision here: the dashboard rounds them for
 * display, but scoring uses the exact value, so no row's implied value is
 * shifted by display rounding.
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): CategoryMultiple[] {
  const ratios = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (isPreToken(p)) continue;
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const key = p.category ?? '(no category)';
    const list = ratios.get(key) ?? [];
    list.push(p.mcap_usd / p.tvl_usd);
    ratios.set(key, list);
  }
  const out: CategoryMultiple[] = [];
  for (const [category, values] of [...ratios.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const sorted = [...values].sort((a, b) => a - b);
    const med = medianOf(sorted);
    const used =
      sorted.length >= model.min_comparables
        ? clamp(med, model.multiple_min, model.multiple_max)
        : model.fallback_multiple;
    out.push({ category, comparables: sorted.length, median: med, used_multiple: used });
  }
  return out;
}

/** The multiple a protocol's category earns, from a precomputed table. */
function multipleFor(category: string | null, table: Map<string, CategoryMultiple>, model: ModelConstants): { used: number; comps: number; median: number | null } {
  const row = table.get(category ?? '(no category)');
  if (row === undefined) return { used: model.fallback_multiple, comps: 0, median: null };
  return { used: row.used_multiple, comps: row.comparables, median: row.median };
}

/** All four factors and the implied value for one protocol. */
export function scoreProtocol(
  protocol: SnapshotProtocol,
  asOf: string,
  table: Map<string, CategoryMultiple>,
  model: ModelConstants = MODEL,
): {
  implied: number;
  categoryMultiple: number;
  comparables: number;
  categoryMedian: number | null;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  chainMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const { used, comps, median } = multipleFor(protocol.category, table, model);
  const growthPct = clamp(finiteOr(protocol.change_7d, 0), model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor + (clamp(ageForModel, 0, model.maturity_days) / model.maturity_days) * model.maturity_range;
  const chainMult = 1 + clamp(protocol.chains.length - 1, 0, model.chain_cap) * model.chain_step;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * used * growthMult * maturityMult * chainMult));
  return {
    implied,
    categoryMultiple: used,
    comparables: comps,
    categoryMedian: median,
    growthPct,
    growthMult,
    maturityMult,
    chainMult,
    age,
  };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol's record carries no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol may be ranked: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The ranked board: watchlist first as a floor, then the early rows, scored and sorted. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const table = new Map(categoryMultiples(snapshot, model).map((r) => [r.category, r]));
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = bySlug.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // Early radar: filter first, then take the highest-TVL 160, so versioned
  // pools and exchanges never eat a slot. A chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, s: scoreProtocol(p, snapshot.as_of, table, model) }));
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((entry, i) => ({
    rank: i + 1,
    slug: entry.p.slug,
    name: entry.p.name,
    category: entry.p.category,
    chains: entry.p.chains,
    tvl_usd: entry.p.tvl_usd,
    change_7d: entry.p.change_7d,
    mcap_usd: entry.p.mcap_usd,
    listed_at: entry.p.listed_at,
    gecko_id: entry.p.gecko_id,
    symbol: entry.p.symbol,
    token_status: 'pre-token',
    age_days: entry.s.age,
    implied_value_usd: entry.s.implied,
    model: {
      category_multiple: entry.s.categoryMultiple,
      category_comparables: entry.s.comparables,
      category_median: entry.s.categoryMedian,
      growth_pct: entry.s.growthPct,
      growth_multiplier: round4(entry.s.growthMult),
      maturity_multiplier: round4(entry.s.maturityMult),
      chain_multiplier: round4(entry.s.chainMult),
      age_days: entry.s.age,
    },
    farm_steps: farmSteps(entry.p, entry.s.age).map(stepText),
  }));
}

/** One farm step rendered as a single string with its cost and time, inside the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Keep the position open and check the protocol's own page before withdrawing.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The extra chains beyond the first, for a multi-chain step, or '' when there is only one. */
function extraChains(p: SnapshotProtocol): string {
  return p.chains.length > 1 ? p.chains.slice(1, 3).join(', ') : '';
}

/** Working capital for one farm position, tiered by the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 100_000_000) return 150;
  if (p.tvl_usd >= 10_000_000) return 100;
  return 50;
}

/** Minimum hold in days, from the protocol's age: younger listings need a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 90) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The protocol's core farming action, from its category, name, chain and capital tier. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Supply $${capital} of USDC to ${name} on ${chain} as collateral, borrow a small amount against it, and keep both legs open.`;
  if (c.includes('dex') || c.includes('leveraged farm'))
    return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} in a tight range and keep the position open.`;
  if (c.includes('yield') || c.includes('allocator') || c.includes('curator') || c.includes('risk'))
    return `Deposit $${capital} of USDC into a ${name} vault on ${chain} and hold the vault shares.`;
  if (c.includes('bridge'))
    return `Bridge $${capital} of USDC to ${chain} through ${name}, then use the bridged funds inside its app.`;
  if (c.includes('stak') || c.includes('restak'))
    return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis'))
    return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('rwa'))
    return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it through one distribution.`;
  if (c.includes('stable'))
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('payment'))
    return `Route $${capital} of payments through ${name} on ${chain} in two separate transactions.`;
  if (c.includes('insurance'))
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('prediction'))
    return `Fund $${capital} and place one market position on ${name} on ${chain}.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The weekly repeat action, matched to the category so it is not a generic slogan. */
function weeklyFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return 'top up the supply, adjust the borrow, or repay a little';
  if (c.includes('dex') || c.includes('leveraged farm')) return 'rebalance the range, add a little liquidity, or collect fees';
  if (c.includes('bridge')) return 'bridge a small amount back or to a second chain';
  if (c.includes('stak') || c.includes('restak')) return 'restake the rewards or add a little stake';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis'))
    return 'close and reopen the hedge, or adjust the margin';
  if (c.includes('rwa')) return 'check the distribution, or add a little to the holding';
  if (c.includes('prediction')) return 'settle one market and open another small one';
  return 'make a deposit, a swap, a vote, or another on-chain action';
}

/**
 * A protocol's farm plan: six steps, each with a cost and a time. Every step
 * is derived from the protocol's own record (category, chains, TVL tier,
 * age); no protocol name is ever special-cased.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const extra = extraChains(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 150 ? 8 : 4;
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm with, and keep its seed phrase offline on paper.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Once a week, ${weeklyFor(p)} so the wallet shows repeated activity${extra === '' ? '' : `, and repeat the core deposit once on ${extra} if the protocol runs there`}.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days${age !== null && age < 90 ? ' — this protocol was listed recently, so a short stay may miss the snapshot window' : ''}, so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before withdrawing, open the protocol's own points or rewards page from its official site and claim only from the link it publishes; never pay a fee to claim.`,
      cost: 'no fee to check',
      time: '10 minutes',
    },
    {
      text: `Log the wallet, the dates and every transaction hash, then unwind in reverse: claim first, withdraw the position, and leave a small dust balance until the rewards land.`,
      cost: 'nothing but the log',
      time: '5 minutes to log, 15 minutes to unwind',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's separate live view. */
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
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    model_formula: MODEL_FORMULA,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    category_multiples: categoryMultiples(snapshot, model),
    rows: board.map(radarRow),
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
  const seen = new Set<string>();
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || p.slug === '' || typeof p.name !== 'string' || p.name === '') {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug or a name`);
    }
    if (seen.has(p.slug)) throw new SnapshotError(`snapshot.json repeats slug ${p.slug}`);
    seen.add(p.slug);
    if (typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd) || p.tvl_usd < 0) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a TVL`);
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

/**
 * Why a board is not one the gate will take, or null. Checks, in order:
 * watchlist coverage, ranks exactly 1..N, implied value never rising with
 * rank, not all values equal, every row's farm steps 3..12 strings of
 * 20..600 characters, every implied value a positive whole number.
 */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board has ${board.length} rows, outside 100..4000`;
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'the board repeats a slug';
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  }
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `row ${i + 1} (${board[i]!.slug}) outranks row ${i} on implied value`;
    }
  }
  if (board.length >= 2 && board.every((r) => r.implied_value_usd === board[0]!.implied_value_usd)) {
    return `all ${board.length} rows share implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
  }
  return null;
}

/** data.js: the dashboard's whole dataset as one script, no fetch, no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
