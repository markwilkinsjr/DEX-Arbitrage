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

const OPPORTUNITY_HEADER = 'timestamp,network,status,router1,router2,token1,token2,tradeSize,amtBack,estProfit,estProfitBps,txHash,gasUsed,gasCostWei,error';

// status: 'opportunity' (met profit threshold), 'below_threshold', 'executed', 'failed'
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
    fields.txHash || '',
    fields.gasUsed !== undefined ? fields.gasUsed.toString() : '',
    fields.gasCostWei !== undefined ? fields.gasCostWei.toString() : '',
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
