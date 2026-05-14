// scripts-extra/oracle-equity-accrual.js
// Pueblos Unidos 2 - Chainlink Keepers / Gelato Automation
// Automatically triggers equity accrual for active residents

const { ethers } = require("hardhat");
const fs = require("fs");

// Configuration
const CHECK_INTERVAL_SECONDS = 3600; // Check every hour
const BATCH_SIZE = 50; // Number of residents per batch

async function main() {
  console.log("=".repeat(60));
  console.log("PUEBLOS UNIDOS 2 - ORACLE EQUITY ACCRUAL");
  console.log("=".repeat(60));

  const [operator] = await ethers.getSigners();
  console.log("\n📋 Operator:", await operator.getAddress());

  // Load addresses
  let addresses;
  try {
    const deploymentsFile = fs.readFileSync("./deployments.json", "utf8");
    const deployments = JSON.parse(deploymentsFile);
    addresses = deployments.addresses;
    console.log("✅ Loaded deployment addresses");
  } catch (error) {
    console.error("❌ Could not load deployments.json. Run deploy script first.");
    process.exit(1);
  }

  // Initialize contracts
  const residenceEquity = await ethers.getContractAt("ResidenceEquity", addresses.ResidenceEquity);
  const dao = await ethers.getContractAt("PuebloUnidosDAO", addresses.DAO);

  console.log("\n📦 Contracts:");
  console.log(`   ResidenceEquity: ${addresses.ResidenceEquity}`);
  console.log(`   DAO: ${addresses.DAO}`);

  // Parse command line
  const args = process.argv.slice(2);
  const mode = args[0] || "once";

  switch (mode) {
    case "once":
      await runOnce(residenceEquity);
      break;
    case "daemon":
      await runDaemon(residenceEquity);
      break;
    case "register-keeper":
      await registerKeeper(residenceEquity, dao, operator);
      break;
    case "help":
    default:
      printHelp();
  }
}

async function runOnce(residenceEquity) {
  console.log("\n🔍 Running one-time equity accrual check...");

  // In production: query active residents from subgraph or contract
  // For demo: simulate with known addresses

  const activeResidents = await getActiveResidents(residenceEquity);

  if (activeResidents.length === 0) {
    console.log("   No active residents found.");
    return;
  }

  console.log(`   Found ${activeResidents.length} active residents.`);

  // Process in batches
  for (let i = 0; i < activeResidents.length; i += BATCH_SIZE) {
    const batch = activeResidents.slice(i, i + BATCH_SIZE);
    console.log(`   Processing batch ${Math.floor(i / BATCH_SIZE) + 1} (${batch.length} residents)...`);

    try {
      const tx = await residenceEquity.batchClaimEquity(batch);
      await tx.wait();
      console.log(`   ✅ Batch complete: ${tx.hash}`);
    } catch (error) {
      console.error(`   ❌ Batch failed: ${error.message}`);
      // Continue with next batch
    }
  }

  console.log("\n✅ Equity accrual complete.");
}

async function runDaemon(residenceEquity) {
  console.log(`\n🔄 Running daemon mode (interval: ${CHECK_INTERVAL_SECONDS} seconds)`);
  console.log("   Press Ctrl+C to stop.\n");

  while (true) {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] Running equity accrual...`);

    try {
      await runOnce(residenceEquity);
    } catch (error) {
      console.error(`   Error: ${error.message}`);
    }

    console.log(`   Waiting ${CHECK_INTERVAL_SECONDS} seconds...\n`);
    await sleep(CHECK_INTERVAL_SECONDS * 1000);
  }
}

async function registerKeeper(residenceEquity, dao, operator) {
  console.log("\n🔗 Registering Chainlink Keeper...");

  // In production: register with Chainlink Keepers registry
  // This requires a Keeper Registry contract address

  console.log("   ⚠️ Chainlink Keeper registration requires:");
  console.log("      1. Keeper Registry contract address");
  console.log("      2. LINK token approval");
  console.log("      3. Upkeep registration fee");

  console.log("\n   Example registration parameters:");
  console.log("   - Target contract:", residenceEquity.address);
  console.log("   - Method: batchClaimEquity(address[])");
  console.log("   - Trigger: Cron (0 * * * *) - every hour");
  console.log("   - Gas limit: 500,000");

  // Simulated registration
  console.log("\n   📝 To register, run:");
  console.log("   npx hardhat run scripts/register-keeper.js --network mainnet");

  // Check if contract has ORACLE_ROLE
  const ORACLE_ROLE = await residenceEquity.ORACLE_ROLE();
  const hasRole = await residenceEquity.hasRole(ORACLE_ROLE, operator.address);

  if (hasRole) {
    console.log("   ✅ Operator has ORACLE_ROLE");
  } else {
    console.log("   ⚠️ Operator does NOT have ORACLE_ROLE. Grant with:");
    console.log(`   await residenceEquity.grantRole(ORACLE_ROLE, "${operator.address}")`);
  }
}

async function getActiveResidents(residenceEquity) {
  // In production: query subgraph or emit events index
  // This is a placeholder - actual implementation would query an indexer

  // For demo, return empty array
  // In production, you would:
  // 1. Query The Graph subgraph for active residents
  // 2. Or maintain an on-chain list (expensive)
  // 3. Or use events to track active residents off-chain

  console.log("   ⚠️ Getting active residents from on-chain is gas-intensive.");
  console.log("   Recommendation: Use The Graph subgraph for this query.");

  return [];
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function printHelp() {
  console.log(`
╔══════════════════════════════════════════════════════════════════╗
║                    ORACLE EQUITY ACCRUAL - HELP                   ║
╚══════════════════════════════════════════════════════════════════╝

USAGE:
  npm run oracle-equity-accrual -- <mode>

MODES:
  once                Run once and exit
  daemon              Run continuously (every hour)
  register-keeper     Register with Chainlink Keepers
  help                Show this help

EXAMPLES:
  npm run oracle-equity-accrual -- once
  npm run oracle-equity-accrual -- daemon
  npm run oracle-equity-accrual -- register-keeper

REQUIREMENTS:
  - Chainlink Keepers or Gelato for production automation
  - The Graph subgraph for active resident tracking
  - ORACLE_ROLE granted to the keeper address
`);
}

// Execute
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ Oracle script failed:", error);
    process.exit(1);
  });