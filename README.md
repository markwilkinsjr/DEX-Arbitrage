# Simple Dex Arbitrage

This code base was created as part of an intermediate solidity tutorial available here:

https://jamesbachini.com/dex-arbitrage/


## Disclaimer
Note the code is provided for educational purposes, is unaudited and not fit for financial transactions. Use it to experiment with and build your own strategies. A technical support call center is not available if you get funds stuck so make sure to test the recover.js script before doing anything else. Use on a testnet with play money or with funds you are willing to lose.

## Setup Instructions
Edit the .env-example.txt file and add a private key, create one using this script if necessary:-
https://github.com/jamesbachini/Ethers-Vanity-Address

Build using the following commands:

```shell
git clone https://github.com/jamesbachini/DEX-Arbitrage.git
cd DEX-Arbitrage
mv .env-example.txt .env
npm install
npx hardhat run --network aurora .\scripts\deploy.js
```

Then add the arbContract deployment address to config/aurora.json edit the base assets and move the funds across to the the arbContract address.

Then to execute run:-

```shell
npx hardhat run --network aurora .\scripts\deploy.js
```

Finally to recover any funds use the script.

```shell
npx hardhat run --network aurora .\scripts\deploy.js
```

## Profitability logging

`scripts/trade.js` and `scripts/instatrade.js` now log every arbitrage check to
`data/<network>TradeLog.csv`, and periodic on-chain balance snapshots to
`data/<network>BalanceLog.csv` (see `scripts/lib/logger.js`). Each row in the
trade log records the route, trade size, estimated return, and what happened
to it.

Before sending a trade, an opportunity that clears `minBasisPointsPerTrade`
now also gets `estimateGas` called against it and its gas cost priced into
the base token (`scripts/lib/gas.js`, using the trade's own router's
`getAmountsOut` to convert from the chain's wrapped native asset — configured
per network as `nativeWrappedToken` — so no external price feed is needed).
Only opportunities that are still profitable *after* subtracting that gas
cost are actually traded. A route is logged as one of:

- `below_threshold` — raw return didn't clear `minBasisPointsPerTrade`
- `unprofitable_after_gas` — cleared the threshold, but gas would have eaten the profit (skipped)
- `gas_estimate_failed` — `estimateGas` reverted, i.e. the trade would have failed on-chain (skipped)
- `gas_unknown` — couldn't price gas in the base token (no derivable pair) — skipped rather than trading blind
- `opportunity` — profitable net of gas, so it was traded
- `executed` / `failed` — the actual on-chain result, with real gas used

Once you've let a bot run for a while, summarize what it found with:

```shell
node scripts/analyzeProfit.js aurora
# or
node scripts/analyzeProfit.js fantom
```

This reports how many opportunities cleared the profit threshold vs. were
actually profitable net of gas, how many trades executed vs. reverted, the
estimated potential profit (both pre-gas and net-of-gas) from qualifying
opportunities, gas spent, and the realized on-chain balance drift since the
bot started — i.e. whether the strategy has actually been profitable.
Figures are in each token's raw on-chain units since no price feed is wired
in; the bps columns are the decimals-agnostic way to compare across tokens.

### Running tally

`analyzeProfit.js` re-reads the whole CSV history every time, which is fine
for a periodic deep-dive but gets slower as the logs grow. `scripts/lib/logger.js`
also maintains a small `data/<network>Tally.json` incrementally — updated on
every single logged check, no re-scanning — so you can check in on live
progress instantly:

```shell
node scripts/tally.js aurora
# or
node scripts/tally.js fantom
```

It prints the same kind of breakdown (checks by outcome, net-of-gas profit
by base token, latest realized balances) straight from that running total.
Delete the `Tally.json` file if you ever want to reset the running count
without touching the underlying CSV history.

More info and solidity tutorials on my blog at https://jamesbachini.com
