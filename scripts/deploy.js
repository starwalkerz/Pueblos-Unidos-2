// scripts/deploy.js
// Pueblos Unidos 2 - Complete Deployment Script
// Deploys all contracts in correct order with proper role assignments

const { ethers, upgrades } = require("hardhat");

async function main() {
  console.log("=".repeat(60));
  console.log("PUEBLOS UNIDOS 2 - DEPLOYMENT SCRIPT");
  console.log("=".repeat(60));
  console.log("Network:", network.name);
  console.log("Deployer:", await deployer.getAddress());
  console.log("=".repeat(60));

  const [deployer] = await ethers.getSigners();
  const deployerAddress = await deployer.getAddress();

  // ============================================
  // Configuration
  // ============================================
  
  const VAULT_OPERATOR = process.env.VAULT_OPERATOR || deployerAddress;
  const TREASURY_ADDRESS = process.env.TREASURY_ADDRESS || deployerAddress;
  const BRICKKEN_API = process.env.BRICKKEN_API || ethers.constants.AddressZero;
  const HATOR_CORE = process.env.HATOR_CORE || ethers.constants.AddressZero;
  const TOKEN_CITY_API = process.env.TOKEN_CITY_API || ethers.constants.AddressZero;
  const COMPLIANCE_ORACLE = process.env.COMPLIANCE_ORACLE || deployerAddress;
  
  console.log("\n📋 Configuration:");
  console.log("   Vault Operator:", VAULT_OPERATOR);
  console.log("   Treasury:", TREASURY_ADDRESS);
  console.log("   Brickken API:", BRICKKEN_API);
  console.log("   HATOR Core:", HATOR_CORE);
  console.log("   Token City API:", TOKEN_CITY_API);
  console.log("   Compliance Oracle:", COMPLIANCE_ORACLE);

  const deployedAddresses = {};

  // ============================================
  // Step 1: Deploy Tokens
  // ============================================
  
  console.log("\n🚀 STEP 1: Deploying Tokens...");
  console.log("-".repeat(40));

  // GOLDToken
  const GOLDToken = await ethers.getContractFactory("GOLDToken");
  const goldToken = await GOLDToken.deploy(VAULT_OPERATOR);
  await goldToken.deployed();
  deployedAddresses.GOLDToken = goldToken.address;
  console.log("✅ GOLDToken deployed to:", goldToken.address);

  // WKToken (Work Token)
  const WKToken = await ethers.getContractFactory("WKToken");
  const wktToken = await WKToken.deploy();
  await wktToken.deployed();
  deployedAddresses.WKToken = wktToken.address;
  console.log("✅ WKToken deployed to:", wktToken.address);

  // EQToken (Equity Token)
  const EQToken = await ethers.getContractFactory("EQToken");
  const eqtToken = await EQToken.deploy();
  await eqtToken.deployed();
  deployedAddresses.EQToken = eqtToken.address;
  console.log("✅ EQToken deployed to:", eqtToken.address);

  // LGOLDToken (Locked Gold Proof)
  const LGOLDToken = await ethers.getContractFactory("LGOLDToken");
  const lgoldToken = await LGOLDToken.deploy();
  await lgoldToken.deployed();
  deployedAddresses.LGOLDToken = lgoldToken.address;
  console.log("✅ LGOLDToken deployed to:", lgoldToken.address);

  // ============================================
  // Step 2: Deploy Core Contracts
  // ============================================
  
  console.log("\n🚀 STEP 2: Deploying Core Contracts...");
  console.log("-".repeat(40));

  // LockVault
  const LockVault = await ethers.getContractFactory("LockVault");
  const lockVault = await LockVault.deploy(
    goldToken.address,
    lgoldToken.address,
    TREASURY_ADDRESS
  );
  await lockVault.deployed();
  deployedAddresses.LockVault = lockVault.address;
  console.log("✅ LockVault deployed to:", lockVault.address);

  // ResidenceEquity
  const ResidenceEquity = await ethers.getContractFactory("ResidenceEquity");
  const residenceEquity = await ResidenceEquity.deploy(eqtToken.address);
  await residenceEquity.deployed();
  deployedAddresses.ResidenceEquity = residenceEquity.address;
  console.log("✅ ResidenceEquity deployed to:", residenceEquity.address);

  // WorkTracker
  const WorkTracker = await ethers.getContractFactory("WorkTracker");
  const workTracker = await WorkTracker.deploy(wktToken.address);
  await workTracker.deployed();
  deployedAddresses.WorkTracker = workTracker.address;
  console.log("✅ WorkTracker deployed to:", workTracker.address);

  // ============================================
  // Step 3: Deploy Banking Adapters
  // ============================================
  
  console.log("\n🚀 STEP 3: Deploying Banking Adapters...");
  console.log("-".repeat(40));

  // BrickkenAdapter
  const BrickkenAdapter = await ethers.getContractFactory("BrickkenAdapter");
  const brickkenAdapter = await BrickkenAdapter.deploy(
    BRICKKEN_API,
    COMPLIANCE_ORACLE,
    TREASURY_ADDRESS
  );
  await brickkenAdapter.deployed();
  deployedAddresses.BrickkenAdapter = brickkenAdapter.address;
  console.log("✅ BrickkenAdapter deployed to:", brickkenAdapter.address);

  // HATORAdapter
  const HATORAdapter = await ethers.getContractFactory("HATORAdapter");
  const hatorAdapter = await HATORAdapter.deploy(
    HATOR_CORE,
    HATOR_CORE, // custody address (same for simplicity)
    process.env.CAJA_LABORAL || ethers.constants.AddressZero,
    TREASURY_ADDRESS
  );
  await hatorAdapter.deployed();
  deployedAddresses.HATORAdapter = hatorAdapter.address;
  console.log("✅ HATORAdapter deployed to:", hatorAdapter.address);

  // TokenCityAdapter
  const TokenCityAdapter = await ethers.getContractFactory("TokenCityAdapter");
  const tokenCityAdapter = await TokenCityAdapter.deploy(
    TOKEN_CITY_API,
    TOKEN_CITY_API, // wallet manager address
    TREASURY_ADDRESS
  );
  await tokenCityAdapter.deployed();
  deployedAddresses.TokenCityAdapter = tokenCityAdapter.address;
  console.log("✅ TokenCityAdapter deployed to:", tokenCityAdapter.address);

  // ============================================
  // Step 4: Deploy DEX
  // ============================================
  
  console.log("\n🚀 STEP 4: Deploying CoopDEX...");
  console.log("-".repeat(40));

  const CoopDEX = await ethers.getContractFactory("CoopDEX");
  const coopDEX = await CoopDEX.deploy(goldToken.address, brickkenAdapter.address);
  await coopDEX.deployed();
  deployedAddresses.CoopDEX = coopDEX.address;
  console.log("✅ CoopDEX deployed to:", coopDEX.address);

  // ============================================
  // Step 5: Deploy DAO
  // ============================================
  
  console.log("\n🚀 STEP 5: Deploying PuebloUnidosDAO...");
  console.log("-".repeat(40));

  const PuebloUnidosDAO = await ethers.getContractFactory("PuebloUnidosDAO");
  const dao = await PuebloUnidosDAO.deploy(eqtToken.address, TREASURY_ADDRESS);
  await dao.deployed();
  deployedAddresses.DAO = dao.address;
  console.log("✅ PuebloUnidosDAO deployed to:", dao.address);

  // ============================================
  // Step 6: Grant Roles and Configure
  // ============================================
  
  console.log("\n🔐 STEP 6: Granting Roles and Configuring...");
  console.log("-".repeat(40));

  // Grant MINTER_ROLE on WKToken to WorkTracker
  const MINTER_ROLE = await wktToken.MINTER_ROLE();
  await wktToken.grantRole(MINTER_ROLE, workTracker.address);
  console.log("✅ Granted MINTER_ROLE on WKToken to WorkTracker");

  // Grant MINTER_ROLE on EQToken to ResidenceEquity and LockVault
  const EQT_MINTER_ROLE = await eqtToken.MINTER_ROLE();
  await eqtToken.grantRole(EQT_MINTER_ROLE, residenceEquity.address);
  await eqtToken.grantRole(EQT_MINTER_ROLE, lockVault.address);
  console.log("✅ Granted MINTER_ROLE on EQToken to ResidenceEquity and LockVault");

  // Grant WHITELIST_ADMIN on EQToken to DAO and LockVault
  const WHITELIST_ADMIN = await eqtToken.WHITELIST_ADMIN();
  await eqtToken.grantRole(WHITELIST_ADMIN, dao.address);
  await eqtToken.grantRole(WHITELIST_ADMIN, lockVault.address);
  console.log("✅ Granted WHITELIST_ADMIN on EQToken to DAO and LockVault");

  // Grant COLLATERAL_MANAGER on LockVault to CoopDEX
  const COLLATERAL_MANAGER = await lockVault.COLLATERAL_MANAGER();
  await lockVault.grantRole(COLLATERAL_MANAGER, coopDEX.address);
  console.log("✅ Granted COLLATERAL_MANAGER on LockVault to CoopDEX");

  // Grant ORACLE_ROLE on CoopDEX to deployer (to be replaced with Chainlink)
  const ORACLE_ROLE = await coopDEX.ORACLE_ROLE();
  await coopDEX.grantRole(ORACLE_ROLE, deployerAddress);
  console.log("✅ Granted ORACLE_ROLE on CoopDEX to deployer");

  // Grant LIQUIDITY_PROVIDER on CoopDEX to DAO
  const LIQUIDITY_PROVIDER = await coopDEX.LIQUIDITY_PROVIDER();
  await coopDEX.grantRole(LIQUIDITY_PROVIDER, dao.address);
  console.log("✅ Granted LIQUIDITY_PROVIDER on CoopDEX to DAO");

  // Grant PROPOSER_ROLE on DAO to deployer
  const PROPOSER_ROLE = await dao.PROPOSER_ROLE();
  await dao.grantRole(PROPOSER_ROLE, deployerAddress);
  console.log("✅ Granted PROPOSER_ROLE on DAO to deployer");

  // Grant OPERATOR_ROLE on banking adapters to CoopDEX and DAO
  const OPERATOR_ROLE = await brickkenAdapter.OPERATOR_ROLE();
  await brickkenAdapter.grantRole(OPERATOR_ROLE, coopDEX.address);
  await brickkenAdapter.grantRole(OPERATOR_ROLE, dao.address);
  await hatorAdapter.grantRole(OPERATOR_ROLE, coopDEX.address);
  await hatorAdapter.grantRole(OPERATOR_ROLE, dao.address);
  await tokenCityAdapter.grantRole(OPERATOR_ROLE, coopDEX.address);
  await tokenCityAdapter.grantRole(OPERATOR_ROLE, dao.address);
  console.log("✅ Granted OPERATOR_ROLE on banking adapters to CoopDEX and DAO");

  // ============================================
  // Step 7: Initial Configuration
  // ============================================
  
  console.log("\n⚙️ STEP 7: Initial Configuration...");
  console.log("-".repeat(40));

  // Set initial exchange rate on CoopDEX (1 GOLD = 1 EUR)
  await coopDEX.updatePrice(ethers.utils.parseEther("1"));
  console.log("✅ Set initial gold price to 1 EUR per GOLD");

  // Set initial exchange rates on adapters
  await brickkenAdapter.updateExchangeRate(
    ethers.utils.parseEther("1"),
    ethers.utils.parseEther("1")
  );
  console.log("✅ Set initial exchange rate on BrickkenAdapter");

  await hatorAdapter.updateExchangeRate(
    ethers.utils.parseEther("1"),
    ethers.utils.parseEther("1")
  );
  console.log("✅ Set initial exchange rate on HATORAdapter");

  await tokenCityAdapter.updateExchangeRate(
    ethers.utils.parseEther("1"),
    ethers.utils.parseEther("1")
  );
  console.log("✅ Set initial exchange rate on TokenCityAdapter");

  // ============================================
  // Step 8: Verify Contracts (Optional)
  // ============================================
  
  if (process.env.VERIFY_CONTRACTS === "true") {
    console.log("\n🔍 STEP 8: Verifying Contracts on Etherscan...");
    console.log("-".repeat(40));
    
    // Verification would happen here via hardhat-etherscan plugin
    // This is handled by a separate script or after deployment
    console.log("⚠️ Contract verification skipped. Run 'npx hardhat verify' manually.");
  }

  // ============================================
  // Summary
  // ============================================
  
  console.log("\n" + "=".repeat(60));
  console.log("✅ DEPLOYMENT COMPLETE!");
  console.log("=".repeat(60));
  console.log("\n📦 Deployed Addresses:");
  console.log("-".repeat(40));
  
  for (const [name, address] of Object.entries(deployedAddresses)) {
    console.log(`   ${name.padEnd(25)}: ${address}`);
  }
  
  console.log("\n📁 Addresses saved to: deployments.json");
  
  // Save addresses to file
  const fs = require("fs");
  const deployments = {
    network: network.name,
    deployer: deployerAddress,
    timestamp: new Date().toISOString(),
    addresses: deployedAddresses
  };
  
  fs.writeFileSync(
    "./deployments.json",
    JSON.stringify(deployments, null, 2)
  );
  
  console.log("\n🔐 Role Summary:");
  console.log("   - WKToken MINTER → WorkTracker");
  console.log("   - EQToken MINTER → ResidenceEquity, LockVault");
  console.log("   - EQToken WHITELIST_ADMIN → DAO, LockVault");
  console.log("   - LockVault COLLATERAL_MANAGER → CoopDEX");
  console.log("   - CoopDEX LIQUIDITY_PROVIDER → DAO");
  console.log("   - DAO PROPOSER_ROLE → Deployer");
  console.log("   - Banking Adapters OPERATOR_ROLE → CoopDEX, DAO");
  
  console.log("\n📝 Next Steps:");
  console.log("   1. Run 'npm run setup-investors' to lock initial GOLD");
  console.log("   2. Run 'npm run add-liquidity' to seed CoopDEX pool");
  console.log("   3. Run 'npm run whitelist-residents' to add first residents");
  console.log("   4. Configure KYC for users via BrickkenAdapter");
  console.log("   5. Set up Chainlink Keepers for equity accrual oracle");
  
  console.log("\n" + "=".repeat(60));
}

// Execute deployment
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ Deployment failed:", error);
    process.exit(1);
  });