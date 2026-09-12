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

const OPPORTUNITY_HEADER = 'timestamp,network,status,router1,router2,token1,token2,tradeSize,amtBack,estProfit,estProfitBps,gasEstimate,gasUsed,gasPriceWei,gasCostWei,gasCostInToken1,netProfit,netProfitBps,txHash,error';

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
};

module.exports = { logOpportunity, logBalance };
