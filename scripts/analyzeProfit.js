// Summarizes data/<network>TradeLog.csv and data/<network>BalanceLog.csv into a
// profitability report. Run with plain node, no hardhat/network needed:
//
//   node scripts/analyzeProfit.js aurora
//   node scripts/analyzeProfit.js fantom
//
const fs = require('fs');
const path = require('path');

const network = process.argv[2];
if (!network) {
  console.log('Usage: node scripts/analyzeProfit.js <network>');
  process.exit(1);
}

const dataDir = path.join(__dirname, '..', 'data');
const tradeLogPath = path.join(dataDir, `${network}TradeLog.csv`);
const balanceLogPath = path.join(dataDir, `${network}BalanceLog.csv`);

const parseCsv = (filePath) => {
  if (!fs.existsSync(filePath)) return [];
  const lines = fs.readFileSync(filePath, 'utf8').trim().split('\n');
  if (lines.length < 2) return [];
  const header = lines[0].split(',');
  return lines.slice(1).filter(Boolean).map((line) => {
    const cells = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inQuotes) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') { inQuotes = false; }
        else cur += c;
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        cells.push(cur);
        cur = '';
      } else {
        cur += c;
      }
    }
    cells.push(cur);
    const row = {};
    header.forEach((h, i) => { row[h] = cells[i]; });
    return row;
  });
};

const trades = parseCsv(tradeLogPath);
const balances = parseCsv(balanceLogPath);

if (trades.length === 0 && balances.length === 0) {
  console.log(`No log data yet for network "${network}".`);
  console.log(`Run "npx hardhat run --network ${network} scripts/trade.js" (or instatrade.js) to start collecting data,`);
  console.log(`then re-run this script.`);
  process.exit(0);
}

console.log(`\n=== Arbitrage profitability report: ${network} ===\n`);

const opportunities = trades.filter((t) => t.status === 'opportunity'); // net-of-gas profitable
const belowThreshold = trades.filter((t) => t.status === 'below_threshold');
const unprofitableAfterGas = trades.filter((t) => t.status === 'unprofitable_after_gas');
const gasEstimateFailed = trades.filter((t) => t.status === 'gas_estimate_failed');
const gasUnknown = trades.filter((t) => t.status === 'gas_unknown');
const executed = trades.filter((t) => t.status === 'executed');
const failed = trades.filter((t) => t.status === 'failed');

console.log(`Total checks logged:          ${trades.length}`);
console.log(`  Below profit threshold:     ${belowThreshold.length}`);
console.log(`  Cleared threshold, but gas ate the profit: ${unprofitableAfterGas.length}`);
console.log(`  Gas estimate failed (would likely revert): ${gasEstimateFailed.length}`);
console.log(`  Gas cost couldn't be priced in token terms: ${gasUnknown.length}`);
console.log(`  Profitable net of gas:      ${opportunities.length}`);
console.log(`Trades executed on-chain:     ${executed.length}`);
console.log(`Trades that reverted/failed:  ${failed.length}`);

// Profit grouped by base token, for opportunities that cleared the configured
// threshold AND were still profitable after subtracting estimated gas
// (pre-slippage - the trade may not have actually been sent, e.g. because
// inTrade was already true).
const byToken = {};
opportunities.forEach((o) => {
  const key = o.token1;
  if (!byToken[key]) byToken[key] = { count: 0, estProfit: 0n, netProfit: 0n };
  byToken[key].count += 1;
  try { byToken[key].estProfit += BigInt(o.estProfit || '0'); } catch (e) { /* skip bad row */ }
  try { byToken[key].netProfit += BigInt(o.netProfit || '0'); } catch (e) { /* skip bad row */ }
});

if (Object.keys(byToken).length > 0) {
  console.log(`\nEstimated potential profit, net of gas (raw token units, pre-slippage):`);
  Object.entries(byToken).forEach(([token, stats]) => {
    const gasEaten = stats.estProfit - stats.netProfit;
    console.log(`  ${token}: ${stats.count} opportunities, sum netProfit = ${stats.netProfit.toString()} (pre-gas would have been ${stats.estProfit.toString()}, gas ate ${gasEaten.toString()})`);
  });
} else {
  console.log(`\nNo opportunities were profitable net of gas yet.`);
}

if (unprofitableAfterGas.length > 0) {
  let lostToGas = 0n;
  unprofitableAfterGas.forEach((t) => {
    try { lostToGas += BigInt(t.estProfit || '0'); } catch (e) { /* skip */ }
  });
  console.log(`\n${unprofitableAfterGas.length} trades looked profitable before gas (sum estProfit = ${lostToGas.toString()} raw units) but gas would have wiped that out - correctly skipped.`);
}

// Gas actually spent on executed + failed transactions.
let totalGasCost = 0n;
[...executed, ...failed].forEach((t) => {
  try { totalGasCost += BigInt(t.gasCostWei || '0'); } catch (e) { /* skip */ }
});
if (totalGasCost > 0n) {
  console.log(`\nTotal gas spent across executed/failed trades: ${totalGasCost.toString()} wei`);
}

// Realized, on-chain balance drift from periodic snapshots (ground truth).
if (balances.length > 0) {
  console.log(`\nRealized on-chain balance change (latest snapshot per asset vs its starting balance):`);
  const lastBySym = {};
  balances.forEach((b) => { lastBySym[b.sym] = b; }); // later rows overwrite earlier ones
  Object.values(lastBySym).forEach((b) => {
    console.log(`  ${b.sym}: diff=${b.diff} raw units (${b.bps} bps vs start balance)`);
  });
} else {
  console.log(`\nNo balance snapshots yet - logResults() records one every ~10 minutes while trade.js/instatrade.js is running.`);
}

console.log(`\nNote: figures are in each token's raw on-chain units (decimals vary per token) since`);
console.log(`no price feed is wired up here - the "bps" column is the decimals-agnostic way to compare.\n`);
