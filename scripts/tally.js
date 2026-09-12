// Prints the running tally for a network - a scoreboard maintained
// incrementally by scripts/lib/logger.js as trade.js/instatrade.js run
// (data/<network>Tally.json), so checking in is instant even once the CSV
// logs have grown large. Run with plain node, no hardhat/network needed:
//
//   node scripts/tally.js aurora
//   node scripts/tally.js fantom
//
// For the full breakdown (every route, every check) see analyzeProfit.js
// instead - this is the "how's it doing right now" quick look.
const { readTally } = require('./lib/logger');

const network = process.argv[2];
if (!network) {
  console.log('Usage: node scripts/tally.js <network>');
  process.exit(1);
}

const tally = readTally(network);

if (!tally.firstSeenAt) {
  console.log(`No tally yet for "${network}".`);
  console.log(`Run "npx hardhat run --network ${network} scripts/trade.js" (or instatrade.js) to start one.`);
  process.exit(0);
}

console.log(`\n=== ${network} running tally ===`);
console.log(`(tracking since ${tally.firstSeenAt}, last updated ${tally.lastUpdatedAt})\n`);

const t = tally.trades;
console.log(`Checks logged: ${t.checks}`);
console.log(`  below threshold:            ${t.belowThreshold}`);
console.log(`  gas would've eaten profit:  ${t.unprofitableAfterGas}`);
console.log(`  gas estimate failed:        ${t.gasEstimateFailed}`);
console.log(`  gas cost unpriceable:       ${t.gasUnknown}`);
console.log(`  profitable net of gas:      ${t.opportunities}`);
console.log(`Executed: ${t.executed}   Failed: ${t.failed}`);
console.log(`Total gas spent (executed + failed txs): ${t.totalGasCostWei} wei`);

const tokens = Object.entries(t.byToken);
if (tokens.length > 0) {
  console.log(`\nNet-of-gas potential profit by base token (raw units):`);
  tokens.forEach(([addr, s]) => {
    const label = s.sym ? s.sym.toUpperCase() : addr;
    console.log(`  ${label}: ${s.opportunities} opportunities, netProfit=${s.netProfitSum} (pre-gas was ${s.estProfitSum})`);
  });
} else {
  console.log(`\nNo opportunities have been profitable net of gas yet.`);
}

const balances = Object.entries(tally.balances);
if (balances.length > 0) {
  console.log(`\nLatest realized on-chain balances vs. their starting balance:`);
  balances.forEach(([addr, b]) => {
    const label = b.sym ? b.sym.toUpperCase() : addr;
    console.log(`  ${label}: diff=${b.diff} raw units (${b.bps} bps) as of ${b.lastUpdatedAt}`);
  });
} else {
  console.log(`\nNo balance snapshots yet - the first one lands ~2 minutes after the bot starts.`);
}

console.log('');
