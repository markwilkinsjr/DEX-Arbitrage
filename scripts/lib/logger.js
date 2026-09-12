const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '..', '..', 'data');

const csvEscape = (v) => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const appendRow = (filePath, header, cells) => {
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, header + '\n');
  }
  const row = cells.map(csvEscape).join(',');
  fs.appendFile(filePath, row + '\n', (err) => {
    if (err) console.log(`Log write failed for ${filePath}: ${err}`);
  });
};

// --- Running tally -----------------------------------------------------
// A small JSON file kept up to date on every log call so you can check
// current standing instantly (scripts/tally.js) without re-scanning the
// whole CSV history. logOpportunity()/logBalance() below call these
// automatically - nothing else needs to opt in.

const tallyPath = (network) => path.join(dataDir, `${network}Tally.json`);

const emptyTally = (network) => ({
  network,
  firstSeenAt: null,
  lastUpdatedAt: null,
  trades: {
    checks: 0,
    belowThreshold: 0,
    unprofitableAfterGas: 0,
    gasEstimateFailed: 0,
    gasUnknown: 0,
    opportunities: 0,
    executed: 0,
    failed: 0,
    totalGasCostWei: '0',
    byToken: {},
  },
  balances: {},
});

const readTally = (network) => {
  const p = tallyPath(network);
  if (!fs.existsSync(p)) return emptyTally(network);
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    return emptyTally(network);
  }
};

const writeTally = (network, tally) => {
  fs.writeFileSync(tallyPath(network), JSON.stringify(tally, null, 2));
};

const toBigInt = (v) => {
  try { return BigInt(v === undefined || v === null || v === '' ? '0' : v.toString()); } catch (e) { return 0n; }
};

const STATUS_TO_TALLY_KEY = {
  below_threshold: 'belowThreshold',
  unprofitable_after_gas: 'unprofitableAfterGas',
  gas_estimate_failed: 'gasEstimateFailed',
  gas_unknown: 'gasUnknown',
  opportunity: 'opportunities',
  executed: 'executed',
  failed: 'failed',
};

const updateTradeTally = (network, fields) => {
  const tally = readTally(network);
  const now = new Date().toISOString();
  if (!tally.firstSeenAt) tally.firstSeenAt = now;
  tally.lastUpdatedAt = now;

  const t = tally.trades;
  t.checks += 1;
  const key = STATUS_TO_TALLY_KEY[fields.status];
  if (key) t[key] = (t[key] || 0) + 1;

  if (fields.gasCostWei !== undefined) {
    t.totalGasCostWei = (toBigInt(t.totalGasCostWei) + toBigInt(fields.gasCostWei)).toString();
  }

  if (fields.status === 'opportunity' && fields.token1) {
    if (!t.byToken[fields.token1]) {
      t.byToken[fields.token1] = { sym: fields.sym1 || null, opportunities: 0, estProfitSum: '0', netProfitSum: '0' };
    }
    const bucket = t.byToken[fields.token1];
    if (fields.sym1) bucket.sym = fields.sym1;
    bucket.opportunities += 1;
    if (fields.estProfit !== undefined) bucket.estProfitSum = (toBigInt(bucket.estProfitSum) + toBigInt(fields.estProfit)).toString();
    if (fields.netProfit !== undefined) bucket.netProfitSum = (toBigInt(bucket.netProfitSum) + toBigInt(fields.netProfit)).toString();
  }

  writeTally(network, tally);
};

const updateBalanceTally = (network, fields) => {
  const tally = readTally(network);
  const now = new Date().toISOString();
  if (!tally.firstSeenAt) tally.firstSeenAt = now;
  tally.lastUpdatedAt = now;

  tally.balances[fields.address] = {
    sym: fields.sym || null,
    balance: fields.balance !== undefined ? fields.balance.toString() : undefined,
    startBalance: fields.startBalance !== undefined ? fields.startBalance.toString() : undefined,
    diff: fields.diff !== undefined ? fields.diff.toString() : undefined,
    bps: fields.bps !== undefined ? fields.bps.toString() : undefined,
    lastUpdatedAt: now,
  };

  writeTally(network, tally);
};

// --- CSV logs ------------------------------------------------------------

const OPPORTUNITY_HEADER = 'timestamp,network,status,router1,router2,token1,sym1,token2,tradeSize,amtBack,estProfit,estProfitBps,gasEstimate,gasUsed,gasPriceWei,gasCostWei,gasCostInToken1,netProfit,netProfitBps,txHash,error';

// status: 'opportunity' (met profit threshold and still profitable net of gas),
// 'below_threshold' (raw return doesn't clear minBasisPointsPerTrade),
// 'unprofitable_after_gas' (cleared the threshold but gas would eat the profit),
// 'gas_estimate_failed' (couldn't estimate gas - trade would likely revert),
// 'gas_unknown' (couldn't price gas in token1 terms - no direct/derivable pair),
// 'executed', 'failed'
const logOpportunity = (network, fields) => {
  const filePath = path.join(dataDir, `${network}TradeLog.csv`);
  appendRow(filePath, OPPORTUNITY_HEADER, [
    new Date().toISOString(),
    network,
    fields.status || '',
    fields.router1 || '',
    fields.router2 || '',
    fields.token1 || '',
    fields.sym1 || '',
    fields.token2 || '',
    fields.tradeSize !== undefined ? fields.tradeSize.toString() : '',
    fields.amtBack !== undefined ? fields.amtBack.toString() : '',
    fields.estProfit !== undefined ? fields.estProfit.toString() : '',
    fields.estProfitBps !== undefined ? fields.estProfitBps.toString() : '',
    fields.gasEstimate !== undefined ? fields.gasEstimate.toString() : '',
    fields.gasUsed !== undefined ? fields.gasUsed.toString() : '',
    fields.gasPriceWei !== undefined ? fields.gasPriceWei.toString() : '',
    fields.gasCostWei !== undefined ? fields.gasCostWei.toString() : '',
    fields.gasCostInToken1 !== undefined ? fields.gasCostInToken1.toString() : '',
    fields.netProfit !== undefined ? fields.netProfit.toString() : '',
    fields.netProfitBps !== undefined ? fields.netProfitBps.toString() : '',
    fields.txHash || '',
    fields.error || '',
  ]);
  updateTradeTally(network, fields);
};

const BALANCE_HEADER = 'timestamp,network,sym,address,balance,startBalance,diff,bps';

const logBalance = (network, fields) => {
  const filePath = path.join(dataDir, `${network}BalanceLog.csv`);
  appendRow(filePath, BALANCE_HEADER, [
    new Date().toISOString(),
    network,
    fields.sym || '',
    fields.address || '',
    fields.balance !== undefined ? fields.balance.toString() : '',
    fields.startBalance !== undefined ? fields.startBalance.toString() : '',
    fields.diff !== undefined ? fields.diff.toString() : '',
    fields.bps !== undefined ? fields.bps.toString() : '',
  ]);
  updateBalanceTally(network, fields);
};

module.exports = { logOpportunity, logBalance, readTally };
