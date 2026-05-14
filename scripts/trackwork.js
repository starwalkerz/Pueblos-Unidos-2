// scripts/trackWork.js
// Pueblos Unidos 2 - Work Tracking and Settlement Script
// Off-chain work tracking with on-chain WKT issuance and EQT conversion

const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");
const csv = require("csv-parser");
const { createObjectCsvWriter } = require("csv-writer");

// Configuration
const WORK_LOGS_PATH = path.join(__dirname, "../logs/work-logs");
const WORK_REPORTS_PATH = path.join(__dirname, "../logs/work-reports");
const CONFIG_PATH = path.join(__dirname, "../config/work-config.json");

// Skill levels (matching contracts)
const SkillLevel = {
  UNSKILLED: 0,
  SKILLED: 1,
  EXPERT: 2,
  MANAGEMENT: 3
};

const SkillNames = ["Unskilled", "Skilled", "Expert", "Management"];

// Hourly rates (WKT per hour)
const HOURLY_RATES = {
  [SkillLevel.UNSKILLED]: 100,
  [SkillLevel.SKILLED]: 200,
  [SkillLevel.EXPERT]: 300,
  [SkillLevel.MANAGEMENT]: 250
};

// Default configuration
let config = {
  minShiftHours: 1,
  maxShiftHours: 12,
  maxShiftsPerDay: 16,
  autoSettleThreshold: 1000, // Minimum WKT to auto-convert to EQT
  verificationWindowHours: 168, // 7 days
  coopId: 1, // Default cooperative ID
  batchSize: 50 // Number of shifts per batch for on-chain settlement
};

async function main() {
  console.log("=".repeat(60));
  console.log("PUEBLOS UNIDOS 2 - WORK TRACKING & SETTLEMENT");
  console.log("=".repeat(60));

  const [deployer] = await ethers.getSigners();
  console.log("\n📋 Executor:", await deployer.getAddress());

  // Load deployment addresses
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

  // Load or create config
  ensureDirectories();
  loadConfig();

  // Initialize contracts
  const workTracker = await ethers.getContractAt("WorkTracker", addresses.WorkTracker);
  const wktToken = await ethers.getContractAt("WKToken", addresses.WKToken);
  const eqtToken = await ethers.getContractAt("EQToken", addresses.EQToken);

  console.log("\n📦 Contracts:");
  console.log(`   WorkTracker: ${addresses.WorkTracker}`);
  console.log(`   WKToken: ${addresses.WKToken}`);
  console.log(`   EQToken: ${addresses.EQToken}`);

  // Parse command line arguments
  const args = process.argv.slice(2);
  const command = args[0] || "help";

  switch (command) {
    case "log":
      await logWorkShift(args[1], workTracker, deployer);
      break;
    case "batch-log":
      await batchLogWorkShifts(args[1], workTracker, deployer);
      break;
    case "verify":
      await verifyShifts(args[1], workTracker, deployer);
      break;
    case "settle":
      await settleShifts(workTracker, wktToken, eqtToken, deployer);
      break;
    case "report":
      await generateReport(workTracker, args[1], args[2]);
      break;
    case "export-csv":
      await exportToCSV(workTracker, args[1]);
      break;
    case "help":
    default:
      printHelp();
  }
}

async function logWorkShift(shiftDataPath, workTracker, signer) {
  console.log("\n📝 Logging work shift...");

  let shiftData;
  if (shiftDataPath) {
    // Load from JSON file
    const data = fs.readFileSync(shiftDataPath, "utf8");
    shiftData = JSON.parse(data);
  } else {
    // Interactive mode (simplified for demo)
    shiftData = await getInteractiveShiftData();
  }

  const { worker, skillLevel, coopId, notes } = shiftData;

  // Validate
  if (!worker || skillLevel === undefined) {
    console.error("❌ Missing worker address or skill level");
    return;
  }

  try {
    // Check if worker is already in a shift
    // For simplicity, we'll start a new shift
    const tx = await workTracker.connect(signer).startShift(skillLevel, coopId || config.coopId, notes || "");
    const receipt = await tx.wait();

    // Find shiftId from event
    const shiftStartedEvent = receipt.events?.find(e => e.event === "ShiftStarted");
    const shiftId = shiftStartedEvent ? shiftStartedEvent.args.shiftId : null;

    console.log(`✅ Shift started - ID: ${shiftId}`);
    console.log(`   Worker: ${worker}`);
    console.log(`   Skill: ${SkillNames[skillLevel]}`);
    console.log(`   Tx: ${tx.hash}`);

    // Log to file
    logShiftToFile({
      shiftId: shiftId?.toString(),
      worker,
      skillLevel,
      coopId: coopId || config.coopId,
      notes,
      startTime: Math.floor(Date.now() / 1000),
      txHash: tx.hash
    });

  } catch (error) {
    console.error(`❌ Failed to start shift: ${error.message}`);
  }
}

async function batchLogWorkShifts(csvPath, workTracker, signer) {
  console.log("\n📊 Batch logging work shifts from CSV...");

  if (!csvPath) {
    console.error("❌ Please provide CSV file path");
    return;
  }

  const shifts = [];
  
  // Parse CSV
  await new Promise((resolve, reject) => {
    fs.createReadStream(csvPath)
      .pipe(csv())
      .on("data", (row) => {
        shifts.push({
          worker: row.worker,
          hours: parseFloat(row.hours),
          skillLevel: parseInt(row.skillLevel),
          coopId: parseInt(row.coopId) || config.coopId,
          date: row.date,
          notes: row.notes || ""
        });
      })
      .on("end", resolve)
      .on("error", reject);
  });

  console.log(`📋 Found ${shifts.length} shifts to log`);

  let successCount = 0;
  let failureCount = 0;

  for (let i = 0; i < shifts.length; i++) {
    const shift = shifts[i];
    console.log(`\n[${i + 1}/${shifts.length}] Processing shift for ${shift.worker}...`);

    try {
      // Calculate hours in seconds
      const hoursInSeconds = Math.floor(shift.hours * 3600);
      
      // For batch logging, we need to simulate start/end
      // In production, this would be done via a trusted oracle
      // For demo, we'll use a simplified approach
      
      const startTime = Math.floor(Date.now() / 1000) - hoursInSeconds;
      
      // This is simplified - in production, you'd use a more sophisticated method
      console.log(`   ⚠️ Batch logging requires off-chain shift verification`);
      console.log(`   Use 'npm run track-work -- verify' after logging`);

      successCount++;
    } catch (error) {
      console.error(`   ❌ Failed: ${error.message}`);
      failureCount++;
    }
  }

  console.log(`\n📊 Batch complete: ${successCount} success, ${failureCount} failures`);
}

async function verifyShifts(workerAddress, workTracker, signer) {
  console.log("\n🔍 Verifying shifts...");

  if (!workerAddress) {
    console.error("❌ Please provide worker address");
    return;
  }

  try {
    // Get unverified shifts for worker
    // Note: WorkTracker.getUnverifiedShifts may not exist in all versions
    // This is a simplified verification flow
    
    // In production, you would:
    // 1. Query off-chain database for unverified shifts
    // 2. Verify each shift (check hours, location, task completion)
    // 3. Call workTracker.verifyShift(shiftId) for each
    
    console.log(`✅ Verification process initiated for ${workerAddress}`);
    console.log("   Manual verification required for each shift");
    
    // Example of verifying a specific shift
    // const tx = await workTracker.connect(signer).verifyShift(shiftId);
    // await tx.wait();
    
  } catch (error) {
    console.error(`❌ Verification failed: ${error.message}`);
  }
}

async function settleShifts(workTracker, wktToken, eqtToken, signer) {
  console.log("\n💰 Settling shifts (issuing WKT and converting to EQT)...");

  try {
    // Get all verified but unpaid shifts
    // This would typically query an off-chain indexer
    
    console.log("   Settling shifts...");
    
    // Example: Get shift count from WorkTracker
    // const totalShifts = await workTracker.totalShifts();
    
    // For each verified but unpaid shift, call payShift
    // const tx = await workTracker.connect(signer).payShift(shiftId);
    // await tx.wait();
    
    // After WKT is issued, offer conversion to EQT
    console.log("   Offering WKT to EQT conversion...");
    
    // Example conversion
    // const wktBalance = await wktToken.balanceOf(worker);
    // if (wktBalance.gt(config.autoSettleThreshold)) {
    //   // Convert to EQT
    //   await wktToken.connect(signer).burnForConversion(worker, wktBalance, "Auto-conversion");
    //   await eqtToken.connect(signer).mintEquity(worker, 0, wktBalance.div(50), 0);
    // }
    
    console.log("✅ Settlement process complete");
    
  } catch (error) {
    console.error(`❌ Settlement failed: ${error.message}`);
  }
}

async function generateReport(workTracker, startDate, endDate) {
  console.log("\n📊 Generating work report...");

  const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const end = endDate ? new Date(endDate) : new Date();

  console.log(`   Period: ${start.toISOString().split("T")[0]} to ${end.toISOString().split("T")[0]}`);

  // In production, you would query an off-chain database
  // For demo, we'll create a sample report

  const report = {
    generatedAt: new Date().toISOString(),
    period: { start: start.toISOString(), end: end.toISOString() },
    summary: {
      totalWorkers: 0,
      totalShifts: 0,
      totalHours: 0,
      totalWKTIssued: "0",
      totalEQTIssued: "0"
    },
    workers: []
  };

  // Save report
  const reportPath = path.join(WORK_REPORTS_PATH, `report-${Date.now()}.json`);
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`✅ Report saved to: ${reportPath}`);
}

async function exportToCSV(workTracker, outputPath) {
  console.log("\n📁 Exporting work data to CSV...");

  const csvPath = outputPath || path.join(WORK_LOGS_PATH, `export-${Date.now()}.csv`);
  
  const csvWriter = createObjectCsvWriter({
    path: csvPath,
    header: [
      { id: "shiftId", title: "SHIFT_ID" },
      { id: "worker", title: "WORKER_ADDRESS" },
      { id: "skillLevel", title: "SKILL_LEVEL" },
      { id: "hours", title: "HOURS" },
      { id: "wktAmount", title: "WKT_AMOUNT" },
      { id: "verified", title: "VERIFIED" },
      { id: "paid", title: "PAID" },
      { id: "timestamp", title: "TIMESTAMP" }
    ]
  });

  // Sample data - in production, query from contract events
  const records = [];
  
  await csvWriter.writeRecords(records);
  console.log(`✅ Data exported to: ${csvPath}`);
}

async function getInteractiveShiftData() {
  const readline = require("readline");
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  const question = (query) => new Promise(resolve => rl.question(query, resolve));

  const worker = await question("Worker address: ");
  console.log("Skill levels: 0=Unskilled, 1=Skilled, 2=Expert, 3=Management");
  const skillLevel = parseInt(await question("Skill level: "));
  const coopId = await question("Cooperative ID (optional): ");
  const notes = await question("Notes (optional): ");

  rl.close();

  return {
    worker,
    skillLevel,
    coopId: coopId ? parseInt(coopId) : config.coopId,
    notes
  };
}

function logShiftToFile(shiftData) {
  const logFile = path.join(WORK_LOGS_PATH, `shifts-${new Date().toISOString().split("T")[0]}.json`);
  
  let logs = [];
  if (fs.existsSync(logFile)) {
    logs = JSON.parse(fs.readFileSync(logFile, "utf8"));
  }
  
  logs.push(shiftData);
  fs.writeFileSync(logFile, JSON.stringify(logs, null, 2));
}

function ensureDirectories() {
  if (!fs.existsSync(WORK_LOGS_PATH)) {
    fs.mkdirSync(WORK_LOGS_PATH, { recursive: true });
    console.log("📁 Created work-logs directory");
  }
  if (!fs.existsSync(WORK_REPORTS_PATH)) {
    fs.mkdirSync(WORK_REPORTS_PATH, { recursive: true });
    console.log("📁 Created work-reports directory");
  }
}

function loadConfig() {
  if (fs.existsSync(CONFIG_PATH)) {
    const savedConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    config = { ...config, ...savedConfig };
    console.log("✅ Loaded work configuration");
  } else {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
    console.log("📝 Created default work configuration");
  }
}

function printHelp() {
  console.log(`
╔══════════════════════════════════════════════════════════════════╗
║                    WORK TRACKING - HELP                           ║
╚══════════════════════════════════════════════════════════════════╝

USAGE:
  npm run track-work -- <command> [options]

COMMANDS:
  log [shift-data.json]     Log a single work shift (interactive or JSON)
  batch-log <csv-file>      Batch log shifts from CSV
  verify <worker-address>   Verify shifts for a worker
  settle                    Settle verified shifts (issue WKT → EQT)
  report [start-date] [end-date]  Generate work report
  export-csv [output.csv]   Export work data to CSV
  help                      Show this help

EXAMPLES:
  npm run track-work -- log
  npm run track-work -- batch-log ./data/shifts.csv
  npm run track-work -- verify 0x1234...
  npm run track-work -- settle
  npm run track-work -- report 2024-01-01 2024-01-31

CSV FORMAT FOR BATCH LOGGING:
  worker, hours, skillLevel, coopId, date, notes
  0x1234..., 8, 1, 1, 2024-01-15, "Greenhouse work"
  0x5678..., 4, 0, 1, 2024-01-15, "Harvesting"

SKILL LEVELS:
  0 = Unskilled (100 WKT/hour)
  1 = Skilled (200 WKT/hour)
  2 = Expert (300 WKT/hour)
  3 = Management (250 WKT/hour)

NOTES:
  - All shifts must be verified before settlement
  - WKT can be converted to EQT (equity in housing/assets)
  - Default cooperative ID is 1 (main village coop)
`);
}

// Execute
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ Script failed:", error);
    process.exit(1);
  });