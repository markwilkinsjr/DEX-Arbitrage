const hre = require("hardhat");
const fs = require("fs");
require("dotenv").config();

// Hermes: a single-pass arbitrage sweep, built to run from a scheduler
// (GitHub Actions cron) rather than as a long-lived daemon like trade.js.
// Each invocation: loads the deployed Arb contract, walks the configured
// routes once, submits any trade that clears the profit threshold, then
// exits. Re-run it on a schedule to get continuous coverage.

let config, arb, owner;
const network = hre.network.name;
if (network === 'aurora') config = require('./../config/aurora.json');
if (network === 'fantom') config = require('./../config/fantom.json');

if (!config) {
  console.error(`No config found for network "${network}". Use --network aurora or --network fantom.`);
  process.exit(1);
}

// Safety switches, read from the environment so they can be set per
// workflow run without touching code or committed config.
const DRY_RUN = String(process.env.HERMES_DRY_RUN || '').toLowerCase() === 'true';
const MAX_ROUTES = process.env.HERMES_MAX_ROUTES ? parseInt(process.env.HERMES_MAX_ROUTES, 10) : config.routes.length;

const summary = {
  network,
  dryRun: DRY_RUN,
  routesChecked: 0,
  opportunitiesFound: 0,
  tradesSubmitted: 0,
  tradesFailed: 0,
  startedAt: new Date().toISOString(),
};

const main = async () => {
  await setup();
  const routes = config.routes.slice(0, MAX_ROUTES);
  console.log(`Hermes: sweeping ${routes.length} route(s) on ${network}${DRY_RUN ? ' (dry run)' : ''}`);

  for (const route of routes) {
    await checkRoute(route);
  }

  summary.finishedAt = new Date().toISOString();
  console.log('############# HERMES SUMMARY #############');
  console.table([summary]);
  fs.appendFileSync(`./data/${network}HermesLog.txt`, JSON.stringify(summary) + "\n");
};

const checkRoute = async (route) => {
  const [router1, router2, token1, token2] = route;
  summary.routesChecked += 1;
  try {
    const tradeSize = await arb.getBalance(token1);
    if (tradeSize.isZero()) return;

    const amtBack = await arb.estimateDualDexTrade(router1, router2, token1, token2, tradeSize);
    const multiplier = ethers.BigNumber.from(config.minBasisPointsPerTrade + 10000);
    const profitTarget = tradeSize.mul(multiplier).div(10000);

    if (!amtBack.gt(profitTarget)) return;

    summary.opportunitiesFound += 1;
    console.log(`> Opportunity: ${token1} -> ${token2} -> ${token1} via ${router1}/${router2}, size ${tradeSize.toString()}, back ${amtBack.toString()}`);

    if (DRY_RUN) {
      console.log('  (dry run, not submitting)');
      return;
    }

    const tx = await arb.connect(owner).dualDexTrade(router1, router2, token1, token2, tradeSize);
    await tx.wait();
    summary.tradesSubmitted += 1;
    console.log(`  Trade submitted: ${tx.hash}`);
  } catch (e) {
    summary.tradesFailed += 1;
    console.log(`  Route failed: ${e.message || e}`);
  }
};

const setup = async () => {
  [owner] = await ethers.getSigners();
  console.log(`Owner: ${owner.address}`);
  const IArb = await ethers.getContractFactory('Arb');
  arb = await IArb.attach(config.arbContract);
};

process.on('uncaughtException', function (err) {
  console.log('UnCaught Exception: ' + err);
  console.error(err.stack);
  fs.appendFileSync('./critical.txt', err.stack);
});

process.on('unhandledRejection', (reason, p) => {
  console.log('Unhandled Rejection at: ' + p + ' - reason: ' + reason);
});

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
