# Size the final portfolio using the reference portfolio’s exposure

On the 32 public simulations, the annualized Sharpe ratio rose from **6.700 to
7.085**. The gain survived doubled trading costs. **The paired test did not
pass.** These are development results on synthetic data.

## Decision rule

The reference portfolio already accounts for risk and trading costs. The final
optimizer used to apply a fixed additional risk penalty within each stress
regime. This could shrink an already small portfolio twice. Near the gross
limit, the optimizer had little room to adjust the hedge.

The change in `strategy/joint-book.js` gives the reference portfolio more weight
in the forecast and varies the penalty as that portfolio grows. Let `g` be
the sum of its absolute weights. Let `L` be the current volatility model’s
estimate of the variance multiplier associated with a trend. The model sets
`L = 1` during stress.

```text
scale = clamp(1 + 0.6 × (g² − 0.85²) − 0.5 × (L − 1), 0.5, 1.4)
```

For a fixed mix of assets, variance scales with squared exposure. At neutral
trend and 50% gross, the optimizer charges about 72% of the base risk penalty.
At full gross it charges about 117%. A stronger trend offsets some of the
increase in forecast variance. The same multiplier applies to the market
factor, the individual variances and the covariance of SOL and JITOSOL.

The optimizer weights the reference at twice the normal risk aversion and
charges 1.25 times estimated costs when considering a trade. The backtester
still charges the actual modeled costs. Signals, decision times, next-open
fills, weight precision and the hard gross limit are unchanged.

## Reproduce the comparison

From the `strategy` branch with Node.js 22.18 or newer, run the following once
in a fresh checkout. The base commit is included in the branch history.

```sh
git worktree add --detach ../sharpe-base f83ba547fbf010c83d6a652a8b9ab4e321239422
node tools/backtest.mjs --head ../sharpe-base/strategy
```

The two runs of each strategy agreed on every answer. The backtester pooled
10,752 scored hours after the 168-hour warm-up on each path.

| Public sample metric | Campaign base | Candidate |
| --- | ---: | ---: |
| Annualized Sharpe after costs | 6.700 | 7.085 |
| Annualized Sharpe at twice the costs | 5.699 | 6.134 |
| Mean gross exposure | 54.66% | 57.18% |
| Hours invested | 99.42% | 99.31% |
| Mean hourly turnover | 0.297% | 0.292% |
| Median path Sharpe | 5.634 | 6.110 |
| 10th percentile path Sharpe | −4.035 | −5.131 |

The improvement was uneven. Sharpe rose on 24 of 32 paths, but the lower
tail deteriorated. Omitting one path at a time gave pooled gains between
0.341 and 0.456. These checks reuse the same public paths used to choose
the sizing rule.

The paired gain was 0.3844 against a margin of 0.3350, with a path-clustered
standard error of 0.1298. The resulting statistic was 0.381, below the public
critical value of 4.216. The desk uses a separate 256-path check with a
critical value of 4.25. Only the desk can decide credit.
