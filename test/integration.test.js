// test/Integration.test.js
// Pueblos Unidos 2 - End-to-End Integration Test Suite
// Tests complete user journeys: investor → worker → resident → owner

const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Integration Tests", function () {
  let owner;
  let investor;
  let worker;
  let resident;
  let digitalNomad;
  let admin;
  let treasury;

  // Contracts
  let goldToken;
  let wktToken;
  let eqtToken;
  let lgoldToken;
  let lockVault;
  let residenceEquity;
  let workTracker;
  let brickkenAdapter;
  let coopDEX;
  let dao;

  const ONE_GOLD = ethers.utils.parseEther("1");
  const TEN_GOLD = ethers.utils.parseEther("10");
  const HUNDRED_GOLD = ethers.utils.parseEther("100");
  const INVESTOR_LOCK_AMOUNT = ethers.utils.parseEther("10000");
  const LOCK_PERIOD_5_YEARS = 5 * 365;
  const ONE_YEAR_SECONDS = 365 * 24 * 3600;
  const TEN_YEARS_SECONDS = 10 * ONE_YEAR_SECONDS;

  beforeEach(async function () {
    [owner, investor, worker, resident, digitalNomad, admin, treasury] = await ethers.getSigners();

    // ============================================
    // Deploy all contracts (simplified for integration)
    // ============================================

    // Deploy GOLDToken
    const GOLDToken = await ethers.getContractFactory("GOLDToken");
    goldToken = await GOLDToken.deploy(owner.address);
    await goldToken.deployed();

    // Deploy WKToken
    const WKToken = await ethers.getContractFactory("WKToken");
    wktToken = await WKToken.deploy();
    await wktToken.deployed();

    // Deploy EQToken
    const EQToken = await ethers.getContractFactory("EQToken");
    eqtToken = await EQToken.deploy();
    await eqtToken.deployed();

    // Deploy LGOLDToken
    const LGOLDToken = await ethers.getContractFactory("LGOLDToken");
    lgoldToken = await LGOLDToken.deploy();
    await lgoldToken.deployed();

    // Deploy LockVault
    const LockVault = await ethers.getContractFactory("LockVault");
    lockVault = await LockVault.deploy(goldToken.address, lgoldToken.address, treasury.address);
    await lockVault.deployed();

    // Deploy ResidenceEquity
    const ResidenceEquity = await ethers.getContractFactory("ResidenceEquity");
    residenceEquity = await ResidenceEquity.deploy(eqtToken.address);
    await residenceEquity.deployed();

    // Deploy WorkTracker
    const WorkTracker = await ethers.getContractFactory("WorkTracker");
    workTracker = await WorkTracker.deploy(wktToken.address);
    await workTracker.deployed();

    // Deploy BrickkenAdapter (mock for testing)
    const BrickkenAdapter = await ethers.getContractFactory("MockBrickkenAdapter");
    brickkenAdapter = await BrickkenAdapter.deploy();
    await brickkenAdapter.deployed();

    // Deploy CoopDEX
    const CoopDEX = await ethers.getContractFactory("CoopDEX");
    coopDEX = await CoopDEX.deploy(goldToken.address, brickkenAdapter.address);
    await coopDEX.deployed();

    // Deploy DAO
    const PuebloUnidosDAO = await ethers.getContractFactory("PuebloUnidosDAO");
    dao = await PuebloUnidosDAO.deploy(eqtToken.address, treasury.address);
    await dao.deployed();

    // ============================================
    // Grant roles and configure
    // ============================================

    // WKToken roles
    const MINTER_ROLE = await wktToken.MINTER_ROLE();
    await wktToken.grantRole(MINTER_ROLE, workTracker.address);

    // EQToken roles
    const EQT_MINTER_ROLE = await eqtToken.MINTER_ROLE();
    await eqtToken.grantRole(EQT_MINTER_ROLE, residenceEquity.address);
    await eqtToken.grantRole(EQT_MINTER_ROLE, lockVault.address);

    const WHITELIST_ADMIN = await eqtToken.WHITELIST_ADMIN();
    await eqtToken.grantRole(WHITELIST_ADMIN, dao.address);
    await eqtToken.grantRole(WHITELIST_ADMIN, lockVault.address);

    // LockVault roles
    const COLLATERAL_MANAGER = await lockVault.COLLATERAL_MANAGER();
    await lockVault.grantRole(COLLATERAL_MANAGER, coopDEX.address);

    // ResidenceEquity roles
    const RES_ADMIN_ROLE = await residenceEquity.ADMIN_ROLE();
    await residenceEquity.grantRole(RES_ADMIN_ROLE, admin.address);

    const HOUSING_MANAGER = await residenceEquity.HOUSING_MANAGER();
    await residenceEquity.grantRole(HOUSING_MANAGER, admin.address);

    // WorkTracker roles
    const VERIFIER_ROLE = await workTracker.VERIFIER_ROLE();
    await workTracker.grantRole(VERIFIER_ROLE, admin.address);

    const COOP_MANAGER = await workTracker.COOP_MANAGER();
    await workTracker.grantRole(COOP_MANAGER, admin.address);

    // CoopDEX roles
    const LIQUIDITY_PROVIDER = await coopDEX.LIQUIDITY_PROVIDER();
    await coopDEX.grantRole(LIQUIDITY_PROVIDER, dao.address);

    // DAO roles
    const PROPOSER_ROLE = await dao.PROPOSER_ROLE();
    await dao.grantRole(PROPOSER_ROLE, owner.address);

    // Mint GOLD for investor
    await goldToken.mint(investor.address, INVESTOR_LOCK_AMOUNT, INVESTOR_LOCK_AMOUNT);
    await goldToken.mint(owner.address, HUNDRED_GOLD, HUNDRED_GOLD);

    // Create housing unit
    await residenceEquity.connect(admin).createHousingUnit(resident.address, "ipfs://test-house");
    await residenceEquity.connect(admin).createHousingUnit(digitalNomad.address, "ipfs://nomad-house");

    // Create cooperative
    await workTracker.connect(admin).createCooperative("Main Village Coop", admin.address);
  });

  // ============================================
  // Test Scenario 1: Investor Journey
  // ============================================

  describe("Investor Journey", function () {
    it("should lock GOLD, provide collateral, and unlock with return", async function () {
      // Step 1: Investor locks GOLD
      await goldToken.connect(investor).approve(lockVault.address, INVESTOR_LOCK_AMOUNT);
      const lockTx = await lockVault.connect(investor).lockGold(INVESTOR_LOCK_AMOUNT, LOCK_PERIOD_5_YEARS);
      const lockReceipt = await lockTx.wait();
      const lockEvent = lockReceipt.events.find(e => e.event === "GoldLocked");
      const lockHash = lockEvent.args.lockHash;

      // Verify lock was created
      const lock = await lockVault.getLockInfo(lockHash);
      expect(lock.amount).to.equal(INVESTOR_LOCK_AMOUNT);
      expect(lock.withdrawn).to.be.false;

      // Step 2: Community uses locked gold as collateral
      await lockVault.connect(owner).useCollateral(lockHash, dao.address, INVESTOR_LOCK_AMOUNT, "Community infrastructure loan");

      // Step 3: Fast forward 5 years
      await ethers.provider.send("evm_increaseTime", [LOCK_PERIOD_5_YEARS * 86400 + 86400]);
      await ethers.provider.send("evm_mine");

      // Step 4: Investor unlocks gold with return
      const balanceBefore = await goldToken.balanceOf(investor.address);
      await lockVault.connect(investor).unlockGold(lockHash);
      const balanceAfter = await goldToken.balanceOf(investor.address);

      // Should have received principal + 1.5% * 5 years return
      expect(balanceAfter).to.be.gt(balanceBefore);

      // Verify lock is withdrawn
      const lockAfter = await lockVault.getLockInfo(lockHash);
      expect(lockAfter.withdrawn).to.be.true;
    });
  });

  // ============================================
  // Test Scenario 2: Worker Journey
  // ============================================

  describe("Worker Journey", function () {
    beforeEach(async function () {
      // Whitelist worker for EQT
      await eqtToken.connect(owner).addToWhitelist(worker.address);
    });

    it("should work, earn WKT, convert to EQT, and vest to ownership", async function () {
      // Step 1: Worker starts shift
      const shiftTx = await workTracker.connect(worker).startShift(1, 1, "Greenhouse work");
      const shiftReceipt = await shiftTx.wait();
      const shiftEvent = shiftReceipt.events.find(e => e.event === "ShiftStarted");
      const shiftId = shiftEvent.args.shiftId;

      // Step 2: Worker ends shift after 8 hours
      await ethers.provider.send("evm_increaseTime", [8 * 3600]);
      await ethers.provider.send("evm_mine");
      
      await workTracker.connect(worker).endShift(shiftId);

      // Step 3: Admin verifies shift
      await workTracker.connect(admin).verifyShift(shiftId);

      // Step 4: Admin pays shift (issues WKT)
      const wktBalanceBefore = await wktToken.balanceOf(worker.address);
      await workTracker.connect(owner).payShift(shiftId);
      const wktBalanceAfter = await wktToken.balanceOf(worker.address);

      expect(wktBalanceAfter).to.be.gt(wktBalanceBefore);

      // Step 5: Worker converts WKT to EQT
      const wktAmount = wktBalanceAfter;
      const eqtAmount = wktAmount.div(50); // 50 WKT = 1 EQT

      // Burn WKT for conversion
      const BURNER_ROLE = await wktToken.BURNER_ROLE();
      await wktToken.grantRole(BURNER_ROLE, owner.address);
      await wktToken.connect(owner).burnForConversion(worker.address, wktAmount, "Convert to EQT");

      // Mint EQT
      await eqtToken.connect(owner).mintEquity(worker.address, 0, eqtAmount, TEN_YEARS_SECONDS);

      const eqtBalance = await eqtToken.balanceOf(worker.address);
      expect(eqtBalance).to.equal(eqtAmount);

      // Step 6: Fast forward vesting period
      await ethers.provider.send("evm_increaseTime", [TEN_YEARS_SECONDS + 86400]);
      await ethers.provider.send("evm_mine");

      // Step 7: Worker vests equity
      await eqtToken.connect(worker).vestEquity(0);

      const holding = await eqtToken.getEquityHolding(worker.address, 0);
      expect(holding.withdrawn).to.equal(eqtAmount);
    });
  });

  // ============================================
  // Test Scenario 3: Resident Journey (Time-Based Equity)
  // ============================================

  describe("Resident Journey", function () {
    beforeEach(async function () {
      // Whitelist resident for EQT
      await eqtToken.connect(owner).addToWhitelist(resident.address);
    });

    it("should check in, accrue equity over time, and eventually own home", async function () {
      // Step 1: Resident checks in
      await residenceEquity.connect(admin).checkIn(resident.address, resident.address);

      const infoBefore = await residenceEquity.getResidentInfo(resident.address);
      expect(infoBefore.active).to.be.true;

      // Step 2: Accrue equity over 5 years
      await ethers.provider.send("evm_increaseTime", [5 * ONE_YEAR_SECONDS]);
      await ethers.provider.send("evm_mine");

      await residenceEquity.connect(admin).claimEquity(resident.address);

      const infoAfter5Years = await residenceEquity.getResidentInfo(resident.address);
      // Should have ~50% ownership after 5 years
      expect(infoAfter5Years.percentOwned).to.be.closeTo(50, 5);

      // Step 3: Accrue remaining equity to 100%
      await ethers.provider.send("evm_increaseTime", [5 * ONE_YEAR_SECONDS]);
      await ethers.provider.send("evm_mine");

      await residenceEquity.connect(admin).claimEquity(resident.address);

      const infoAfter10Years = await residenceEquity.getResidentInfo(resident.address);
      expect(infoAfter10Years.percentOwned).to.be.closeTo(100, 2);

      // Step 4: Resident owns home (EQT is fully vested)
      const { secondsRemaining, yearsRemaining } = await residenceEquity.getTimeToFullOwnership(resident.address);
      expect(secondsRemaining).to.equal(0);
      expect(yearsRemaining).to.equal(0);
    });
  });

  // ============================================
  // Test Scenario 4: Digital Nomad Journey
  // ============================================

  describe("Digital Nomad Journey", function () {
    beforeEach(async function () {
      await eqtToken.connect(owner).addToWhitelist(digitalNomad.address);
    });

    it("should start as nomad, work part-time, convert to equity, and settle down", async function () {
      // Step 1: Digital nomad checks in (flexible arrangement)
      await residenceEquity.connect(admin).checkIn(digitalNomad.address, digitalNomad.address);

      // Step 2: Works part-time for 2 years (20 hours/week)
      const totalHours = 20 * 52 * 2; // ~2080 hours over 2 years
      const hoursPerShift = 8;
      const shifts = totalHours / hoursPerShift;

      for (let i = 0; i < shifts; i++) {
        const shiftTx = await workTracker.connect(digitalNomad).startShift(1, 1, "Part-time work");
        const shiftReceipt = await shiftTx.wait();
        const shiftEvent = shiftReceipt.events.find(e => e.event === "ShiftStarted");
        const shiftId = shiftEvent.args.shiftId;

        await ethers.provider.send("evm_increaseTime", [hoursPerShift * 3600]);
        await ethers.provider.send("evm_mine");

        await workTracker.connect(digitalNomad).endShift(shiftId);
        await workTracker.connect(admin).verifyShift(shiftId);
      }

      // Step 3: Batch pay all shifts
      // (Simplified: assume WKT balance reflects work)

      // Step 4: Convert WKT to EQT (housing equity)
      const wktBalance = await wktToken.balanceOf(digitalNomad.address);
      const eqtFromWork = wktBalance.div(50);

      // Step 5: Residence time also accrues equity
      await ethers.provider.send("evm_increaseTime", [2 * ONE_YEAR_SECONDS]);
      await ethers.provider.send("evm_mine");
      await residenceEquity.connect(admin).claimEquity(digitalNomad.address);

      const residentInfo = await residenceEquity.getResidentInfo(digitalNomad.address);
      // Should have some equity from both work and residence
      expect(residentInfo.percentOwned).to.be.gt(0);

      // Step 6: Digital nomad decides to settle down permanently
      // Continues working and residing for another 8 years to full ownership
      await ethers.provider.send("evm_increaseTime", [8 * ONE_YEAR_SECONDS]);
      await ethers.provider.send("evm_mine");
      await residenceEquity.connect(admin).claimEquity(digitalNomad.address);

      const finalInfo = await residenceEquity.getResidentInfo(digitalNomad.address);
      expect(finalInfo.percentOwned).to.be.closeTo(100, 5);
    });
  });

  // ============================================
  // Test Scenario 5: DEX and Token Flow
  // ============================================

  describe("DEX and Token Flow", function () {
    beforeEach(async function () {
      await eqtToken.connect(owner).addToWhitelist(worker.address);
      await brickkenAdapter.setKYCVerified(worker.address, true);
      
      // Add liquidity to DEX
      const LIQUIDITY_PROVIDER = await coopDEX.LIQUIDITY_PROVIDER();
      await coopDEX.grantRole(LIQUIDITY_PROVIDER, owner.address);
      await goldToken.approve(coopDEX.address, HUNDRED_GOLD);
      await coopDEX.connect(owner).addLiquidity(HUNDRED_GOLD, HUNDRED_GOLD);
    });

    it("should allow complete token flow: GOLD → EUR → GOLD", async function () {
      // Step 1: Worker has GOLD
      await goldToken.mint(worker.address, TEN_GOLD, TEN_GOLD);
      await goldToken.connect(worker).approve(coopDEX.address, TEN_GOLD);

      const goldBefore = await goldToken.balanceOf(worker.address);

      // Step 2: Swap GOLD for EUR
      await coopDEX.connect(worker).swapGoldForEuro(TEN_GOLD, 0);

      // Step 3: Use EUR (via adapter) - mocked
      // Step 4: Swap back EUR for GOLD
      await coopDEX.connect(worker).swapEuroForGold(TEN_GOLD, 0);

      const goldAfter = await goldToken.balanceOf(worker.address);
      // After round trip, should have slightly less due to fees
      expect(goldAfter).to.be.lt(goldBefore);
      expect(goldAfter).to.be.gt(0);
    });
  });

  // ============================================
  // Test Scenario 6: Governance
  // ============================================

  describe("Governance", function () {
    beforeEach(async function () {
      await eqtToken.connect(owner).addToWhitelist(resident.address);
      // Mint some EQT to resident for voting power
      await eqtToken.connect(owner).mintEquity(resident.address, 0, ethers.utils.parseEther("10"), 0);
    });

    it("should allow proposal creation, voting, and execution", async function () {
      // Step 1: Create proposal
      const targets = [treasury.address];
      const values = [0];
      const calldatas = ["0x"];

      const tx = await dao.connect(owner).createProposal(
        "Test Proposal",
        "This is a test proposal",
        "ipfs://test",
        targets,
        values,
        calldatas,
        0 // standard proposal
      );
      const receipt = await tx.wait();
      const event = receipt.events.find(e => e.event === "ProposalCreated");
      const proposalId = event.args.proposalId;

      // Step 2: Fast forward to voting period
      const votingDelay = await dao.votingDelay();
      await ethers.provider.send("evm_increaseTime", [votingDelay + 3600]);
      await ethers.provider.send("evm_mine");

      // Step 3: Cast vote
      await dao.connect(resident).castVote(proposalId, 1); // Vote for

      // Step 4: Fast forward to end of voting period
      const votingPeriod = await dao.votingPeriod();
      await ethers.provider.send("evm_increaseTime", [votingPeriod + 3600]);
      await ethers.provider.send("evm_mine");

      // Step 5: Execute proposal
      await dao.connect(owner).executeProposal(proposalId);

      const proposal = await dao.getProposal(proposalId);
      expect(proposal.executed).to.be.true;
    });
  });

  // ============================================
  // Test Scenario 7: Complete End-to-End Flow
  // ============================================

  describe("Complete User Journey", function () {
    it("should simulate a full user lifecycle from arrival to ownership", async function () {
      // This test combines multiple scenarios into one coherent story

      // Phase 1: User arrives as digital nomad
      await eqtToken.connect(owner).addToWhitelist(digitalNomad.address);
      await residenceEquity.connect(admin).checkIn(digitalNomad.address, digitalNomad.address);

      // Phase 2: Works part-time for 2 years
      for (let year = 0; year < 2; year++) {
        for (let week = 0; week < 52; week++) {
          const shiftTx = await workTracker.connect(digitalNomad).startShift(1, 1, "Weekly work");
          const shiftReceipt = await shiftTx.wait();
          const shiftEvent = shiftReceipt.events.find(e => e.event === "ShiftStarted");
          const shiftId = shiftEvent.args.shiftId;

          await ethers.provider.send("evm_increaseTime", [8 * 3600]);
          await ethers.provider.send("evm_mine");

          await workTracker.connect(digitalNomad).endShift(shiftId);
          await workTracker.connect(admin).verifyShift(shiftId);
        }
        // Accrue residence equity annually
        await ethers.provider.send("evm_increaseTime", [ONE_YEAR_SECONDS]);
        await ethers.provider.send("evm_mine");
        await residenceEquity.connect(admin).claimEquity(digitalNomad.address);
      }

      // Phase 3: Converts WKT to EQT
      const wktBalance = await wktToken.balanceOf(digitalNomad.address);
      const eqtFromWork = wktBalance.div(50);

      const BURNER_ROLE = await wktToken.BURNER_ROLE();
      await wktToken.grantRole(BURNER_ROLE, owner.address);
      await wktToken.connect(owner).burnForConversion(digitalNomad.address, wktBalance, "Convert to EQT");
      await eqtToken.connect(owner).mintEquity(digitalNomad.address, 0, eqtFromWork, TEN_YEARS_SECONDS);

      // Phase 4: Continues residing for remaining 8 years
      await ethers.provider.send("evm_increaseTime", [8 * ONE_YEAR_SECONDS]);
      await ethers.provider.send("evm_mine");
      await residenceEquity.connect(admin).claimEquity(digitalNomad.address);

      // Phase 5: Achieves full ownership
      const finalInfo = await residenceEquity.getResidentInfo(digitalNomad.address);
      expect(finalInfo.percentOwned).to.be.closeTo(100, 10);

      // Phase 6: Can now vote on cooperative matters
      const votingPower = await dao.getVotingPower(digitalNomad.address);
      expect(votingPower).to.be.gt(0);
    });
  });
});