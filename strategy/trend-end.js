// One cohort per decision. Its direction comes from the preceding 72 closes,
// its price anchor from the next open, which is unknown until the next bar.
import { positive, survival, trailingMove } from './continuation.js';
import { SYMBOLS } from './universe.js';

const { log, max, min, sign, sqrt } = Math;
const DAY = 24;
const LIMIT = 5;
const HOUR_MS = 3600000;

// Combine fast and slow estimates for the continuation probability.
export function estimateEnd(vol, view, adjusted, slow) {
  const recent = trailingMove(vol);
  return SYMBOLS.map((symbol, i) => {
    const direction = sign(recent[i]);
    const sigma = sqrt(max(1e-16, view.idio[i] + view.market * view.beta[i] ** 2));
    const drift = (adjusted[i] + slow[i]) / 2;
    return { symbol, direction, sigma, drift, previousDrift: adjusted[i] };
  });
}

// A failed daily checkpoint ends the sequence. Surviving the fifth
// checkpoint means the end lies outside this model's observation window.
function summarize(q, completed) {
  let mean = completed, median = completed;
  for (let d = 1; d < q.length; d++) {
    mean += q[d];
    if (q[d] > 0.5) median++;
  }
  return { expectedHours: DAY * mean, medianHours: DAY * median, endRisk: 1 - q[1] };
}

// Propagate only the probability still above the anchor. Distances are
// measured in daily standard deviations. The final bin catches the upper tail.
const BINS = 64;
const STEP = 0.125;
function spread(mass, from, drift, deviation, out) {
  let lower = positive(-((from + drift) / deviation));
  for (let i = 0; i < BINS; i++) {
    const upper = i === BINS - 1 ? 1 : positive(((i + 1) * STEP - from - drift) / deviation);
    out[i] += mass * (upper - lower);
    lower = upper;
  }
}

// The whole-run duration is measured from the original decision, including
// every already confirmed day. Integrate only at the halfway update.
export function midpointForecast(completed, distance, signedDrift) {
  const drift = signedDrift * sqrt(DAY);
  let bins = new Float64Array(BINS);
  spread(1, distance / sqrt(DAY), drift / 2, sqrt(0.5), bins);
  const q = [1];
  for (let d = completed; d < LIMIT; d++) {
    q.push(min(q[q.length - 1], bins.reduce((sum, p) => sum + p, 0)));
    if (d + 1 === LIMIT) break;
    const next = new Float64Array(BINS);
    bins.forEach((p, i) => {
      if (p > 1e-14) spread(p, (i + 0.5) * STEP, drift, 1, next);
    });
    bins = next;
  }
  return summarize(q, completed);
}

function start(t, model) {
  const { symbol, direction, sigma, drift, previousDrift } = model;
  const signedDrift = direction * drift / sigma;
  const q = survival(signedDrift);
  const previous = survival(direction * previousDrift / sigma);
  return { t, symbol, direction, sigma, signedDrift, q, previous, anchor: null, age: 0 };
}

function opened(run) {
  const { t, symbol, direction, q, previous } = run;
  return { t, symbol, direction, ...summarize(q, 0), v3: summarize(previous, 0) };
}

function hazard(q, day) {
  return q[day] > 0 ? max(0, 1 - q[day + 1] / q[day]) : 1;
}

function update(run, bar, detailed) {
  if (run.anchor === null) run.anchor = bar.o;
  run.age++;
  const { age, anchor, direction, sigma, signedDrift, q, previous } = run;
  const completed = Math.floor((age - 1) / DAY);
  const left = DAY * (completed + 1) - age;
  const distance = direction * log(bar.c / anchor) / sigma;
  const common = { t: run.t, symbol: run.symbol, direction, age, left, filled: bar.filled,
    checkpoint: run.t + (age + left) * HOUR_MS };
  if (left === 0) {
    const state = distance <= 0 ? 'ended' : age === LIMIT * DAY ? 'capped' : 'confirmed';
    return { ...common, state };
  }
  const endRisk = positive(-(distance + signedDrift * left) / sqrt(left));
  if (!detailed) return { ...common, state: 'watch', endRisk };
  const halfway = left === DAY / 2 ? midpointForecast(completed, distance, signedDrift) : null;
  return { ...common, state: 'watch', endRisk, halfway, distance, alert: !bar.filled && endRisk >= 0.7,
    noDriftRisk: positive(-distance / sqrt(left)),
    priorRisk: hazard(q, completed),
    v3Risk: hazard(previous, completed) };
}

// Process the current close before adding forecasts made at this close.
// An anchor can therefore only use an open following its forecast.
export function createTracker(detailed = false) {
  let active = [];
  return {
    advance(hour) {
      const updates = [];
      active = active.filter((run) => {
        const event = update(run, hour.bars[run.symbol], detailed);
        updates.push(event);
        return event.state === 'watch' || event.state === 'confirmed';
      });
      return updates;
    },
    begin(t, models) {
      const fresh = models.filter((m) => m.direction !== 0).map((m) => start(t, m));
      active.push(...fresh);
      return detailed ? fresh.map(opened) : [];
    },
  };
}

export function createMonitor() {
  const tracker = createTracker(true);
  return (hour, models) => {
    const updates = tracker.advance(hour);
    return { forecasts: tracker.begin(hour.t, models), updates };
  };
}

// An exit can be expensive to undo if the signal resumes. Reserve up to
// one more buffered trade. A high risk of failing the old checkpoint
// releases the reserve only if the next day's outlook is also unfavorable.
export function priceExits({ held, k, mu }, models, updates) {
  for (let i = 0; i < held.length; i++) {
    const side = sign(held[i]);
    if (!side) continue;
    const { symbol, drift, sigma } = models[i];
    const latest = updates.findLast((u) => u.symbol === symbol && u.direction === side && !u.filled);
    const failure = latest ? checkpointRisk(latest) : 1;
    const adverse = positive(-side * drift * sqrt(DAY) / sigma);
    const half = k[i] * (1 - failure * adverse) / 2;
    // The linear term cancels the added fee for an increase. For a
    // reduction or reversal the two terms add, including through zero.
    k[i] += half;
    mu[i] += side * half;
  }
}

function checkpointRisk(event) {
  if (event.state === 'watch') return event.endRisk;
  return event.state === 'ended' ? 1 : 0;
}
