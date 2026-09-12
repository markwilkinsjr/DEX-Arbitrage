const hre = require("hardhat");
const fs = require("fs");
const logger = require("./lib/logger");
const { convertGasCostToToken } = require("./lib/gas");
require("dotenv").config();

let config,arb,owner,inTrade,balances;
const network = hre.network.name;
if (network === 'aurora') config = require('./../config/aurora.json');
if (network === 'fantom') config = require('./../config/fantom.json');

console.log(`Loaded ${config.routes.length} routes`);

const main = async () => {
  await setup();
  // Scale when using own node
  //[0,0,0,0,0,0,0,0,0].forEach(async (v,i) => {
  //  await new Promise(r => setTimeout(r, i*1000));
  //  await lookForDualTrade();
  //});
  await lookForDualTrade();
}

const searchForRoutes = () => {
  const targetRoute = {};
  targetRoute.router1 = config.routers[Math.floor(Math.random()*config.routers.length)].address;
  targetRoute.router2 = config.routers[Math.floor(Math.random()*config.routers.length)].address;
  targetRoute.token1 = config.baseAssets[Math.floor(Math.random()*config.baseAssets.length)].address;
  targetRoute.token2 = config.tokens[Math.floor(Math.random()*config.tokens.length)].address;
  return targetRoute;
}

let goodCount = 0;
const useGoodRoutes = () => {
  const targetRoute = {};
  const route = config.routes[goodCount];
  goodCount += 1;
  if (goodCount >= config.routes.length) goodCount = 0;
  targetRoute.router1 = route[0];
  targetRoute.router2 = route[1];
  targetRoute.token1 = route[2];
  targetRoute.token2 = route[3];
  return targetRoute;
}

const lookForDualTrade = async () => {
  let targetRoute;
  if (config.routes.length > 0) {
    targetRoute = useGoodRoutes();
  } else {
    targetRoute = searchForRoutes();
  }
  try {
    let tradeSize = balances[targetRoute.token1].balance;
    const amtBack = await arb.estimateDualDexTrade(targetRoute.router1, targetRoute.router2, targetRoute.token1, targetRoute.token2, tradeSize);
    const multiplier = ethers.BigNumber.from(config.minBasisPointsPerTrade+10000);
    const sizeMultiplied = tradeSize.mul(multiplier);
    const divider = ethers.BigNumber.from(10000);
    const profitTarget = sizeMultiplied.div(divider);
    if (!config.routes.length > 0) {
      fs.appendFile(`./data/${network}RouteLog.txt`, `["${targetRoute.router1}","${targetRoute.router2}","${targetRoute.token1}","${targetRoute.token2}"],`+"\n", function (err) {});
    }
    const meetsThreshold = amtBack.gt(profitTarget);
    let shouldTrade = false;
    if (!tradeSize.isZero()) {
      const estProfit = amtBack.sub(tradeSize);
      const estProfitBps = estProfit.mul(10000).div(tradeSize);
      const logFields = {
        router1: targetRoute.router1,
        router2: targetRoute.router2,
        token1: targetRoute.token1,
        sym1: balances[targetRoute.token1].sym,
        token2: targetRoute.token2,
        tradeSize,
        amtBack,
        estProfit,
        estProfitBps,
      };
      if (!meetsThreshold) {
        logFields.status = 'below_threshold';
      } else {
        // The raw return clears minBasisPointsPerTrade, but that ignores gas.
        // Estimate what this trade will actually cost to send and only
        // proceed if the return still beats it.
        try {
          const gasEstimate = await arb.connect(owner).estimateGas.dualDexTrade(targetRoute.router1, targetRoute.router2, targetRoute.token1, targetRoute.token2, tradeSize);
          const gasPrice = await ethers.provider.getGasPrice();
          const gasCostWei = gasEstimate.mul(gasPrice);
          const gasCostInToken1 = await convertGasCostToToken(ethers, config, targetRoute.router1, gasCostWei, targetRoute.token1);
          logFields.gasEstimate = gasEstimate;
          logFields.gasPriceWei = gasPrice;
          logFields.gasCostWei = gasCostWei;
          if (gasCostInToken1 === null) {
            // Can't price gas in token1 terms (no derivable pair) - don't
            // assume it's covered, skip rather than trade blind.
            logFields.status = 'gas_unknown';
          } else {
            const netProfit = estProfit.sub(gasCostInToken1);
            logFields.gasCostInToken1 = gasCostInToken1;
            logFields.netProfit = netProfit;
            logFields.netProfitBps = netProfit.mul(10000).div(tradeSize);
            if (netProfit.gt(0)) {
              logFields.status = 'opportunity';
              shouldTrade = true;
            } else {
              logFields.status = 'unprofitable_after_gas';
            }
          }
        } catch (gasErr) {
          // estimateGas failing usually means the trade would revert on-chain.
          logFields.status = 'gas_estimate_failed';
          logFields.error = (gasErr && gasErr.message) || String(gasErr);
        }
      }
      logger.logOpportunity(network, logFields);
    }
    if (shouldTrade) {
      await dualTrade(targetRoute.router1,targetRoute.router2,targetRoute.token1,targetRoute.token2,tradeSize);
    } else {
      await lookForDualTrade();
    }
  } catch (e) {
    console.log(e);
    await lookForDualTrade();	
  }
}

const dualTrade = async (router1,router2,baseToken,token2,amount) => {
  if (inTrade === true) {
    await lookForDualTrade();	
    return false;
  }
  try {
    inTrade = true;
    console.log('> Making dualTrade...');
    const tx = await arb.connect(owner).dualDexTrade(router1, router2, baseToken, token2, amount); //{ gasPrice: 1000000000003, gasLimit: 500000 }
    const receipt = await tx.wait();
    const gasPrice = receipt.effectiveGasPrice || tx.gasPrice;
    logger.logOpportunity(network, {
      status: 'executed',
      router1, router2, token1: baseToken, sym1: balances[baseToken].sym, token2,
      tradeSize: amount,
      txHash: receipt.transactionHash,
      gasUsed: receipt.gasUsed,
      gasCostWei: gasPrice ? receipt.gasUsed.mul(gasPrice) : undefined,
    });
    inTrade = false;
    await lookForDualTrade();
  } catch (e) {
    console.log(e);
    logger.logOpportunity(network, {
      status: 'failed',
      router1, router2, token1: baseToken, sym1: balances[baseToken].sym, token2,
      tradeSize: amount,
      error: (e && e.message) || String(e),
    });
    inTrade = false;
    await lookForDualTrade();
  }
}

const setup = async () => {
  [owner] = await ethers.getSigners();
  console.log(`Owner: ${owner.address}`);
  const IArb = await ethers.getContractFactory('Arb');
  arb = await IArb.attach(config.arbContract);
  balances = {};
  for (let i = 0; i < config.baseAssets.length; i++) {
    const asset = config.baseAssets[i];
    const interface = await ethers.getContractFactory('WETH9');
    const assetToken = await interface.attach(asset.address);
    const balance = await assetToken.balanceOf(config.arbContract);
    console.log(asset.sym, balance.toString());
    balances[asset.address] = { sym: asset.sym, balance, startBalance: balance };
  }
  setTimeout(() => {
    setInterval(() => {
      logResults();
    }, 600000);
    logResults();
  }, 120000);
}

const logResults = async () => {
  console.log(`############# LOGS #############`);
    for (let i = 0; i < config.baseAssets.length; i++) {
    const asset = config.baseAssets[i];
    const interface = await ethers.getContractFactory('WETH9');
    const assetToken = await interface.attach(asset.address);
    balances[asset.address].balance = await assetToken.balanceOf(config.arbContract);
    const diff = balances[asset.address].balance.sub(balances[asset.address].startBalance);
    const basisPoints = balances[asset.address].startBalance.isZero() ? ethers.BigNumber.from(0) : diff.mul(10000).div(balances[asset.address].startBalance);
    console.log(`#  ${asset.sym}: ${basisPoints.toString()}bps`);
    logger.logBalance(network, {
      sym: asset.sym,
      address: asset.address,
      balance: balances[asset.address].balance,
      startBalance: balances[asset.address].startBalance,
      diff,
      bps: basisPoints,
    });
  }
}

process.on('uncaughtException', function(err) {
  console.log('UnCaught Exception 83: ' + err);
  console.error(err.stack);
  fs.appendFile('./critical.txt', err.stack, function(){ });
});

process.on('unhandledRejection', (reason, p) => {
  console.log('Unhandled Rejection at: '+p+' - reason: '+reason);
});

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
