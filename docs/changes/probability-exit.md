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

## Execution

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

## Public replay

Across 32 paths the net Sharpe moved from 7.170 to 7.178 and from 6.297
to 6.363 under doubled costs. Turnover fell 5.33%. Normal-cost Sharpe
on the 16 odd evaluation paths declined from 8.072 to 8.051. On those
paths the portions V5 kept after V4 reductions contributed an average
of 0.54 basis points gross over up to 24 hours, positive on six paths.
These paths have appeared in previous research. The paired statistic
against the campaign base was 1.088, below 4.216. V5 remains experimental.

## V7 cross-asset forecast weighting

For each asset, compute the absolute blended forecast less two buffered
trading costs amortized over the existing holding horizon. For a holding
aligned with that forecast, use zero in this comparison since maintaining
it does not incur an entry charge. Clip the difference at zero and scale
it by sqrt(24) divided by the hourly volatility including market risk.

Let s be the resulting score and c the mean score across assets. Multiply
the signed forecast by 1 + 0.25 (s − c) / (0.05 + s + c). The 0.05 floor
keeps small differences from dominating when all signals are weak. This
preserves the forecast sign and changes the relative allocation without
requiring a fixed number of positions. The existing transaction penalties
and covariance model still price each proposed weight change. This score
is a heuristic and uses the same forecast as V5.
