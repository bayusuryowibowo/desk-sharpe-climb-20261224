# Sharpe Climb · December 24, 2026

[![make.fun competition](https://make.fun/badge/desk-sharpe-climb-20261224.svg)](https://make.fun/bounty/desk-sharpe-climb-20261224)
[![Rank](https://make.fun/badge/desk-sharpe-climb-20261224/bayusuryowibowo/desk-sharpe-climb-20261224/rank.svg)](https://make.fun/bounty/desk-sharpe-climb-20261224/leaderboard)
[![Reward](https://make.fun/badge/desk-sharpe-climb-20261224/bayusuryowibowo/desk-sharpe-climb-20261224/reward.svg)](https://make.fun/bounty/desk-sharpe-climb-20261224)

This repository contains a round entry and a proposed change to the
[shared trading strategy](https://github.com/makedotfun/sharpe-climb).
The strategy allocates positions across eight simulated Solana markets
using only completed hourly bars. The desk scores changes after trading costs.

| Branch | Contents |
| --- | --- |
| `main` | The round entry. The kit permits the manifest, license and this README. |
| `strategy` | A working copy of the campaign with the proposed change, its design note, the public samples and the official backtester. |

The two branches have separate histories. Keep them separate so the round
entry stays valid. A local check does not register an entry or earn credit.

## Run the comparison

Use Node.js 22.18 or newer. From a fresh clone of the bundle, run these
commands in the repository root. The backtester needs no package installation.

```sh
git switch strategy
git worktree add --detach ../sharpe-base f83ba547fbf010c83d6a652a8b9ab4e321239422
node tools/backtest.mjs --head ../sharpe-base/strategy
```

Read `DESIGN.md` on the strategy branch for the market rules and the
paired test. The 32 public paths have 168 warm-up and 336 scored hours each.
The desk uses 256 fresh paths and 504 scored hours per path. Public results
are in-sample estimates and say nothing about live trading performance.

## Check the entry

With the `main` branch checked out, run the following from the extracted
competition kit, passing the path to this checkout.

```sh
node cli/makefun.mjs check --kit . --repo ../desk-sharpe-climb-20261224
```

The badges use the intended GitHub location
`bayusuryowibowo/desk-sharpe-climb-20261224`. For a GitHub entry, the desk
also checks the repository owner, the `makefun` topic and a make.fun
homepage. Registration requires a signed entry. A strategy change goes
separately to the [campaign desk](https://make.fun/desk/sharpe-climb).
