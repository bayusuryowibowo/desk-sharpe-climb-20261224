# Pricing a possible return to the position

A daily check compares the price with an earlier anchor. Even a correct
warning can arrive after the adverse move, just before a rebound. V5
prices the cost of rebuilding the position inside the joint optimizer.
A warning by itself never forces an exit.

## Inputs and timing

Update [active forecasts](trend-end.md) after each close and before
starting any new ones. At each scheduled decision or stress switch take
the most recent update matching the held side on a fresh bar. Let r be
its probability of failing the next daily check. An observed failure
gives r = 1 and a pass gives r = 0 for this decision. Without a valid
match use 1 as a neutral multiplier so only the forward view matters.

Estimate the probability a of losing over the next 24 hours from the
current blended hourly drift m and volatility s. For held side d in
{-1, 1}, use the Gaussian CDF at −d m sqrt(24) / s. The score r a
combines two related signals. It is a heuristic and has no joint
probability calibration.

## V5 execution

Let k be the existing per-hour trading penalty, based on fee, slippage
and estimated impact with a 25% buffer. Add a reserve k (1 − r a)
for a move against the held side. A likely recovery keeps the reserve
high. Strong evidence of both failure and further losses releases it.
The optimizer can hold, trim, close or reverse while accounting for
hedges and the gross constraint. The reserve applies through a reversal.

For a change u, add half the reserve to the absolute trade coefficient
and d times that half to the return coefficient. The incremental penalty
is the reserve times max(0, −d u). An increase in the held direction or
a new position from zero has no added charge. The backtester debits only
the actual modeled costs at the next open.

## V5 public replay

Across 32 paths the net Sharpe moved from 7.170 to 7.178 and from 6.297
to 6.363 under doubled costs. Turnover fell 5.33%. Normal-cost Sharpe
on the 16 odd evaluation paths declined from 8.072 to 8.051. On those
paths the portions V5 kept after V4 reductions contributed an average
of 0.54 basis points gross over up to 24 hours, positive on six paths.
These paths have appeared in previous research. The paired statistic
against the campaign base was 1.088, below 4.216. V5 remains experimental.


## V6 volatility adjustment

The next-hour market volatility relative to its usual level is
sqrt(hm × scale), using the fitted GARCH multiplier hm and the current
trend variance multiplier (or squared stress multiplier during stress).
Exclude the intraday profile. Linearly map ratios from 0.8 to 1.6 to
pressure p between zero and one, clipping beyond both endpoints. Each
decision uses only bars available at that close.

With k as above and e = k (2 − r a), use these marginal penalties.

| Trade | Penalty |
| --- | --- |
| Open from flat | k (1 + 0.08 p) |
| Increase the same side | k (1.08 + 0.20 p) |
| Reduce the first 75% | e (1 − 0.15 p) |
| Close the final 25% | e (1.20 − 0.20 p) |

The inverse experiment on this branch uses 1 − p in all four formulas
to reverse their response to volatility while preserving the ranges.

The closing region begins at one quarter of the weight held immediately
before each decision. The penalty is continuous in quantity and its
slope changes at this boundary. This lets the optimizer stop partway
or close entirely. A reversal pays for reducing and closing the previous
side plus opening the opposite side. The optimizer compares the best
weight on each side against liquidation, since the gross bonus can
make the marginal price of absolute exposure negative. The engine
debits the actual opening fees, slippage and impact on traded size.
