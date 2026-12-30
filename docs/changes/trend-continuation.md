# Direction and persistence of the 72-hour move

The new forecast builds on the sizing change in `reference-risk.md`. This
note uses v2 (`9323fbd`) as the direct comparison and `f83ba54` for the
campaign test. All estimates are from the same 32 public simulations.

## What changes at a decision

For each asset, take the sign of its log price change over the last 72
closed hours. Use the existing drift and volatility estimates to calculate
the expected number of hours for which this move will continue, checked
once per day and capped at 120 hours.

With independent Gaussian daily changes, let p(k) be the chance that the
cumulative return after k days is in the original direction. Compute p(k)
from the signed hourly drift divided by hourly volatility, scaled by
sqrt(24k). The Sparre Andersen recursion gives the probability of staying
ahead at every daily checkpoint.

```text
q(0) = 1
q(d) = sum over k = 1..d of p(k) q(d-k) / d
expected confirmed hours = 24 sum over d = 1..5 of q(d)
```

This working approximation ignores volatility clustering and jumps. It
allows an intraday reversal that recovers before the next daily check.

Multiply the expected fraction of the five days by 0.5 for the weight of
the slower estimate. Its hourly drift proxy is 38 times the covariance
matrix applied to the reference book. This additional weight favors the
slow estimate when the recent move is likely to persist. The reference
book also keeps its existing role in the joint optimizer.

Next remove a shared market move from the blended forecasts. For hourly
volatility s, market loading b and blended drift m, subtract b times
sum(m/s) divided by sum(b/s). This centers the forecasts without allowing
the most volatile assets to dominate. Convert back to the expected simple
return and apply the previous sizing and trading rules.

## Measurement

At each rebalance, score the sign of each forecast against the price
change from the next open to the close 24, 72 or 120 hours later. Skip
incomplete horizons and price ties. Forecasts overlap. Counts below refer
to asset and decision pairs. Direction is measured before the optimizer
changes or hedges positions.

For both versions apply the same duration calculation to the final
log drift forecast. Measure the actual duration in 24-hour increments
until the first checkpoint where the cumulative price change fails to
match the prior 72-hour sign. The comparison uses only decisions with all
five future checkpoints available. This is an observable proxy for trend
duration. The simulator's regime labels are unavailable.

| Metric | v2 | Trend | Improved paths |
| --- | ---: | ---: | ---: |
| 24-hour accuracy, 7,248 forecasts | 52.69% | 53.70% | 20/32 |
| 72-hour accuracy, 6,176 forecasts | 54.58% | 56.82% | 25/32 |
| 120-hour accuracy, 5,080 forecasts | 54.82% | 56.46% | 19/32 |
| Duration RMSE in hours | 50.573 | 50.429 | 23/32 |
| Duration MAE in hours | 45.802 | 45.673 | 26/32 |
| Net Sharpe | 7.139 | 7.170 | 20/32 |
| Net Sharpe with double costs | 6.215 | 6.297 | 22/32 |

A forecast with no drift gives 50.944 hours of duration RMSE. The
observed mean duration was 41.69 hours. The model predicted 42.39 hours
on average, but large individual errors limit the value of exact timing.

Removing the shared market component alone achieved 56.61% accuracy at
72 hours. Adding the slow forecast with a constant weight equal to the
zero-drift case gave 56.70% accuracy, 50.4294 hours of duration RMSE and
7.171 net Sharpe. The duration-dependent weight gave 56.82%, 50.4291
hours and 7.170 respectively. The incremental gain from varying this
weight is small.

## Limits

The first design included a market reversal term. It lost accuracy at
24 and 72 hours on the last 12 development paths, so we removed it.
Those paths informed the revision. No independent holdout remains.

Across 19 overlapping 192-hour windows, each with 168 hours of fresh
warm-up, the new forecast improved 72-hour accuracy in 16 and duration
RMSE in 18. Net Sharpe improved in 11 windows and in 18 at doubled costs.
Among six additional starts offset by six hours from the development
schedule, normal-cost Sharpe improved only once. The earliest short
window missed the mean exposure floor.

The full run had 55.70% mean gross exposure and was invested in 96.99% of
hours. The paired statistic versus the campaign base was 1.028, below
the public threshold of 4.216. This candidate has no desk result.

## Reproduce the official public comparison

```sh
git worktree add --detach ../base f83ba547fbf010c83d6a652a8b9ab4e321239422
git worktree add --detach ../v2 9323fbd5afbea3722b09e2a9458bbec989568c77
node tools/backtest.mjs --head ../base/strategy --json
node tools/backtest.mjs --head ../v2/strategy --json
```
