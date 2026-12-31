# Hourly warnings before a daily trend check

V4 kept V3's allocation. V5 uses the risk estimate in the optimizer as
described in [Probability-aware exits](probability-exit.md). The diagnostic entry point
`createMonitoredStrategy()` also reports forecasts and hourly updates.
Use it instead of `createStrategy()` for a local replay. Calls take one
closed bar at a time, in chronological order. A new instance starts each
path. No function reads future bars or uses a clock.

## What counts as an end

A forecast starts at a joint portfolio decision. Use the direction of the
last 72 hours and the next open as the anchor. An unchanged trailing price
does not start a forecast. Check the signed cumulative return every 24
hours. The first nonpositive check ends the sequence. A failure at the
first check means zero completed days. Five passes mean at least 120
hours, with any subsequent end unobserved. Reversals inside a day can
recover before the check. A symbol can have several overlapping forecasts.
Identify each by its decision timestamp and symbol.

The initial model averages V3's adjusted drift with the slow estimate
implied by the reference portfolio. It uses the daily survival recursion
in `continuation.js`. The estimated hourly drift and volatility stay fixed
for the life of this forecast. Each new close changes the signed log
distance from the anchor. With distance d in hourly volatility units,
signed standardized drift z and h hours left, the next failure probability
is the standard normal CDF evaluated at −(d + hz) / sqrt(h).

At each daily midpoint, propagate the current distance to the next
checkpoint using a half-day Gaussian step, then to later checks in full
days. Only probability mass above zero survives. The positive axis has 64
bins of width 0.125 daily standard deviations. The last bin includes the
upper tail. The model assumes constant parameters and independent future
increments. It can miss changes in volatility and sudden jumps.

## Interface

```js
import { createMonitoredStrategy } from './strategy/index.js';

const monitor = createMonitoredStrategy();
const { targets, forecasts, updates } = monitor.onBar(hour);
```

- `targets` holds the same weights as the campaign interface.
- `forecasts` contains each new estimate. The mean and median count total
  confirmed hours from the original decision. Use the mean for squared
  error. The median generally reduces absolute error but can predict an
  end too early. A separate `v3` field gives the old forecast.
- `updates` gives `watch`, `confirmed`, `ended` or `capped` for each active
  sequence. Times `t` and `checkpoint` are UTC milliseconds. In a watch
  event, `left` is the remaining number of hours, `endRisk` is the chance
  of failure at that checkpoint, and `alert` flags risk of 70% or higher
  on a fresh bar. A high probability is not a trade instruction. A
  midpoint event includes `halfway` with updated total duration estimates.

## Evidence

The V4 development paths have even indices. The odd indices were reserved
for this revision and had already appeared in earlier research. Observed
outcomes overlap. These checks use simulated public samples.

On the 16 odd paths there were 7,921 daily checks including 2,574 ends.
At six hours of notice 1,619 of 1,760 warnings were correct. This is
92.0% precision and 62.9% recall. The otherwise identical model with zero
drift scored 91.8% and 63.0%. Most of the gain came from observing distance
to the anchor. At 12 hours of notice the model caught 1,111 of 2,574 ends,
with 87.5% precision.

Among 2,520 evaluation forecasts with five days available, mean absolute
error was 44.78 hours for V3 and 44.71 for V4 at inception. With 12 more
hours of observed prices, V4's revised mean scored 34.38 hours. This last
figure uses prices unavailable at the original decision time.

A portfolio tilt based on continuation probability raised pooled Sharpe
from 7.170 to 7.174 but lowered normal-cost Sharpe on the odd paths from
8.072 to 8.064. It remains on the experimental branch. The retained V3
weights have a paired statistic of 1.028 versus the campaign base, below
the public critical value of 4.216.
