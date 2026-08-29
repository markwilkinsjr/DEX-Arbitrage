# Hermes — scheduled arbitrage sweeps via GitHub Actions

Hermes runs the same dual-DEX arbitrage strategy as `scripts/trade.js`
(`Arb.sol`'s `dualDexTrade`), but as a **single bounded pass** instead of
an infinite loop — the shape GitHub Actions needs, since a scheduled
workflow spins up a fresh runner, executes, and exits.

- `scripts/hermes.js` — one sweep through `config/<network>.json`'s
  `routes`, submitting any trade that clears `minBasisPointsPerTrade`.
- `.github/workflows/hermes.yml` — runs that sweep on a cron schedule
  (every 10 minutes) for both `aurora` and `fantom`, plus a manual
  `workflow_dispatch` trigger for on-demand or dry runs.

## This trades with real funds. Set it up deliberately.

1. **Deploy and fund the Arb contract first** (see the main `README.md`)
   on whichever network(s) you want Hermes to sweep. Hermes trades out of
   whatever balance the deployed `arbContract` already holds — it does not
   move funds into it.
2. **Add the repo secret** `HERMES_PRIVATE_KEY` (Settings → Secrets and
   variables → Actions) — the same private key you'd put in `.env`, i.e.
   the contract owner's key. It is only ever read into the job's
   environment, never written to a file or logged.
3. **The schedule only fires once this workflow is on the default branch.**
   Merging this PR is what turns automatic trading on — pushing to a
   feature branch does not.
4. **Test with a dry run before that merge matters**: use *Actions →
   Hermes Trading Bot → Run workflow*, pick a network, leave "Dry run"
   checked. It quotes and logs opportunities without submitting any
   transaction.
5. Optional repo **variables** (Settings → Secrets and variables → Actions
   → Variables), read by the scheduled (non-manual) runs:
   - `HERMES_DRY_RUN` = `true` — keep the schedule itself in dry-run mode
     until you're confident, instead of only testing via manual dispatch.
   - `HERMES_MAX_ROUTES` = e.g. `20` — cap how many of the configured
     routes each run checks, to bound run time and RPC calls.

## Known risk in the current config

`config/aurora.json` has `minBasisPointsPerTrade: 0` — meaning any
quoted profit greater than zero, even a few wei, clears the threshold.
`Arb.sol`'s `require(endBalance > startBalance)` stops a trade from
losing the *base asset itself*, but neither that check nor Hermes
accounts for **gas cost**, so a trade can be "profitable" on-chain while
still costing more in gas than it nets. Consider raising
`minBasisPointsPerTrade` in the config before relying on this for real
money — that's a trading-parameter decision left to you rather than
something changed here.

## Logs

Each run appends a JSON summary line to `data/<network>HermesLog.txt`
(gitignored — a fresh checkout each run means these don't persist between
workflow runs) and also uploads it as a workflow run artifact so you can
inspect past sweeps from the Actions UI.
