# Position sizing when the new forecast is weak

The candidate improves annualized net Sharpe on the 32 public paths from
**7.085 in v1 to 7.139 in v2**. With all trading costs doubled it improves
from **6.134 to 6.215**. The result depends on the starting hour. The paired
test against the campaign base still falls short of the acceptance threshold.

## Decision rule

The reference portfolio already accounts for risk and trading costs. An
earlier experiment reduced exposure whenever the reference portfolio was
small. It cut profitable positions too, lowering public Sharpe to 6.99.
Version 2 measures the strength of the new return forecast before combining
it with the reference portfolio.

At each decision, the optimizer uses closed bars to estimate hourly returns
`mu`, individual variances `D`, market sensitivities `beta` and market
variance `m`. The strength score is the annualized return per unit of risk
implied by the forecast under a one-factor covariance approximation.

```text
C = D + m × beta × betaᵀ
strength = sqrt(8760 × muᵀ × inverse(C) × mu)
weakness = max(0, 1 − strength / 5)
weight = 1 − 0.70 × weakness
```

The implementation evaluates that expression with three sums. This avoids
counting a market-wide move as independent evidence from each symbol.
The full allocation still accounts for the covariance of SOL and JITOSOL.

The weight on the fresh forecast ranges from 30% to 100%. Its contribution
to the risk penalty also falls, with a reserve of `0.25 × weakness × (1 − g)`
when reference gross exposure `g` is low. A smaller forecast can therefore
reduce a position without automatically forcing sales of existing hedges.
The coefficients are development choices informed by the public samples.

The baseline sizing rule from v1 still multiplies the risk penalty by
`clamp(1 + 0.6 × (g² − 0.85²) − 0.5 × (L − 1), 0.5, 1.4)`, where `L`
is the estimated variance multiplier associated with a trend. The reference
coefficient is twice normal risk aversion. The optimizer budgets 1.25 times
estimated trading costs. The engine prices the trades at the next open.

## Public backtest

| Metric | Campaign base | v1 | v2 |
| --- | ---: | ---: | ---: |
| Net Sharpe | 6.700 | 7.085 | 7.139 |
| Net Sharpe at double costs | 5.699 | 6.134 | 6.215 |
| Mean gross exposure | 54.66% | 57.18% | 56.53% |
| Hours invested | 99.42% | 99.31% | 99.09% |
| Mean hourly turnover | 0.297% | 0.292% | 0.285% |
| Median path Sharpe | 5.634 | 6.110 | 6.170 |
| 10th percentile path Sharpe | −4.035 | −5.131 | −5.039 |

The latest decision had a strength below 5 for 6,242 of the 10,752 scored
hours. In that subset, mean gross fell from 36.69% to 35.52% and hourly
turnover fell from 0.228% to 0.215%. The remaining hours averaged 85.54%
gross in v1 and 85.60% in v2.

Compared with v1, v2 improved 20 paths, tied 2 and lost 10 at normal costs.
At double costs it improved 21, tied 2 and lost 9. The same 20 paths improved
at both cost levels. Leaving out each path in turn gave pooled gains of
0.036 to 0.064 at normal costs and 0.064 to 0.092 at double costs.

Compared with the campaign base, v2 improved 25 paths at both cost levels.
The pooled gain of 0.4386 exceeded the margin of 0.3350 by 0.1036, with
a path-clustered standard error of 0.1282. The test statistic of **0.808**
was below the public critical value of **4.216**. The desk uses a separate
256-path check with a critical value of 4.25.

## Sensitivity to the starting hour

These comparisons restart both strategies with the usual 168-hour warm-up
after dropping the first few days of every path. All runs end at the same
time, so later starts have fewer scored hours. The windows overlap. The
48, 96 and 144 hour offsets informed development. The other offsets were
checked after selecting the rule.

| Hours dropped | Scored hours per path | Change vs v1 | Change vs v1 at double costs |
| ---: | ---: | ---: | ---: |
| 0 | 336 | +0.0542 | +0.0816 |
| 24 | 312 | −0.0386 | −0.0073 |
| 48 | 288 | +0.0269 | +0.0519 |
| 72 | 264 | −0.0022 | +0.0248 |
| 96 | 240 | +0.0013 | +0.0247 |
| 120 | 216 | −0.0205 | +0.0008 |
| 144 | 192 | +0.0063 | +0.0304 |

## Reproduce

Run these commands from the strategy branch with Node.js 22.18 or newer.
The comparisons each run both strategies twice to check determinism.

```sh
git worktree add --detach ../sharpe-base f83ba547fbf010c83d6a652a8b9ab4e321239422
git worktree add --detach ../sharpe-v1 be6cafb21c066e210901d9c6b3da2877696da462
node tools/backtest.mjs --head ../sharpe-base/strategy
node tools/backtest.mjs --head ../sharpe-v1/strategy
```
