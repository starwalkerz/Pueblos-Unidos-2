// scripts-extra/backup-multisig.js
// Pueblos Unidos 2 - Multi-Signature Backup & Emergency Recovery
// Generates calldata for multi-sig backup and emergency procedures

const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

const BACKUP_PATH = path.join(__dirname, "../backups");

async function main() {
  console.log("=".repeat(60));
  console.log("PUEBLOS UNIDOS 2 - MULTI-SIG BACKUP & RECOVERY");
  console.log("=".repeat(60));

  const [deployer] = await ethers.getSigners();
  const deployerAddress = await deployer.getAddress();
  console.log("\n📋 Executor:", deployerAddress);

  // Ensure backup directory exists
  if (!fs.existsSync(BACKUP_PATH)) {
    fs.mkdirSync(BACKUP_PATH, { recursive: true });
    console.log("📁 Created backups directory");
  }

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

  // Parse command line
  const args = process.argv.slice(2);
  const command = args[0] || "help";

  switch (command) {
    case "backup-roles":
      await backupRoles(addresses);
      break;
    case "generate-recovery":
      await generateRecoveryTransactions(addresses, deployer);
      break;
    case "export-state":
      await exportContractState(addresses, deployer);
      break;
    case "simulate-recovery":
      await simulateRecovery(addresses, deployer);
      break;
    case "help":
    default:
      printHelp();
  }
}

async function backupRoles(addresses) {
  console.log("\n📋 Backing up all role assignments...");

  const roleBackup = {
    timestamp: new Date().toISOString(),
    contracts: {},
  };

  // List of contracts and their role types
  const contractsWithRoles = [
    { name: "GOLDToken", address: addresses.GOLDToken, roles: ["DEFAULT_ADMIN_ROLE", "OWNER_ROLE"] },
    { name: "WKToken", address: addresses.WKToken, roles: ["DEFAULT_ADMIN_ROLE", "MINTER_ROLE", "BURNER_ROLE", "SKILL_MANAGER_ROLE"] },
    { name: "EQToken", address: addresses.EQToken, roles: ["DEFAULT_ADMIN_ROLE", "MINTER_ROLE", "WHITELIST_ADMIN", "VESTING_MANAGER"] },
    { name: "LockVault", address: addresses.LockVault, roles: ["DEFAULT_ADMIN_ROLE", "ADMIN_ROLE", "COLLATERAL_MANAGER"] },
    { name: "ResidenceEquity", address: addresses.ResidenceEquity, roles: ["DEFAULT_ADMIN_ROLE", "ADMIN_ROLE", "ORACLE_ROLE", "HOUSING_MANAGER"] },
    { name: "WorkTracker", address: addresses.WorkTracker, roles: ["DEFAULT_ADMIN_ROLE", "ADMIN_ROLE", "VERIFIER_ROLE", "COOP_MANAGER"] },
    { name: "CoopDEX", address: addresses.CoopDEX, roles: ["DEFAULT_ADMIN_ROLE", "ADMIN_ROLE", "LIQUIDITY_PROVIDER", "ORACLE_ROLE"] },
    { name: "DAO", address: addresses.DAO, roles: ["DEFAULT_ADMIN_ROLE", "ADMIN_ROLE", "TREASURER_ROLE", "PROPOSER_ROLE"] },
  ];

  for (const contract of contractsWithRoles) {
    if (!contract.address || contract.address === ethers.constants.AddressZero) {
      console.log(`   ⚠️ Skipping ${contract.name} (address not set)`);
      continue;
    }

    const contractInstance = await ethers.getContractAt("AccessControl", contract.address);
    roleBackup.contracts[contract.name] = {
      address: contract.address,
      roles: {},
    };

    for (const roleName of contract.roles) {
      try {
        const roleHash = ethers.utils.id(roleName);
        const adminRole = await contractInstance.getRoleAdmin(roleHash);
        roleBackup.contracts[contract.name].roles[roleName] = {
          roleHash: roleHash,
          adminRole: adminRole,
        };
      } catch (error) {
        console.log(`   ⚠️ Could not fetch ${roleName} for ${contract.name}: ${error.message}`);
      }
    }
  }

  // Save backup
  const backupFile = path.join(BACKUP_PATH, `roles-backup-${Date.now()}.json`);
  fs.writeFileSync(backupFile, JSON.stringify(roleBackup, null, 2));
  console.log(`\n✅ Roles backup saved to: ${backupFile}`);
}

async function generateRecoveryTransactions(addresses, signer) {
  console.log("\n🔧 Generating emergency recovery transactions...");

  const recoveryPlan = {
    timestamp: new Date().toISOString(),
    generatedBy: await signer.getAddress(),
    transactions: [],
  };

  // Transaction 1: Pause all contracts (emergency)
  const pauseableContracts = ["GOLDToken", "LockVault", "ResidenceEquity", "WorkTracker", "CoopDEX", "DAO"];

  for (const contractName of pauseableContracts) {
    const address = addresses[contractName];
    if (address && address !== ethers.constants.AddressZero) {
      recoveryPlan.transactions.push({
        name: `Pause ${contractName}`,
        description: `Emergency pause of ${contractName}`,
        target: address,
        calldata: "0x8456cb59", // pause() function signature
        value: "0",
      });
    }
  }

  // Transaction 2: Emergency withdraw from LockVault (if paused)
  if (addresses.LockVault && addresses.LockVault !== ethers.constants.AddressZero) {
    const iface = new ethers.utils.Interface(["function emergencyWithdraw(address to, uint256 amount)"]);
    const calldata = iface.encodeFunctionData("emergencyWithdraw", [
      addresses.TREASURY || addresses.DAO,
      ethers.constants.MaxUint256,
    ]);
    recoveryPlan.transactions.push({
      name: "Emergency Withdraw from LockVault",
      description: "Withdraw all GOLD from LockVault to treasury",
      target: addresses.LockVault,
      calldata: calldata,
      value: "0",
    });
  }

  // Transaction 3: Transfer ownership of GOLDToken
  if (addresses.GOLDToken && addresses.GOLDToken !== ethers.constants.AddressZero) {
    const iface = new ethers.utils.Interface(["function transferOwnership(address newOwner)"]);
    const calldata = iface.encodeFunctionData("transferOwnership", [addresses.DAO]);
    recoveryPlan.transactions.push({
      name: "Transfer GOLDToken Ownership",
      description: "Transfer GOLDToken ownership to DAO",
      target: addresses.GOLDToken,
      calldata: calldata,
      value: "0",
    });
  }

  // Save recovery plan
  const recoveryFile = path.join(BACKUP_PATH, `recovery-plan-${Date.now()}.json`);
  fs.writeFileSync(recoveryFile, JSON.stringify(recoveryPlan, null, 2));
  console.log(`\n✅ Recovery plan saved to: ${recoveryFile}`);

  // Print summary
  console.log(`\n📋 Recovery plan contains ${recoveryPlan.transactions.length} transactions:`);
  for (const tx of recoveryPlan.transactions) {
    console.log(`   - ${tx.name}: ${tx.description}`);
  }
}

async function exportContractState(addresses, signer) {
  console.log("\n📊 Exporting contract state...");

  const stateBackup = {
    timestamp: new Date().toISOString(),
    contracts: {},
  };

  // Define state variables to query for each contract
  const stateQueries = [
    { name: "GOLDToken", address: addresses.GOLDToken, methods: ["totalSupply", "totalGoldOunces", "vaultOperator"] },
    { name: "WKToken", address: addresses.WKToken, methods: ["totalSupply"] },
    { name: "EQToken", address: addresses.EQToken, methods: ["totalSupply", "totalShares"] },
    { name: "LockVault", address: addresses.LockVault, methods: ["totalLockedGold", "treasury"] },
    { name: "ResidenceEquity", address: addresses.ResidenceEquity, methods: ["totalActiveResidents", "nextUnitId"] },
    { name: "CoopDEX", address: addresses.CoopDEX, methods: ["goldReserve", "euroReserve", "totalShares"] },
  ];

  for (const contract of stateQueries) {
    if (!contract.address || contract.address === ethers.constants.AddressZero) {
      console.log(`   ⚠️ Skipping ${contract.name} (address not set)`);
      continue;
    }

    const contractInstance = await ethers.getContractAt("Contract", contract.address);
    stateBackup.contracts[contract.name] = { address: contract.address, state: {} };

    for (const method of contract.methods) {
      try {
        const value = await contractInstance[method]();
        stateBackup.contracts[contract.name].state[method] = value.toString();
      } catch (error) {
        stateBackup.contracts[contract.name].state[method] = `Error: ${error.message}`;
      }
    }
  }

  // Save state backup
  const stateFile = path.join(BACKUP_PATH, `state-backup-${Date.now()}.json`);
  fs.writeFileSync(stateFile, JSON.stringify(stateBackup, null, 2));
  console.log(`\n✅ State backup saved to: ${stateFile}`);
}

async function simulateRecovery(addresses, signer) {
  console.log("\n🎭 Simulating recovery (dry run)...");

  console.log("\n📋 Would execute the following:");
  console.log("   1. Pause all contracts");
  console.log("   2. Emergency withdraw funds to treasury");
  console.log("   3. Transfer ownership to DAO");
  console.log("   4. Initiate contract upgrade via DAO proposal");

  console.log("\n⚠️ This is a simulation. No transactions were sent.");

  // Check if all contracts are reachable
  console.log("\n🔍 Checking contract reachability:");

  for (const [name, address] of Object.entries(addresses)) {
    if (address && address !== ethers.constants.AddressZero) {
      const code = await signer.provider.getCode(address);
      const isContract = code !== "0x";
      console.log(`   ${name.padEnd(20)}: ${address.slice(0, 10)}... - ${isContract ? "✅" : "❌ Not a contract"}`);
    }
  }
}

function printHelp() {
  console.log(`
╔══════════════════════════════════════════════════════════════════╗
║                    MULTI-SIG BACKUP - HELP                        ║
╚══════════════════════════════════════════════════════════════════╝

USAGE:
  npm run backup-multisig -- <command>

COMMANDS:
  backup-roles         Back up all role assignments
  generate-recovery    Generate emergency recovery transactions
  export-state         Export current contract state
  simulate-recovery    Run a dry-run recovery simulation
  help                 Show this help

EXAMPLES:
  npm run backup-multisig -- backup-roles
  npm run backup-multisig -- generate-recovery
  npm run backup-multisig -- export-state
  npm run backup-multisig -- simulate-recovery

RECOVERY PROCEDURE:
  1. Run 'backup-roles' to save current configuration
  2. Run 'export-state' to save current contract state
  3. Run 'generate-recovery' to create transaction plan
  4. Submit recovery plan to multi-signature wallet
  5. Execute recovery transactions
  6. Verify system state

EMERGENCY CONTACTS:
  - Multi-sig signers: See config/multisig-config.json
  - Technical emergency: security@pueblosunidos2.org
`);
}

// Execute
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ Backup script failed:", error);
    process.exit(1);
  });