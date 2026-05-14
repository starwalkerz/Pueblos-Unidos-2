// scripts/setupInvestors.js
// Pueblos Unidos 2 - Phase 1 Investor GOLD Locking Script
// Allows investors to lock GOLD tokens as collateral for community development

const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

// Configuration
const INVESTORS_CONFIG_PATH = path.join(__dirname, "../config/investors.json");
const LOCK_REPORT_PATH = path.join(__dirname, "../lock-report.json");

// Default lock parameters
const DEFAULT_LOCK_PERIOD_DAYS = 1825; // 5 years
const MIN_LOCK_PERIOD_DAYS = 1095;     // 3 years
const MAX_LOCK_PERIOD_DAYS = 2555;     // 7 years

// Retry configuration
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

async function main() {
  console.log("=".repeat(60));
  console.log("PUEBLOS UNIDOS 2 - INVESTOR GOLD LOCKING");
  console.log("=".repeat(60));

  const [deployer] = await ethers.getSigners();
  const deployerAddress = await deployer.getAddress();
  console.log("\n📋 Executor:", deployerAddress);

  // Load addresses from deployment
  let addresses;
  try {
    const deploymentsFile = fs.readFileSync("./deployments.json", "utf8");
    const deployments = JSON.parse(deploymentsFile);
    addresses = deployments.addresses;
    console.log("✅ Loaded deployment addresses from deployments.json");
  } catch (error) {
    console.error("❌ Could not load deployments.json. Run deploy script first.");
    process.exit(1);
  }

  // Load investors configuration
  let investors;
  try {
    const investorsFile = fs.readFileSync(INVESTORS_CONFIG_PATH, "utf8");
    investors = JSON.parse(investorsFile);
    console.log(`✅ Loaded ${investors.length} investors from config`);
  } catch (error) {
    console.log("⚠️ No investors.json found. Using demo investors.");
    investors = getDemoInvestors();
  }

  // Initialize contracts
  const goldToken = await ethers.getContractAt("GOLDToken", addresses.GOLDToken);
  const lockVault = await ethers.getContractAt("LockVault", addresses.LockVault);
  const brickkenAdapter = await ethers.getContractAt("BrickkenAdapter", addresses.BrickkenAdapter);

  console.log("\n📦 Contracts:");
  console.log(`   GOLDToken: ${addresses.GOLDToken}`);
  console.log(`   LockVault: ${addresses.LockVault}`);
  console.log(`   BrickkenAdapter: ${addresses.BrickkenAdapter}`);

  // Summary tracking
  const results = {
    timestamp: new Date().toISOString(),
    totalInvestors: investors.length,
    successfulLocks: 0,
    failedLocks: 0,
    totalGoldLocked: ethers.BigNumber.from(0),
    locks: []
  };

  // Process each investor
  console.log("\n🔐 Processing investors...");
  console.log("-".repeat(40));

  for (let i = 0; i < investors.length; i++) {
    const investor = investors[i];
    console.log(`\n[${i + 1}/${investors.length}] Processing: ${investor.name || investor.address}`);
    console.log(`   Address: ${investor.address}`);
    console.log(`   Amount: ${ethers.utils.formatEther(investor.amount)} GOLD`);
    console.log(`   Lock Period: ${investor.lockPeriodDays || DEFAULT_LOCK_PERIOD_DAYS} days`);

    const result = await processInvestor(
      investor,
      goldToken,
      lockVault,
      brickkenAdapter,
      deployer
    );

    results.locks.push(result);
    if (result.success) {
      results.successfulLocks++;
      results.totalGoldLocked = results.totalGoldLocked.add(result.lockedAmount);
    } else {
      results.failedLocks++;
    }
  }

  // Save report
  results.endTime = new Date().toISOString();
  fs.writeFileSync(LOCK_REPORT_PATH, JSON.stringify(results, null, 2));
  console.log(`\n📊 Report saved to: ${LOCK_REPORT_PATH}`);

  // Print summary
  printSummary(results);
}

async function processInvestor(investor, goldToken, lockVault, brickkenAdapter, signer) {
  const result = {
    address: investor.address,
    name: investor.name || "",
    requestedAmount: investor.amount.toString(),
    lockedAmount: "0",
    lockId: null,
    success: false,
    error: null,
    attempts: 0
  };

  const amount = ethers.BigNumber.from(investor.amount);
  const lockPeriodDays = investor.lockPeriodDays || DEFAULT_LOCK_PERIOD_DAYS;

  // Validate lock period
  if (lockPeriodDays < MIN_LOCK_PERIOD_DAYS) {
    result.error = `Lock period too short (min ${MIN_LOCK_PERIOD_DAYS} days)`;
    result.success = false;
    return result;
  }

  if (lockPeriodDays > MAX_LOCK_PERIOD_DAYS) {
    result.error = `Lock period too long (max ${MAX_LOCK_PERIOD_DAYS} days)`;
    result.success = false;
    return result;
  }

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    result.attempts = attempt;
    try {
      console.log(`   Attempt ${attempt}/${MAX_RETRIES}...`);

      // Step 1: Ensure investor is KYC'd (if using Brickken)
      const isKYC = await brickkenAdapter.isKYCVerified(investor.address);
      if (!isKYC) {
        console.log(`   ⚠️ Investor not KYC'd. Attempting whitelist...`);
        // In production, this would require actual KYC
        // For demo, we'll assume admin can whitelist
        try {
          await brickkenAdapter.whitelistWallet(
            investor.address,
            investor.name || "Demo Investor",
            "DEMO_ID_" + investor.address.slice(-8)
          );
          console.log(`   ✅ Whitelisted investor`);
        } catch (whitelistError) {
          console.log(`   ⚠️ Could not whitelist: ${whitelistError.message}`);
          // Continue anyway - may have been already whitelisted
        }
      }

      // Step 2: Approve GOLD token spending
      const currentAllowance = await goldToken.allowance(investor.address, lockVault.address);
      if (currentAllowance.lt(amount)) {
        console.log(`   Approving GOLD spend...`);
        // For demo, we assume the signer has permission to approve on behalf
        // In production, investor would approve themselves
        const approveTx = await goldToken.connect(signer).approve(lockVault.address, amount);
        await approveTx.wait();
        console.log(`   ✅ Approved GOLD spend`);
      }

      // Step 3: Lock GOLD
      const lockPeriodSeconds = lockPeriodDays * 24 * 3600;
      const lockTx = await lockVault.connect(signer).lockGold(amount, lockPeriodDays);
      const receipt = await lockTx.wait();

      // Find lockHash from events
      const lockEvent = receipt.events?.find(e => e.event === "GoldLocked");
      const lockHash = lockEvent ? lockEvent.args.lockHash : null;

      result.lockedAmount = amount.toString();
      result.lockId = lockHash;
      result.success = true;
      result.txHash = lockTx.hash;

      console.log(`   ✅ Locked ${ethers.utils.formatEther(amount)} GOLD`);
      console.log(`   Lock ID: ${lockHash?.slice(0, 16)}...`);
      console.log(`   Tx: ${lockTx.hash}`);

      break;
    } catch (error) {
      console.log(`   ❌ Attempt ${attempt} failed: ${error.message}`);
      result.error = error.message;
      
      if (attempt < MAX_RETRIES) {
        console.log(`   Waiting ${RETRY_DELAY_MS}ms before retry...`);
        await sleep(RETRY_DELAY_MS);
      }
    }
  }

  return result;
}

function printSummary(results) {
  console.log("\n" + "=".repeat(60));
  console.log("📊 LOCKING SUMMARY");
  console.log("=".repeat(60));
  
  console.log(`\n📈 Statistics:`);
  console.log(`   Total Investors: ${results.totalInvestors}`);
  console.log(`   Successful: ${results.successfulLocks}`);
  console.log(`   Failed: ${results.failedLocks}`);
  console.log(`   Total GOLD Locked: ${ethers.utils.formatEther(results.totalGoldLocked)} GOLD`);
  
  if (results.failedLocks > 0) {
    console.log(`\n⚠️ Failed Investors:`);
    results.locks.forEach(lock => {
      if (!lock.success) {
        console.log(`   - ${lock.name || lock.address}: ${lock.error}`);
      }
    });
  }
  
  console.log(`\n📁 Report saved to: ${LOCK_REPORT_PATH}`);
  console.log("\n📝 Next Steps:");
  console.log("   1. Verify locked amounts in LockVault contract");
  console.log("   2. Use locked GOLD as collateral for Caja Laboral loans");
  console.log("   3. Run 'npm run add-liquidity' to seed CoopDEX pool");
  console.log("   4. Monitor lock expiration dates for return calculations");
}

function getDemoInvestors() {
  return [
    {
      name: "Demo Investor 1 - Foundation",
      address: "0x0000000000000000000000000000000000000001", // Replace with real address
      amount: ethers.utils.parseEther("10000").toString(),
      lockPeriodDays: 1825 // 5 years
    },
    {
      name: "Demo Investor 2 - Impact Fund",
      address: "0x0000000000000000000000000000000000000002", // Replace with real address
      amount: ethers.utils.parseEther("5000").toString(),
      lockPeriodDays: 1825
    },
    {
      name: "Demo Investor 3 - Diaspora",
      address: "0x0000000000000000000000000000000000000003", // Replace with real address
      amount: ethers.utils.parseEther("1000").toString(),
      lockPeriodDays: 1095 // 3 years
    }
  ];
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Create config directory if it doesn't exist
function ensureConfigDirectory() {
  const configDir = path.join(__dirname, "../config");
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
    console.log("📁 Created config directory");
    
    // Create sample investors.json
    const sampleInvestors = [
      {
        name: "Example Investor",
        address: "0x...",
        amount: ethers.utils.parseEther("1000").toString(),
        lockPeriodDays: 1825
      }
    ];
    
    fs.writeFileSync(
      path.join(configDir, "investors.example.json"),
      JSON.stringify(sampleInvestors, null, 2)
    );
    console.log("📝 Created investors.example.json - rename to investors.json and fill with real data");
  }
}

// Run setup
ensureConfigDirectory();

// Execute
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ Script failed:", error);
    process.exit(1);
  });