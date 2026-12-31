// The final book out of two opinions about the coming days: the reference book of the other sleeves, read as the expected
// returns for which it would be the right book under this risk model, and the forecast read off the whole prefix (drifts
// with their phases, JITOSOL's way back to SOL). Both go into one mean-variance problem, so costs, the gross limit and the
// hedge are settled once, on the result.
import { createTracker, estimateEnd, priceExits } from './trend-end.js';
import { continuedDrift } from './continuation.js';
import { driftAhead } from './drift-phases.js';
import { JITOSOL, readPair, SOL } from './pair.js';
import { SYMBOLS } from './universe.js';
import { barVariance, createVolatility } from './volatility.js';

const { abs, cbrt, max, min, sqrt } = Math;
const M = SYMBOLS.length;
const WARMUP = 168;
const WINDOW = 504; // scored hours
const EVERY = 12; // hours between two decisions, besides the switches of the stress regime
const AVERSION = 38; // risk aversion per unit of hourly variance
const REFERENCE = 2 * AVERSION; // favor the slower reference over the fresh forecast at neutral sizing
const HOLD = 67; // hours over which a trade has to earn its cost, growing with the cube root of the prefix
const WIND_DOWN = 100; // hours before the end from which trades have less and less time to pay
const STRESS_HOLD = 0.28;
const STRESS_AVERSION = 1.3;
const NEUTRAL_GROSS = 0.85; // leave room for the second forecast before the gross limit binds
const COST_BUFFER = 1.25; // require an extra quarter of modeled cost before trading
const HOURS_PER_YEAR = 8760;
const FULL_STRENGTH = 5; // annualized forecast return per unit of risk
const MAX_DISCOUNT = 0.7;
const RISK_RESERVE = 0.25;
const GROSS_BONUS = 4.1e-5; // per hour and unit of gross: fills the book where it adds least risk
const LONG_RUN = 0.75; // weight of the long-run variance against the current one in the variance ahead
const LASTING_LIFT = 0.75; // share of the present trend level's excess variance that the coming hours keep on average
// Trades fill at opens, after an hour's first five-minute step. What is random in that step is every symbol's own and
// gone by the close: this share of an hour's variance cannot be hedged with another symbol.
const FILL_NOISE = 11 / 72;
const MARKET_VARIANCE = 1.13 - FILL_NOISE; // with jumps, per unit of the model's market level
const OWN_VARIANCE = 1.38 - FILL_NOISE / 3; // the same for an own level, the scale of a Student shock
const LINKED_VARIANCE = 0.7; // part of the pair's own variance that its shared shocks explain at a correlation of one
const PAIR_SWEEPS = 5;

// Best weight of one symbol for 0.5 v x^2 - g x + k |x - held| + price |x|: the better of a long and a short position.
function leg(g, v, k, held, price) {
  const side = (h) => held + (h > k ? h - k : h < -k ? h + k : 0) / v;
  const loss = (x) => x * (0.5 * v * x - g) + k * abs(x - held) + price * abs(x);
  const long = max(0, side(g - price - v * held)), short = min(0, side(g + price - v * held));
  return loss(long) <= loss(short) ? long : short;
}

const exposure = (w, beta) => w.reduce((sum, x, i) => sum + x * beta[i], 0);
const grossOf = (w) => w.reduce((sum, x) => sum + abs(x), 0);

// All legs against one charge per unit of market exposure; the right charge is the exposure's own marginal variance.
// JITOSOL and SOL also carry each other's shared shocks (cross) and are settled against each other.
function bookAt(price, { mu, v, k, held, beta, factor, cross }) {
  const w = new Float64Array(M);
  let low = -2 * factor, high = 2 * factor;
  for (let round = 0; round < 24; round++) {
    const charge = 0.5 * (low + high);
    const settle = (i, shared) => { w[i] = leg(mu[i] - charge * beta[i] - shared, v[i], k[i], held[i], price); };
    for (let i = 0; i < M; i++) settle(i, 0);
    for (let sweep = 0; sweep < PAIR_SWEEPS; sweep++) {
      settle(JITOSOL, cross * w[SOL]);
      settle(SOL, cross * w[JITOSOL]);
    }
    if (factor * exposure(w, beta) > charge) low = charge;
    else high = charge;
  }
  return w;
}

// The book with the gross bonus, or with the lowest price on gross that keeps it within one.
function bestBook(problem) {
  const w = bookAt(-GROSS_BONUS, problem);
  if (grossOf(w) <= 1) return w;
  let low = -GROSS_BONUS, high = 1e-4;
  while (grossOf(bookAt(high, problem)) > 1) { low = high; high *= 2; }
  for (let round = 0; round < 14; round++) {
    const price = 0.5 * (low + high);
    if (grossOf(bookAt(price, problem)) > 1) low = price;
    else high = price;
  }
  return bookAt(high, problem);
}

// Expected log returns per hour over the coming days, and how much of their own shocks JITOSOL and SOL share.
function forecast(vol) {
  const pair = readPair(vol), drift = driftAhead(vol, pair.link);
  drift[JITOSOL] += pair.weight * (drift[SOL] - drift[JITOSOL]) + pair.move;
  return { drift, link: pair.link };
}

// Variances and shared shocks over the next scored hours.
function outlook(vol, link, stressed) {
  const { beta, own, hi, hm } = vol, scale = stressed ? vol.stressed ** 2 : 1 + LASTING_LIFT * (vol.liftNow - 1);
  const ahead = (now) => scale * (LONG_RUN + (1 - LONG_RUN) * now);
  const level = vol.market * ahead(hm), market = MARKET_VARIANCE * level;
  const idio = own.map((x, i) => OWN_VARIANCE * x * ahead(hi[i]) + FILL_NOISE * beta[i] ** 2 * level);
  const shared = LINKED_VARIANCE * link * sqrt(idio[JITOSOL] * idio[SOL]);
  return { beta, market, idio, shared };
}

// The returns for which `book` would be the best one at no cost, for one unit of risk aversion.
function impliedReturns(book, { beta, market, idio, shared }) {
  const pull = market * exposure(book, beta), mu = idio.map((x, i) => x * book[i] + pull * beta[i]);
  mu[JITOSOL] += shared * book[SOL];
  mu[SOL] += shared * book[JITOSOL];
  return mu;
}

// Measure the fresh forecast against a diagonal plus market covariance model.
// Subtract the common component so a market-wide move is counted only once.
// The optimizer still prices the separate SOL/JITOSOL covariance.
function signalWeakness({ mu, idio, beta, market }) {
  let energy = 0;
  let overlap = 0;
  let precision = 1 / market;
  for (let i = 0; i < M; i++) {
    const inverseVariance = 1 / idio[i];
    energy += mu[i] ** 2 * inverseVariance;
    overlap += mu[i] * beta[i] * inverseVariance;
    precision += beta[i] ** 2 * inverseVariance;
  }
  const strength = sqrt(HOURS_PER_YEAR * max(0, energy - overlap ** 2 / precision));
  return max(0, 1 - strength / FULL_STRENGTH);
}

// The reference has already been sized for risk. Temper the second risk penalty
// for small books and raise it near the gross limit. For a fixed mix, variance
// scales as gross squared. The trend lift also raises the variance in outlook,
// so let only part of that rise damp the position when drifts are stronger.
function riskPenalty(gross, lift, stressed, weight, weakness) {
  // Discount the forecast's risk term with its return, retaining some of the
  // penalty to limit amplification when the reference is also small.
  const reserve = RISK_RESERVE * weakness * (1 - gross);
  const base = AVERSION * (stressed ? STRESS_AVERSION : 1) * (weight + reserve) + REFERENCE;
  const load = gross ** 2 - NEUTRAL_GROSS ** 2;
  const adjustment = 0.6 * load - 0.5 * (lift - 1);
  return base * max(0.5, min(1.4, 1 + adjustment));
}

const ROUND_TRIP = 2;

// Compare the blended forecast across assets in daily volatility units.
// An aligned holding earns its forecast without paying a new entry fee.
export function tiltReturns({ mu, k, held }, { idio, beta, market }) {
  const scores = mu.map((edge, i) => {
    const cost = held[i] * edge > 0 ? 0 : ROUND_TRIP * k[i];
    const sigma = sqrt(idio[i] + beta[i] ** 2 * market);
    return max(0, abs(edge) - cost) * sqrt(24) / sigma;
  });
  const center = scores.reduce((total, x) => total + x, 0) / scores.length;
  for (let i = 0; i < mu.length; i++) {
    const relative = (scores[i] - center) / (0.05 + scores[i] + center);
    mu[i] *= 1 + 0.25 * relative;
  }
}

/** `observe` takes every closed hour, `decide` returns the target weights, or null before the warm-up is over. */
export function createJointBook(report) {
  const vol = createVolatility(), variance = new Float64Array(M);
  const tracker = createTracker();
  let updates = [], closeTime = 0;
  let held = new Float64Array(M), elapsed = -1, stressed = 0;

  function target(costs, reference) {
    vol.fit();
    const { drift, link } = forecast(vol);
    const view = outlook(vol, link, stressed), implied = impliedReturns(reference, view);
    const slow = implied.map((x) => AVERSION * x);
    const adjusted = continuedDrift(vol, view, drift, slow);
    const models = estimateEnd(vol, view, adjusted, slow);
    tracker.begin(closeTime, models);
    if (report) report(models);
    view.mu = adjusted.map((x, i) => x + 0.5 * (view.idio[i] + view.beta[i] ** 2 * view.market));
    const weakness = signalWeakness(view);
    const weight = 1 - MAX_DISCOUNT * weakness;
    const aversion = riskPenalty(grossOf(reference), vol.liftNow, stressed, weight, weakness);
    const left = min(1, max(0.1, (WINDOW - elapsed) / WIND_DOWN));
    const hold = HOLD * cbrt((vol.n + 1) / WARMUP) * left * (stressed ? STRESS_HOLD : 1);
    const problem = {
      mu: view.mu.map((x, i) => weight * x + REFERENCE * implied[i]),
      v: view.idio.map((x) => aversion * x),
      k: costs.map((c) => COST_BUFFER * c / hold),
      held, beta: view.beta, factor: aversion * view.market, cross: aversion * view.shared,
    };
    tiltReturns(problem, view);
    priceExits(problem, models, updates);
    return bestBook(problem);
  }

  return {
    // seen: hour of the day, log returns r, whether the bars are whole, and the common switch of the pools' depth
    observe(hour, logClose, { r, ok, edge, hour: hourOfDay }) {
      for (let i = 0; i < M; i++) {
        const { o, h, l } = hour.bars[SYMBOLS[i]];
        variance[i] = barVariance(Math.log(o), Math.log(h), Math.log(l), logClose[i], logClose[i] - r[i]);
      }
      closeTime = hour.t;
      updates = tracker.advance(hour);
      vol.push(hourOfDay, r, variance, ok, edge);
    },
    decide(hourOfDay, costs, book) {
      if (vol.n < WARMUP - 1) return null;
      const now = vol.stress[vol.n - 1];
      elapsed++;
      if (elapsed === 0 || now !== stressed || hourOfDay % EVERY === 0) {
        stressed = now;
        const next = target(costs, SYMBOLS.map((s) => book[s] || 0));
        if (next.every(Number.isFinite)) held = next;
      }
      return held;
    },
  };
}
