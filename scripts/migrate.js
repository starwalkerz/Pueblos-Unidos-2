// scripts/migrate.js
// Pueblos Unidos 2 - Multi-Signature Migration Script
// Handles contract upgrades, parameter changes, and emergency migrations
// Requires multi-sig approval for sensitive operations

const { ethers, upgrades } = require("hardhat");
const fs = require("fs");
const path = require("path");

// Configuration
const MIGRATIONS_PATH = path.join(__dirname, "../migrations");
const MULTISIG_CONFIG_PATH = path.join(__dirname, "../config/multisig-config.json");
const PROPOSALS_PATH = path.join(__dirname, "../proposals");

// Multi-signature requirements
const DEFAULT_REQUIRED_SIGNATURES = 3;
const DEFAULT_SIGNERS = [];

// Migration types
const MigrationType = {
  UPGRADE: "upgrade",
  PARAMETER_CHANGE: "parameter_change",
  EMERGENCY_PAUSE: "emergency_pause",
  TREASURY_TRANSFER: "treasury_transfer",
  WHITELIST_ADD: "whitelist_add",
  WHITELIST_REMOVE: "whitelist_remove"
};

// Configuration
let multisigConfig = {
  requiredSignatures: DEFAULT_REQUIRED_SIGNATURES,
  signers: DEFAULT_SIGNERS,
  pendingProposals: {}
};

async function main() {
  console.log("=".repeat(60));
  console.log("PUEBLOS UNIDOS 2 - MULTI-SIGNATURE MIGRATION");
  console.log("=".repeat(60));

  const [deployer] = await ethers.getSigners();
  const deployerAddress = await deployer.getAddress();
  console.log("\n📋 Executor:", deployerAddress);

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

  // Load multi-sig configuration
  ensureDirectories();
  loadMultisigConfig();

  // Parse command line arguments
  const args = process.argv.slice(2);
  const command = args[0] || "help";

  switch (command) {
    case "propose":
      await createProposal(args.slice(1), addresses, deployer);
      break;
    case "sign":
      await signProposal(args[1], deployerAddress);
      break;
    case "execute":
      await executeProposal(args[1], addresses, deployer);
      break;
    case "list":
      await listProposals();
      break;
    case "upgrade":
      await proposeUpgrade(args[1], args[2], addresses, deployer);
      break;
    case "param":
      await proposeParameterChange(args[1], args[2], args[3], args[4], addresses, deployer);
      break;
    case "transfer":
      await proposeTreasuryTransfer(args[1], args[2], args[3], addresses, deployer);
      break;
    case "pause":
      await proposeEmergencyPause(args[1], addresses, deployer);
      break;
    case "whitelist":
      await proposeWhitelistChange(args[1], args[2], args[3], addresses, deployer);
      break;
    case "help":
    default:
      printHelp();
  }
}

async function createProposal(args, addresses, signer) {
  console.log("\n📝 Creating migration proposal...");

  if (args.length < 2) {
    console.error("❌ Usage: propose <type> <description> [params...]");
    return;
  }

  const proposalType = args[0];
  const description = args[1];
  const params = args.slice(2);

  const proposalId = generateProposalId();

  const proposal = {
    id: proposalId,
    type: proposalType,
    description: description,
    params: params,
    createdAt: new Date().toISOString(),
    createdBy: await signer.getAddress(),
    signatures: [],
    executed: false,
    executionTxHash: null
  };

  // Add proposal-specific data
  switch (proposalType) {
    case MigrationType.UPGRADE:
      proposal.contractName = params[0];
      proposal.newImplementation = params[1];
      break;
    case MigrationType.PARAMETER_CHANGE:
      proposal.contract = params[0];
      proposal.parameter = params[1];
      proposal.newValue = params[2];
      break;
    case MigrationType.TREASURY_TRANSFER:
      proposal.recipient = params[0];
      proposal.amount = params[1];
      proposal.token = params[2] || "ETH";
      break;
    case MigrationType.EMERGENCY_PAUSE:
      proposal.contract = params[0];
      proposal.action = params[1]; // "pause" or "unpause"
      break;
    case MigrationType.WHITELIST_ADD:
    case MigrationType.WHITELIST_REMOVE:
      proposal.contract = params[0];
      proposal.user = params[1];
      break;
    default:
      console.error(`❌ Unknown proposal type: ${proposalType}`);
      return;
  }

  // Save proposal
  const proposalPath = path.join(PROPOSALS_PATH, `${proposalId}.json`);
  fs.writeFileSync(proposalPath, JSON.stringify(proposal, null, 2));

  // Add to pending proposals
  multisigConfig.pendingProposals[proposalId] = proposal;
  saveMultisigConfig();

  console.log(`✅ Proposal created: ${proposalId}`);
  console.log(`   Type: ${proposalType}`);
  console.log(`   Description: ${description}`);
  console.log(`   File: ${proposalPath}`);

  printProposalSummary(proposal);
}

async function signProposal(proposalId, signerAddress) {
  console.log(`\n✍️ Signing proposal: ${proposalId}`);

  const proposalPath = path.join(PROPOSALS_PATH, `${proposalId}.json`);
  if (!fs.existsSync(proposalPath)) {
    console.error(`❌ Proposal not found: ${proposalId}`);
    return;
  }

  const proposal = JSON.parse(fs.readFileSync(proposalPath, "utf8"));

  // Check if signer is authorized
  if (!multisigConfig.signers.includes(signerAddress)) {
    console.error(`❌ ${signerAddress} is not an authorized signer`);
    return;
  }

  // Check if already signed
  if (proposal.signatures.includes(signerAddress)) {
    console.log(`⚠️ Already signed by ${signerAddress}`);
    return;
  }

  // Add signature
  proposal.signatures.push(signerAddress);
  proposal.updatedAt = new Date().toISOString();

  // Save updated proposal
  fs.writeFileSync(proposalPath, JSON.stringify(proposal, null, 2));

  console.log(`✅ Signed by ${signerAddress}`);
  console.log(`   Signatures: ${proposal.signatures.length}/${multisigConfig.requiredSignatures}`);

  if (proposal.signatures.length >= multisigConfig.requiredSignatures) {
    console.log(`\n🎉 Proposal has enough signatures! Run 'npm run migrate -- execute ${proposalId}'`);
  }
}

async function executeProposal(proposalId, addresses, signer) {
  console.log(`\n🚀 Executing proposal: ${proposalId}`);

  const proposalPath = path.join(PROPOSALS_PATH, `${proposalId}.json`);
  if (!fs.existsSync(proposalPath)) {
    console.error(`❌ Proposal not found: ${proposalId}`);
    return;
  }

  const proposal = JSON.parse(fs.readFileSync(proposalPath, "utf8"));

  if (proposal.executed) {
    console.log(`❌ Proposal already executed`);
    return;
  }

  if (proposal.signatures.length < multisigConfig.requiredSignatures) {
    console.log(`❌ Insufficient signatures: ${proposal.signatures.length}/${multisigConfig.requiredSignatures}`);
    return;
  }

  console.log(`✅ Signature threshold met. Executing...`);

  let txHash = null;

  try {
    switch (proposal.type) {
      case MigrationType.PARAMETER_CHANGE:
        txHash = await executeParameterChange(proposal, addresses, signer);
        break;
      case MigrationType.TREASURY_TRANSFER:
        txHash = await executeTreasuryTransfer(proposal, addresses, signer);
        break;
      case MigrationType.EMERGENCY_PAUSE:
        txHash = await executeEmergencyPause(proposal, addresses, signer);
        break;
      case MigrationType.WHITELIST_ADD:
      case MigrationType.WHITELIST_REMOVE:
        txHash = await executeWhitelistChange(proposal, addresses, signer);
        break;
      default:
        console.error(`❌ Cannot execute proposal type: ${proposal.type}`);
        return;
    }

    proposal.executed = true;
    proposal.executionTxHash = txHash;
    proposal.executedAt = new Date().toISOString();

    fs.writeFileSync(proposalPath, JSON.stringify(proposal, null, 2));

    console.log(`✅ Proposal executed successfully!`);
    console.log(`   Tx: ${txHash}`);

  } catch (error) {
    console.error(`❌ Execution failed: ${error.message}`);
  }
}

async function executeParameterChange(proposal, addresses, signer) {
  const { contract: contractName, parameter, newValue } = proposal.params;
  const contractAddress = addresses[contractName];

  if (!contractAddress) {
    throw new Error(`Contract not found: ${contractName}`);
  }

  console.log(`   Contract: ${contractName} (${contractAddress})`);
  console.log(`   Parameter: ${parameter}`);
  console.log(`   New Value: ${newValue}`);

  // Get contract instance
  const contract = await ethers.getContractAt("PuebloUnidosDAO", contractAddress);

  // Determine which setter to call based on parameter name
  let tx;
  switch (parameter) {
    case "quorumBps":
      tx = await contract.setQuorumBps(newValue);
      break;
    case "votingPeriod":
      tx = await contract.setVotingPeriod(newValue);
      break;
    case "votingDelay":
      tx = await contract.setVotingDelay(newValue);
      break;
    case "executionDelay":
      tx = await contract.setExecutionDelay(newValue);
      break;
    case "feeBps":
      const coopDEX = await ethers.getContractAt("CoopDEX", addresses.CoopDEX);
      tx = await coopDEX.setFeeBps(newValue);
      break;
    default:
      throw new Error(`Unknown parameter: ${parameter}`);
  }

  const receipt = await tx.wait();
  return receipt.transactionHash;
}

async function executeTreasuryTransfer(proposal, addresses, signer) {
  const { recipient, amount, token } = proposal.params;
  const dao = await ethers.getContractAt("PuebloUnidosDAO", addresses.DAO);

  console.log(`   Recipient: ${recipient}`);
  console.log(`   Amount: ${amount} ${token}`);

  const tokenAddress = token === "ETH" ? ethers.constants.AddressZero : addresses[token];
  const tx = await dao.treasuryTransfer(tokenAddress, recipient, amount);
  const receipt = await tx.wait();

  return receipt.transactionHash;
}

async function executeEmergencyPause(proposal, addresses, signer) {
  const { contract: contractName, action } = proposal.params;
  const contractAddress = addresses[contractName];

  if (!contractAddress) {
    throw new Error(`Contract not found: ${contractName}`);
  }

  console.log(`   Contract: ${contractName}`);
  console.log(`   Action: ${action}`);

  const contract = await ethers.getContractAt("Pausable", contractAddress);

  let tx;
  if (action === "pause") {
    tx = await contract.pause();
  } else if (action === "unpause") {
    tx = await contract.unpause();
  } else {
    throw new Error(`Unknown action: ${action}`);
  }

  const receipt = await tx.wait();
  return receipt.transactionHash;
}

async function executeWhitelistChange(proposal, addresses, signer) {
  const { contract: contractName, user } = proposal.params;
  const contractAddress = addresses[contractName];

  if (!contractAddress) {
    throw new Error(`Contract not found: ${contractName}`);
  }

  console.log(`   Contract: ${contractName}`);
  console.log(`   User: ${user}`);
  console.log(`   Action: ${proposal.type}`);

  let contract;
  let tx;

  if (contractName === "EQToken") {
    contract = await ethers.getContractAt("EQToken", contractAddress);
    if (proposal.type === MigrationType.WHITELIST_ADD) {
      tx = await contract.addToWhitelist(user);
    } else {
      tx = await contract.removeFromWhitelist(user);
    }
  } else if (contractName === "BrickkenAdapter") {
    contract = await ethers.getContractAt("BrickkenAdapter", contractAddress);
    if (proposal.type === MigrationType.WHITELIST_ADD) {
      tx = await contract.whitelistWallet(user, "Migrated User", "MIGRATION_ID");
    } else {
      tx = await contract.removeFromWhitelist(user);
    }
  } else {
    throw new Error(`Whitelist not supported for contract: ${contractName}`);
  }

  const receipt = await tx.wait();
  return receipt.transactionHash;
}

async function proposeUpgrade(contractName, newImplementation, addresses, signer) {
  console.log(`\n📝 Proposing upgrade for: ${contractName}`);

  if (!addresses[contractName]) {
    console.error(`❌ Contract not found: ${contractName}`);
    return;
  }

  const description = `Upgrade ${contractName} to ${newImplementation}`;
  await createProposal([MigrationType.UPGRADE, description, contractName, newImplementation], addresses, signer);
}

async function proposeParameterChange(contract, parameter, newValue, description, addresses, signer) {
  console.log(`\n📝 Proposing parameter change: ${contract}.${parameter} = ${newValue}`);

  const fullDescription = description || `Change ${parameter} to ${newValue} on ${contract}`;
  await createProposal([MigrationType.PARAMETER_CHANGE, fullDescription, contract, parameter, newValue], addresses, signer);
}

async function proposeTreasuryTransfer(recipient, amount, token, addresses, signer) {
  console.log(`\n📝 Proposing treasury transfer: ${amount} ${token} to ${recipient}`);

  const description = `Transfer ${amount} ${token} to ${recipient}`;
  await createProposal([MigrationType.TREASURY_TRANSFER, description, recipient, amount, token], addresses, signer);
}

async function proposeEmergencyPause(contract, addresses, signer) {
  console.log(`\n📝 Proposing emergency pause for: ${contract}`);

  const description = `Emergency pause ${contract}`;
  await createProposal([MigrationType.EMERGENCY_PAUSE, description, contract, "pause"], addresses, signer);
}

async function proposeWhitelistChange(action, contract, user, addresses, signer) {
  console.log(`\n📝 Proposing whitelist ${action} for: ${user} on ${contract}`);

  const description = `${action} ${user} on ${contract}`;
  const type = action === "add" ? MigrationType.WHITELIST_ADD : MigrationType.WHITELIST_REMOVE;
  await createProposal([type, description, contract, user], addresses, signer);
}

async function listProposals() {
  console.log("\n📋 Pending proposals:");

  const proposalFiles = fs.readdirSync(PROPOSALS_PATH);

  if (proposalFiles.length === 0) {
    console.log("   No proposals found");
    return;
  }

  for (const file of proposalFiles) {
    const proposal = JSON.parse(fs.readFileSync(path.join(PROPOSALS_PATH, file), "utf8"));
    if (!proposal.executed) {
      console.log(`\n   📄 ${proposal.id}`);
      console.log(`      Type: ${proposal.type}`);
      console.log(`      Description: ${proposal.description}`);
      console.log(`      Signatures: ${proposal.signatures.length}/${multisigConfig.requiredSignatures}`);
      console.log(`      Created: ${proposal.createdAt}`);
    }
  }
}

function generateProposalId() {
  return `PROP-${Date.now()}-${Math.random().toString(36).substr(2, 8)}`;
}

function printProposalSummary(proposal) {
  console.log("\n📋 Proposal Summary:");
  console.log(`   ID: ${proposal.id}`);
  console.log(`   Type: ${proposal.type}`);
  console.log(`   Required Signatures: ${multisigConfig.requiredSignatures}`);
  console.log("\n   To sign, run:");
  console.log(`   npm run migrate -- sign ${proposal.id}`);
}

function ensureDirectories() {
  if (!fs.existsSync(MIGRATIONS_PATH)) {
    fs.mkdirSync(MIGRATIONS_PATH, { recursive: true });
    console.log("📁 Created migrations directory");
  }
  if (!fs.existsSync(PROPOSALS_PATH)) {
    fs.mkdirSync(PROPOSALS_PATH, { recursive: true });
    console.log("📁 Created proposals directory");
  }
}

function loadMultisigConfig() {
  if (fs.existsSync(MULTISIG_CONFIG_PATH)) {
    const savedConfig = JSON.parse(fs.readFileSync(MULTISIG_CONFIG_PATH, "utf8"));
    multisigConfig = { ...multisigConfig, ...savedConfig };
    console.log("✅ Loaded multi-sig configuration");
  } else {
    // Create default config with deployer as first signer
    multisigConfig.signers = [process.env.DEPLOYER_ADDRESS || "0x0000000000000000000000000000000000000000"];
    saveMultisigConfig();
    console.log("📝 Created default multi-sig configuration");
    console.log("⚠️ Update config/multisig-config.json with actual signer addresses");
  }
}

function saveMultisigConfig() {
  fs.writeFileSync(MULTISIG_CONFIG_PATH, JSON.stringify(multisigConfig, null, 2));
}

function printHelp() {
  console.log(`
╔══════════════════════════════════════════════════════════════════╗
║                    MULTI-SIG MIGRATION - HELP                     ║
╚══════════════════════════════════════════════════════════════════╝

USAGE:
  npm run migrate -- <command> [options]

COMMANDS:
  propose <type> <description> [params...]  Create a new proposal
  sign <proposal-id>                        Sign an existing proposal
  execute <proposal-id>                     Execute a signed proposal
  list                                      List all pending proposals
  upgrade <contract> <impl>                 Propose contract upgrade
  param <contract> <param> <value> [desc]   Propose parameter change
  transfer <to> <amount> <token>            Propose treasury transfer
  pause <contract>                          Propose emergency pause
  whitelist <add/remove> <contract> <user>  Propose whitelist change
  help                                      Show this help

EXAMPLES:
  npm run migrate -- propose param-change "Increase quorum" quorumBps 500
  npm run migrate -- sign PROP-1234567890-abc123
  npm run migrate -- execute PROP-1234567890-abc123
  npm run migrate -- param EQToken quorumBps 500 "Increase quorum to 5%"
  npm run migrate -- transfer 0xrecipient 1000 GOLD
  npm run migrate -- pause CoopDEX
  npm run migrate -- whitelist add EQToken 0xnewuser

CONFIGURATION:
  Edit config/multisig-config.json to set:
  - requiredSignatures: Number of signatures required (default: 3)
  - signers: Array of authorized signer addresses

REQUIREMENTS:
  - All sensitive operations require multi-sig approval
  - Proposals must be signed by requiredSignatures before execution
  - Signers must be listed in multisig-config.json
`);
}

// Execute
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ Migration failed:", error);
    process.exit(1);
  });