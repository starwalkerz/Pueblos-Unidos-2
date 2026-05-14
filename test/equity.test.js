// test/Equity.test.js
// Pueblos Unidos 2 - Equity Token Test Suite
// Tests EQToken minting, vesting, whitelist, caps, and ResidenceEquity time-based accrual

const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Equity System", function () {
  let eqtToken;
  let residenceEquity;
  let owner;
  let resident1;
  let resident2;
  let worker1;
  let admin;
  let whitelistAdmin;
  let other;

  const FULL_UNIT_EQT = ethers.utils.parseEther("100000");
  const ONE_YEAR_SECONDS = 365 * 24 * 3600;
  const TEN_YEARS_SECONDS = 10 * ONE_YEAR_SECONDS;
  const MAX_EQUITY_PER_COOP = ethers.utils.parseEther("5");
  const MAX_TOTAL_EQUITY = ethers.utils.parseEther("20");

  beforeEach(async function () {
    [owner, resident1, resident2, worker1, admin, whitelistAdmin, other] = await ethers.getSigners();

    // Deploy EQToken
    const EQToken = await ethers.getContractFactory("EQToken");
    eqtToken = await EQToken.deploy();
    await eqtToken.deployed();

    // Deploy ResidenceEquity
    const ResidenceEquity = await ethers.getContractFactory("ResidenceEquity");
    residenceEquity = await ResidenceEquity.deploy(eqtToken.address);
    await residenceEquity.deployed();

    // Grant roles
    const MINTER_ROLE = await eqtToken.MINTER_ROLE();
    await eqtToken.grantRole(MINTER_ROLE, residenceEquity.address);
    await eqtToken.grantRole(MINTER_ROLE, owner.address);

    const WHITELIST_ADMIN = await eqtToken.WHITELIST_ADMIN();
    await eqtToken.grantRole(WHITELIST_ADMIN, whitelistAdmin.address);

    const ADMIN_ROLE = await residenceEquity.ADMIN_ROLE();
    await residenceEquity.grantRole(ADMIN_ROLE, admin.address);

    const HOUSING_MANAGER = await residenceEquity.HOUSING_MANAGER();
    await residenceEquity.grantRole(HOUSING_MANAGER, admin.address);

    // Create a housing unit
    await residenceEquity.connect(admin).createHousingUnit(resident1.address, "ipfs://test-metadata");
  });

  describe("EQToken - Deployment", function () {
    it("should have correct name and symbol", async function () {
      expect(await eqtToken.name()).to.equal("Pueblos Unidos Equity");
      expect(await eqtToken.symbol()).to.equal("EQT");
    });

    it("should have correct role setup", async function () {
      const WHITELIST_ADMIN = await eqtToken.WHITELIST_ADMIN();
      expect(await eqtToken.hasRole(WHITELIST_ADMIN, whitelistAdmin.address)).to.be.true;
    });
  });

  describe("EQToken - Whitelist", function () {
    it("should allow whitelist admin to add users to whitelist", async function () {
      await eqtToken.connect(whitelistAdmin).addToWhitelist(resident1.address);
      expect(await eqtToken.isWhitelisted(resident1.address)).to.be.true;
    });

    it("should allow batch whitelist addition", async function () {
      const users = [resident1.address, resident2.address, worker1.address];
      await eqtToken.connect(whitelistAdmin).batchAddToWhitelist(users);
      
      for (const user of users) {
        expect(await eqtToken.isWhitelisted(user)).to.be.true;
      }
    });

    it("should allow whitelist admin to remove users", async function () {
      await eqtToken.connect(whitelistAdmin).addToWhitelist(resident1.address);
      expect(await eqtToken.isWhitelisted(resident1.address)).to.be.true;
      
      await eqtToken.connect(whitelistAdmin).removeFromWhitelist(resident1.address);
      expect(await eqtToken.isWhitelisted(resident1.address)).to.be.false;
    });
  });

  describe("EQToken - Minting Equity", function () {
    const amount = ethers.utils.parseEther("1");

    beforeEach(async function () {
      await eqtToken.connect(whitelistAdmin).addToWhitelist(resident1.address);
    });

    it("should allow minter to mint equity tokens", async function () {
      const balanceBefore = await eqtToken.balanceOf(resident1.address);
      
      await eqtToken.connect(owner).mintEquity(
        resident1.address,
        0, // Housing
        amount,
        TEN_YEARS_SECONDS
      );
      
      const balanceAfter = await eqtToken.balanceOf(resident1.address);
      expect(balanceAfter.sub(balanceBefore)).to.equal(amount);
    });

    it("should track equity holdings correctly", async function () {
      await eqtToken.connect(owner).mintEquity(
        resident1.address,
        0, // Housing
        amount,
        TEN_YEARS_SECONDS
      );
      
      const holding = await eqtToken.getEquityHolding(resident1.address, 0);
      expect(holding.asset).to.equal(0);
      expect(holding.amount).to.equal(amount);
      expect(holding.vestingEnd).to.be.gt(0);
    });

    it("should enforce per-coop equity cap (5%)", async function () {
      const maxAmount = MAX_EQUITY_PER_COOP;
      await eqtToken.connect(owner).mintEquity(
        resident1.address,
        0, // Housing
        maxAmount,
        TEN_YEARS_SECONDS
      );
      
      await expect(
        eqtToken.connect(owner).mintEquity(
          resident1.address,
          0, // Housing
          ethers.utils.parseEther("1"),
          TEN_YEARS_SECONDS
        )
      ).to.be.revertedWith("EQToken: Exceeds per-coop equity cap");
    });

    it("should enforce total equity cap (20%)", async function () {
      // Mint to different asset types to reach total cap
      await eqtToken.connect(owner).mintEquity(
        resident1.address,
        0, // Housing
        MAX_TOTAL_EQUITY.div(2),
        TEN_YEARS_SECONDS
      );
      
      await eqtToken.connect(owner).mintEquity(
        resident1.address,
        1, // SolarFarm
        MAX_TOTAL_EQUITY.div(2),
        TEN_YEARS_SECONDS
      );
      
      await expect(
        eqtToken.connect(owner).mintEquity(
          resident1.address,
          2, // Greenhouse
          ethers.utils.parseEther("1"),
          TEN_YEARS_SECONDS
        )
      ).to.be.revertedWith("EQToken: Exceeds total equity cap per person");
    });
  });

  describe("EQToken - Vesting", function () {
    const amount = ethers.utils.parseEther("10");
    let vestingEnd;

    beforeEach(async function () {
      await eqtToken.connect(whitelistAdmin).addToWhitelist(resident1.address);
      
      await eqtToken.connect(owner).mintEquity(
        resident1.address,
        0, // Housing
        amount,
        TEN_YEARS_SECONDS
      );
      
      const holding = await eqtToken.getEquityHolding(resident1.address, 0);
      vestingEnd = holding.vestingEnd;
    });

    it("should not allow vesting before period ends", async function () {
      await expect(
        eqtToken.connect(resident1).vestEquity(0)
      ).to.be.revertedWith("EQToken: Vesting period not complete");
    });

    it("should allow vesting after period ends", async function () {
      // Fast forward time
      await ethers.provider.send("evm_increaseTime", [TEN_YEARS_SECONDS + 86400]);
      await ethers.provider.send("evm_mine");
      
      await expect(eqtToken.connect(resident1).vestEquity(0))
        .to.emit(eqtToken, "EquityVested")
        .withArgs(resident1.address, 0, amount);
      
      const holding = await eqtToken.getEquityHolding(resident1.address, 0);
      expect(holding.withdrawn).to.equal(amount);
    });
  });

  describe("EQToken - Transfer Restrictions", function () {
    const amount = ethers.utils.parseEther("10");

    beforeEach(async function () {
      await eqtToken.connect(whitelistAdmin).addToWhitelist(resident1.address);
      await eqtToken.connect(whitelistAdmin).addToWhitelist(resident2.address);
      
      await eqtToken.connect(owner).mintEquity(
        resident1.address,
        0, // Housing
        amount,
        TEN_YEARS_SECONDS
      );
    });

    it("should not allow direct transfers", async function () {
      await expect(
        eqtToken.connect(resident1).transfer(resident2.address, amount)
      ).to.be.revertedWith("EQToken: Direct transfers not allowed; use withdrawVestedEquity");
    });

    it("should allow withdrawVestedEquity after vesting", async function () {
      // Fast forward time
      await ethers.provider.send("evm_increaseTime", [TEN_YEARS_SECONDS + 86400]);
      await ethers.provider.send("evm_mine");
      
      await eqtToken.connect(resident1).vestEquity(0);
      
      const balanceBefore = await eqtToken.balanceOf(resident2.address);
      await eqtToken.connect(resident1).withdrawVestedEquity(0, resident2.address, amount);
      const balanceAfter = await eqtToken.balanceOf(resident2.address);
      
      expect(balanceAfter.sub(balanceBefore)).to.equal(amount);
    });
  });

  describe("ResidenceEquity - Check In/Out", function () {
    beforeEach(async function () {
      await eqtToken.connect(whitelistAdmin).addToWhitelist(resident1.address);
    });

    it("should allow resident to check in", async function () {
      await residenceEquity.connect(admin).checkIn(resident1.address, resident1.address);
      
      const info = await residenceEquity.getResidentInfo(resident1.address);
      expect(info.active).to.be.true;
      expect(info.housingUnit).to.equal(resident1.address);
    });

    it("should not allow checking into occupied unit", async function () {
      await residenceEquity.connect(admin).checkIn(resident1.address, resident1.address);
      
      await expect(
        residenceEquity.connect(admin).checkIn(resident2.address, resident1.address)
      ).to.be.revertedWith("ResidenceEquity: Unit already occupied");
    });

    it("should allow resident to check out", async function () {
      await residenceEquity.connect(admin).checkIn(resident1.address, resident1.address);
      await residenceEquity.connect(admin).checkOut(resident1.address);
      
      const info = await residenceEquity.getResidentInfo(resident1.address);
      expect(info.active).to.be.false;
    });
  });

  describe("ResidenceEquity - Time-Based Equity Accrual", function () {
    beforeEach(async function () {
      await eqtToken.connect(whitelistAdmin).addToWhitelist(resident1.address);
      await residenceEquity.connect(admin).checkIn(resident1.address, resident1.address);
    });

    it("should accrue equity over time", async function () {
      // Fast forward time by 1 year
      await ethers.provider.send("evm_increaseTime", [ONE_YEAR_SECONDS]);
      await ethers.provider.send("evm_mine");
      
      // Claim equity
      await residenceEquity.connect(admin).claimEquity(resident1.address);
      
      const info = await residenceEquity.getResidentInfo(resident1.address);
      // After 1 year, should have ~10% ownership (10% of 100,000 = 10,000 EQT)
      expect(info.percentOwned).to.be.closeTo(10, 1);
    });

    it("should calculate remaining time to full ownership correctly", async function () {
      // Fast forward time by 5 years
      await ethers.provider.send("evm_increaseTime", [5 * ONE_YEAR_SECONDS]);
      await ethers.provider.send("evm_mine");
      
      await residenceEquity.connect(admin).claimEquity(resident1.address);
      
      const { secondsRemaining, yearsRemaining } = await residenceEquity.getTimeToFullOwnership(resident1.address);
      expect(yearsRemaining).to.be.closeTo(5, 1);
    });

    it("should not double-count equity on multiple claims", async function () {
      // First claim after 1 year
      await ethers.provider.send("evm_increaseTime", [ONE_YEAR_SECONDS]);
      await ethers.provider.send("evm_mine");
      await residenceEquity.connect(admin).claimEquity(resident1.address);
      
      const info1 = await residenceEquity.getResidentInfo(resident1.address);
      const equity1 = info1.percentOwned;
      
      // Second claim after another year
      await ethers.provider.send("evm_increaseTime", [ONE_YEAR_SECONDS]);
      await ethers.provider.send("evm_mine");
      await residenceEquity.connect(admin).claimEquity(resident1.address);
      
      const info2 = await residenceEquity.getResidentInfo(resident1.address);
      expect(info2.percentOwned).to.be.gt(equity1);
    });
  });

  describe("ResidenceEquity - Housing Unit Management", function () {
    it("should allow creating new housing units", async function () {
      const tx = await residenceEquity.connect(admin).createHousingUnit(other.address, "ipfs://new-unit");
      const receipt = await tx.wait();
      
      const unitId = await residenceEquity.getUnitIdByAddress(other.address);
      expect(unitId).to.be.gt(0);
    });

    it("should allow updating housing unit metadata", async function () {
      await residenceEquity.connect(admin).updateHousingUnitMetadata(1, "ipfs://updated-metadata");
      
      const unit = await residenceEquity.getHousingUnit(1);
      expect(unit.metadataURI).to.equal("ipfs://updated-metadata");
    });
  });

  describe("ResidenceEquity - Batch Operations", function () {
    beforeEach(async function () {
      await eqtToken.connect(whitelistAdmin).addToWhitelist(resident1.address);
      await eqtToken.connect(whitelistAdmin).addToWhitelist(resident2.address);
      await residenceEquity.connect(admin).checkIn(resident1.address, resident1.address);
      await residenceEquity.connect(admin).checkIn(resident2.address, resident2.address);
    });

    it("should batch claim equity for multiple residents", async function () {
      await ethers.provider.send("evm_increaseTime", [ONE_YEAR_SECONDS]);
      await ethers.provider.send("evm_mine");
      
      await residenceEquity.connect(admin).batchClaimEquity([resident1.address, resident2.address]);
      
      const info1 = await residenceEquity.getResidentInfo(resident1.address);
      const info2 = await residenceEquity.getResidentInfo(resident2.address);
      
      expect(info1.percentOwned).to.be.gt(0);
      expect(info2.percentOwned).to.be.gt(0);
    });
  });

  describe("ResidenceEquity - Admin Functions", function () {
    it("should allow admin to pause and unpause", async function () {
      await residenceEquity.connect(admin).pause();
      expect(await residenceEquity.paused()).to.be.true;
      
      await residenceEquity.connect(admin).unpause();
      expect(await residenceEquity.paused()).to.be.false;
    });

    it("should not allow check-in when paused", async function () {
      await residenceEquity.connect(admin).pause();
      
      await expect(
        residenceEquity.connect(admin).checkIn(resident1.address, resident1.address)
      ).to.be.reverted;
    });
  });

  describe("EQToken - Admin Functions", function () {
    it("should allow setting vesting periods", async function () {
      const VESTING_MANAGER = await eqtToken.VESTING_MANAGER();
      await eqtToken.grantRole(VESTING_MANAGER, admin.address);
      
      const newPeriod = 5 * 365 * 24 * 3600;
      await eqtToken.connect(admin).setVestingPeriod(0, newPeriod);
      
      // Verify by minting with default period
      await eqtToken.connect(whitelistAdmin).addToWhitelist(resident1.address);
      await eqtToken.connect(owner).mintEquity(
        resident1.address,
        0,
        ethers.utils.parseEther("1"),
        0 // Use default
      );
      
      const holding = await eqtToken.getEquityHolding(resident1.address, 0);
      const actualVestingPeriod = holding.vestingEnd - holding.vestingStart;
      expect(actualVestingPeriod).to.equal(newPeriod);
    });
  });
});