// All prices up to the decision are closed. The future checkpoints here are
// probabilities under the model, with no later prices in the calculation.
const { max, sign, sqrt, tanh } = Math;
const DAY = 24;
const DAYS = 5;
const HISTORY = 3 * DAY;
const MAX_REFERENCE_SHARE = 0.5;

// Normal CDF approximation for the sign of the cumulative log return.
export function positive(z) {
  return 0.5 * (1 + tanh(0.79788456 * (z + 0.044715 * z ** 3)));
}

// Expected number of hours confirmed in complete days, up to five days.
// For independent Gaussian increments with constant drift, the probability
// q[d] of staying ahead at all d daily checks follows the Sparre Andersen
// recurrence. Summing these probabilities gives the truncated mean duration.
export function survival(signalToNoise) {
  const q = new Float64Array(DAYS + 1);
  q[0] = 1;
  for (let d = 1; d <= DAYS; d++) {
    let sum = 0;
    for (let k = 1; k <= d; k++) {
      sum += q[d - k] * positive(signalToNoise * sqrt(k * DAY));
    }
    q[d] = sum / d;
  }
  return q;
}

export function confirmedHours(signalToNoise) {
  return DAY * survival(signalToNoise).subarray(1).reduce((sum, p) => sum + p, 0);
}

export function trailingMove({ n, r, beta }) {
  const move = new Float64Array(beta.length);
  for (let t = max(0, n - HISTORY); t < n; t++) {
    for (let i = 0; i < move.length; i++) move[i] += r[t * move.length + i];
  }
  return move;
}

// Give the slower reference more say when the fresh drift supports the
// trailing move for longer. Both estimates use the same history, so cap
// the reference at half. Remove the market component of the resulting
// forecast by inverse-volatility weighted centering, retaining local drifts.
export function continuedDrift(vol, { beta, idio, market }, drift, referenceMean) {
  const recent = trailingMove(vol);
  let common = 0;
  let load = 0;
  const mean = drift.map((x, i) => {
    const sigma = sqrt(max(1e-16, idio[i] + market * beta[i] ** 2));
    const duration = confirmedHours(sign(recent[i]) * x / sigma);
    const weight = MAX_REFERENCE_SHARE * duration / (DAY * DAYS);
    const blended = (1 - weight) * x + weight * referenceMean[i];
    common += blended / sigma;
    load += beta[i] / sigma;
    return blended;
  });
  return mean.map((x, i) => x - beta[i] * (common / load));
}
