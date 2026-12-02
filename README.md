# Linxi-June/token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Linxi-June/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Linxi-June/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar, model **radar-2**. It scans the full DefiLlama snapshot (758 protocols), ranks all 198 rankable pre-token protocols by implied value, and gives each one a concrete seven-step farm plan. The implied value is peer-calibrated: each protocol is priced at the median market-cap / TVL the market actually pays for live-token protocols in its own category, adjusted for seven-day TVL momentum and for how long it has run at scale with no token. Protocols whose token already trades are set aside as the calibration peer set, never ranked. The dashboard is a single static page (search, category / chain / segment filters, five sort orders, a per-protocol detail view with the model's arithmetic and the farm plan, the live peer tables, and the methodology in the open).

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

Needs Node.js 22.18 or later; standard library only. The program writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` into the output directory.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
