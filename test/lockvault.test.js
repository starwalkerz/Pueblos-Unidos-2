// test/LockVault.test.js
// Pueblos Unidos 2 - LockVault Test Suite
// Tests investor gold locking, unlocking, collateral use, and edge cases

const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("LockVault", function () {
  let lockVault;
  let goldToken;
  let lgoldToken;
  let owner;
  let investor1;
  let investor2;
  let collateralManager;
  let treasury;
  let other;

  const MIN_LOCK = ethers.utils.parseEther("1000");
  const MAX_TOTAL_LOCK = ethers.utils.parseEther("3000000");
  const ONE_GOLD = ethers.utils.parseEther("1");
  const LOCK_PERIOD_3_YEARS = 3 * 365;
  const LOCK_PERIOD_5_YEARS = 5 * 365;
  const LOCK_PERIOD_7_YEARS = 7 * 365;

  beforeEach(async function () {
    [owner, investor1, investor2, collateralManager, treasury, other] = await ethers.getSigners();

    // Deploy GOLDToken
    const GOLDToken = await ethers.getContractFactory("GOLDToken");
    goldToken = await GOLDToken.deploy(owner.address);
    await goldToken.deployed();

    // Deploy LGOLDToken
    const LGOLDToken = await ethers.getContractFactory("LGOLDToken");
    lgoldToken = await LGOLDToken.deploy();
    await lgoldToken.deployed();

    // Deploy LockVault
    const LockVault = await ethers.getContractFactory("LockVault");
    lockVault = await LockVault.deploy(
      goldToken.address,
      lgoldToken.address,
      treasury.address
    );
    await lockVault.deployed();

    // Grant roles
    const COLLATERAL_MANAGER = await lockVault.COLLATERAL_MANAGER();
    await lockVault.grantRole(COLLATERAL_MANAGER, collateralManager.address);

    // Mint GOLD tokens for investors
    await goldToken.mint(investor1.address, MAX_TOTAL_LOCK, MAX_TOTAL_LOCK);
    await goldToken.mint(investor2.address, MAX_TOTAL_LOCK, MAX_TOTAL_LOCK);
  });

  describe("Deployment", function () {
    it("should set the correct gold token address", async function () {
      expect(await lockVault.goldToken()).to.equal(goldToken.address);
    });

    it("should set the correct LGOLD token address", async function () {
      expect(await lockVault.lgoldToken()).to.equal(lgoldToken.address);
    });

    it("should set the correct treasury address", async function () {
      expect(await lockVault.treasury()).to.equal(treasury.address);
    });

    it("should have zero total locked gold initially", async function () {
      expect(await lockVault.totalLockedGold()).to.equal(0);
    });
  });

  describe("Locking GOLD", function () {
    beforeEach(async function () {
      await goldToken.connect(investor1).approve(lockVault.address, MIN_LOCK);
    });

    it("should allow investor to lock GOLD", async function () {
      const tx = await lockVault.connect(investor1).lockGold(MIN_LOCK, LOCK_PERIOD_5_YEARS);
      const receipt = await tx.wait();

      // Check event
      const event = receipt.events.find(e => e.event === "GoldLocked");
      expect(event).to.not.be.undefined;
      expect(event.args.investor).to.equal(investor1.address);
      expect(event.args.amount).to.equal(MIN_LOCK);

      // Check lock was created
      const lockHash = event.args.lockHash;
      const lock = await lockVault.getLockInfo(lockHash);
      expect(lock.investor).to.equal(investor1.address);
      expect(lock.amount).to.equal(MIN_LOCK);
      expect(lock.withdrawn).to.be.false;

      // Check total locked gold increased
      expect(await lockVault.totalLockedGold()).to.equal(MIN_LOCK);
    });

    it("should mint an LGOLD proof token when locking", async function () {
      const tx = await lockVault.connect(investor1).lockGold(MIN_LOCK, LOCK_PERIOD_5_YEARS);
      const receipt = await tx.wait();

      const event = receipt.events.find(e => e.event === "GoldLocked");
      const lockId = event.args.lockId;

      // Check LGOLD token exists
      const lockMetadata = await lgoldToken.getLockMetadata(lockId);
      expect(lockMetadata.active).to.be.true;
      expect(lockMetadata.investor).to.equal(investor1.address);
      expect(lockMetadata.amount).to.equal(MIN_LOCK);
    });

    it("should revert if amount is below minimum", async function () {
      const smallAmount = MIN_LOCK.sub(ONE_GOLD);
      await expect(
        lockVault.connect(investor1).lockGold(smallAmount, LOCK_PERIOD_5_YEARS)
      ).to.be.revertedWith("LockVault: Below minimum lock");
    });

    it("should revert if lock period is too short", async function () {
      const shortPeriod = LOCK_PERIOD_3_YEARS - 1;
      await expect(
        lockVault.connect(investor1).lockGold(MIN_LOCK, shortPeriod)
      ).to.be.revertedWith("LockVault: Lock period too short (min 3 years)");
    });

    it("should revert if lock period is too long", async function () {
      const longPeriod = LOCK_PERIOD_7_YEARS + 1;
      await expect(
        lockVault.connect(investor1).lockGold(MIN_LOCK, longPeriod)
      ).to.be.revertedWith("LockVault: Lock period too long (max 7 years)");
    });

    it("should revert if total lock limit is exceeded", async function () {
      await lockVault.connect(investor1).lockGold(MAX_TOTAL_LOCK, LOCK_PERIOD_5_YEARS);
      await expect(
        lockVault.connect(investor2).lockGold(ONE_GOLD, LOCK_PERIOD_5_YEARS)
      ).to.be.revertedWith("LockVault: Exceeds total lock limit");
    });
  });

  describe("Unlocking GOLD", function () {
    let lockHash;

    beforeEach(async function () {
      await goldToken.connect(investor1).approve(lockVault.address, MIN_LOCK);
      const tx = await lockVault.connect(investor1).lockGold(MIN_LOCK, LOCK_PERIOD_5_YEARS);
      const receipt = await tx.wait();
      const event = receipt.events.find(e => e.event === "GoldLocked");
      lockHash = event.args.lockHash;
    });

    it("should not allow unlocking before lock period ends", async function () {
      await expect(
        lockVault.connect(investor1).unlockGold(lockHash)
      ).to.be.revertedWith("LockVault: Lock period not finished");
    });

    it("should allow unlocking after lock period ends with return", async function () {
      // Fast forward time by 5 years + 1 day
      await ethers.provider.send("evm_increaseTime", [LOCK_PERIOD_5_YEARS * 86400 + 86400]);
      await ethers.provider.send("evm_mine");

      const balanceBefore = await goldToken.balanceOf(investor1.address);
      const tx = await lockVault.connect(investor1).unlockGold(lockHash);
      const receipt = await tx.wait();

      // Check event
      const event = receipt.events.find(e => e.event === "GoldUnlocked");
      expect(event).to.not.be.undefined;
      expect(event.args.investor).to.equal(investor1.address);
      expect(event.args.principal).to.equal(MIN_LOCK);

      // Check return amount (should be principal + 1.5% * 5 years)
      const expectedReturn = MIN_LOCK.mul(150).mul(LOCK_PERIOD_5_YEARS).div(10000).div(365);
      expect(event.args.returnAmount).to.equal(expectedReturn);

      // Check balance increased
      const balanceAfter = await goldToken.balanceOf(investor1.address);
      expect(balanceAfter).to.be.gt(balanceBefore);

      // Check lock marked as withdrawn
      const lock = await lockVault.getLockInfo(lockHash);
      expect(lock.withdrawn).to.be.true;

      // Check total locked gold decreased
      expect(await lockVault.totalLockedGold()).to.equal(0);
    });

    it("should burn LGOLD proof token when unlocking", async function () {
      // Get lockId before unlock
      const lock = await lockVault.getLockInfo(lockHash);
      const lockId = lock.lockId;
      
      // Check LGOLD exists
      let lockMetadata = await lgoldToken.getLockMetadata(lockId);
      expect(lockMetadata.active).to.be.true;

      // Fast forward time
      await ethers.provider.send("evm_increaseTime", [LOCK_PERIOD_5_YEARS * 86400 + 86400]);
      await ethers.provider.send("evm_mine");

      await lockVault.connect(investor1).unlockGold(lockHash);

      // Check LGOLD burned
      lockMetadata = await lgoldToken.getLockMetadata(lockId);
      expect(lockMetadata.active).to.be.false;
    });
  });

  describe("Early Withdrawal", function () {
    let lockHash;

    beforeEach(async function () {
      await goldToken.connect(investor1).approve(lockVault.address, MIN_LOCK);
      const tx = await lockVault.connect(investor1).lockGold(MIN_LOCK, LOCK_PERIOD_5_YEARS);
      const receipt = await tx.wait();
      const event = receipt.events.find(e => e.event === "GoldLocked");
      lockHash = event.args.lockHash;
    });

    it("should allow early withdrawal with fee", async function () {
      const balanceBefore = await goldToken.balanceOf(investor1.address);
      const treasuryBalanceBefore = await goldToken.balanceOf(treasury.address);

      await lockVault.connect(investor1).earlyWithdraw(lockHash);

      const balanceAfter = await goldToken.balanceOf(investor1.address);
      const treasuryBalanceAfter = await goldToken.balanceOf(treasury.address);

      // Fee should be 10% (1000 basis points)
      const expectedFee = MIN_LOCK.mul(1000).div(10000);
      const expectedReturn = MIN_LOCK.sub(expectedFee);

      expect(balanceAfter.sub(balanceBefore)).to.equal(expectedReturn);
      expect(treasuryBalanceAfter.sub(treasuryBalanceBefore)).to.equal(expectedFee);

      const lock = await lockVault.getLockInfo(lockHash);
      expect(lock.withdrawn).to.be.true;
    });

    it("should not allow early withdrawal if collateral has been used", async function () {
      await lockVault.connect(collateralManager).useCollateral(
        lockHash,
        other.address,
        MIN_LOCK,
        "Test loan"
      );

      await expect(
        lockVault.connect(investor1).earlyWithdraw(lockHash)
      ).to.be.revertedWith("LockVault: Collateral used, cannot early withdraw");
    });
  });

  describe("Collateral Usage", function () {
    let lockHash;

    beforeEach(async function () {
      await goldToken.connect(investor1).approve(lockVault.address, MIN_LOCK);
      const tx = await lockVault.connect(investor1).lockGold(MIN_LOCK, LOCK_PERIOD_5_YEARS);
      const receipt = await tx.wait();
      const event = receipt.events.find(e => e.event === "GoldLocked");
      lockHash = event.args.lockHash;
    });

    it("should allow collateral manager to use locked gold as collateral", async function () {
      const tx = await lockVault.connect(collateralManager).useCollateral(
        lockHash,
        other.address,
        MIN_LOCK,
        "Community loan"
      );

      const receipt = await tx.wait();
      const event = receipt.events.find(e => e.event === "CollateralUsed");
      expect(event).to.not.be.undefined;
      expect(event.args.borrower).to.equal(other.address);
      expect(event.args.amount).to.equal(MIN_LOCK);
      expect(event.args.purpose).to.equal("Community loan");

      const lock = await lockVault.getLockInfo(lockHash);
      expect(lock.collateralUsed).to.be.true;
      expect(lock.collateralAmount).to.equal(MIN_LOCK);
    });

    it("should revert if non-collateral-manager tries to use collateral", async function () {
      await expect(
        lockVault.connect(investor1).useCollateral(lockHash, other.address, MIN_LOCK, "Test")
      ).to.be.reverted;
    });

    it("should allow releasing collateral", async function () {
      await lockVault.connect(collateralManager).useCollateral(
        lockHash,
        other.address,
        MIN_LOCK,
        "Community loan"
      );

      await lockVault.connect(collateralManager).releaseCollateral(lockHash);

      const lock = await lockVault.getLockInfo(lockHash);
      expect(lock.collateralUsed).to.be.false;
      expect(lock.collateralAmount).to.equal(0);
    });

    it("should prevent early withdrawal after collateral used", async function () {
      await lockVault.connect(collateralManager).useCollateral(
        lockHash,
        other.address,
        MIN_LOCK,
        "Community loan"
      );

      await expect(
        lockVault.connect(investor1).earlyWithdraw(lockHash)
      ).to.be.revertedWith("LockVault: Collateral used, cannot early withdraw");
    });
  });

  describe("View Functions", function () {
    it("should return correct investor locks", async function () {
      await goldToken.connect(investor1).approve(lockVault.address, MIN_LOCK);
      const tx = await lockVault.connect(investor1).lockGold(MIN_LOCK, LOCK_PERIOD_5_YEARS);
      const receipt = await tx.wait();
      const event = receipt.events.find(e => e.event === "GoldLocked");
      const lockHash = event.args.lockHash;

      const investorLocks = await lockVault.getInvestorLocks(investor1.address);
      expect(investorLocks.length).to.equal(1);
      expect(investorLocks[0]).to.equal(lockHash);
    });

    it("should return active locks correctly", async function () {
      await goldToken.connect(investor1).approve(lockVault.address, MIN_LOCK);
      const tx = await lockVault.connect(investor1).lockGold(MIN_LOCK, LOCK_PERIOD_5_YEARS);
      const receipt = await tx.wait();
      const event = receipt.events.find(e => e.event === "GoldLocked");
      const lockHash = event.args.lockHash;

      const activeLocks = await lockVault.getActiveInvestorLocks(investor1.address);
      expect(activeLocks.length).to.equal(1);
      expect(activeLocks[0]).to.equal(lockHash);
    });
  });

  describe("Admin Functions", function () {
    it("should allow admin to set treasury", async function () {
      await lockVault.setTreasury(other.address);
      expect(await lockVault.treasury()).to.equal(other.address);
    });

    it("should allow admin to set early withdrawal fee", async function () {
      await lockVault.setEarlyWithdrawalFee(2000); // 20%
      expect(await lockVault.earlyWithdrawalFee()).to.equal(2000);
    });

    it("should revert if early withdrawal fee exceeds max", async function () {
      await expect(
        lockVault.setEarlyWithdrawalFee(6000)
      ).to.be.revertedWith("LockVault: Fee too high (max 50%)");
    });

    it("should allow admin to pause and unpause", async function () {
      await lockVault.pause();
      expect(await lockVault.paused()).to.be.true;

      await lockVault.unpause();
      expect(await lockVault.paused()).to.be.false;
    });

    it("should prevent locking when paused", async function () {
      await lockVault.pause();
      await goldToken.connect(investor1).approve(lockVault.address, MIN_LOCK);
      
      await expect(
        lockVault.connect(investor1).lockGold(MIN_LOCK, LOCK_PERIOD_5_YEARS)
      ).to.be.reverted;
    });
  });

  describe("Emergency Withdraw", function () {
    it("should allow admin to emergency withdraw when paused", async function () {
      await goldToken.connect(investor1).approve(lockVault.address, MIN_LOCK);
      await lockVault.connect(investor1).lockGold(MIN_LOCK, LOCK_PERIOD_5_YEARS);
      
      await lockVault.pause();
      
      const balanceBefore = await goldToken.balanceOf(owner.address);
      await lockVault.emergencyWithdraw(owner.address, ONE_GOLD);
      const balanceAfter = await goldToken.balanceOf(owner.address);
      
      expect(balanceAfter.sub(balanceBefore)).to.equal(ONE_GOLD);
    });

    it("should not allow emergency withdraw when not paused", async function () {
      await expect(
        lockVault.emergencyWithdraw(owner.address, ONE_GOLD)
      ).to.be.reverted;
    });
  });
});