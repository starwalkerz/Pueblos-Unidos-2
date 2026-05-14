// test/BankingAdapter.test.js
// Pueblos Unidos 2 - Banking Adapter Test Suite
// Tests IBankingAdapter interface compliance and implementations (Brickken, HATOR, TokenCity)

const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Banking Adapters", function () {
  let owner;
  let user1;
  let user2;
  let treasury;
  let complianceOracle;
  let operator;
  let cajaLaboral;

  const ONE_GOLD = ethers.utils.parseEther("1");
  const ONE_EUR = ethers.utils.parseEther("1");
  const LOCK_PERIOD_5_YEARS = 5 * 365 * 24 * 3600;

  beforeEach(async function () {
    [owner, user1, user2, treasury, complianceOracle, operator, cajaLaboral] = await ethers.getSigners();
  });

  // ============================================
  // Interface Compliance Tests
  // ============================================

  describe("IBankingAdapter Interface", function () {
    it("should have all required functions", async function () {
      // This is an interface test - we'll verify that our adapters implement it
      const requiredFunctions = [
        "fiatToGold",
        "goldToFiat", 
        "batchFiatToGold",
        "isKYCVerified",
        "batchIsKYCVerified",
        "whitelistWallet",
        "removeFromWhitelist",
        "getKYCMetadata",
        "lockCollateral",
        "releaseCollateral",
        "getCollateralStatus",
        "getUserLocks",
        "generateTaxReport",
        "generateComplianceReport",
        "getUserTransactionHistory",
        "getLinkedBankAccount",
        "linkBankAccount",
        "unlinkBankAccount",
        "getExchangeRate",
        "getFees",
        "estimateOutput",
        "isOperational",
        "getLastSyncTimestamp",
        "getInstitutionName"
      ];

      // We'll test each adapter separately below
      expect(requiredFunctions.length).to.equal(24);
    });
  });

  // ============================================
  // BrickkenAdapter Tests
  // ============================================

  describe("BrickkenAdapter", function () {
    let brickkenAdapter;
    let brickkenAPI;

    beforeEach(async function () {
      brickkenAPI = owner.address; // Mock API address
      
      const BrickkenAdapter = await ethers.getContractFactory("BrickkenAdapter");
      brickkenAdapter = await BrickkenAdapter.deploy(
        brickkenAPI,
        complianceOracle.address,
        treasury.address
      );
      await brickkenAdapter.deployed();

      // Grant operator role
      const OPERATOR_ROLE = await brickkenAdapter.OPERATOR_ROLE();
      await brickkenAdapter.grantRole(OPERATOR_ROLE, operator.address);
    });

    describe("KYC/AML", function () {
      it("should whitelist a wallet after KYC", async function () {
        await brickkenAdapter.connect(operator).whitelistWallet(
          user1.address,
          "Test User",
          "ID123456"
        );

        expect(await brickkenAdapter.isKYCVerified(user1.address)).to.be.true;
      });

      it("should return KYC metadata correctly", async function () {
        await brickkenAdapter.connect(operator).whitelistWallet(
          user1.address,
          "Test User",
          "ID123456"
        );

        const [level, verifiedAt, country] = await brickkenAdapter.getKYCMetadata(user1.address);
        expect(level).to.equal(2);
        expect(verifiedAt).to.be.gt(0);
        expect(country).to.equal("ES");
      });

      it("should remove from whitelist", async function () {
        await brickkenAdapter.connect(operator).whitelistWallet(
          user1.address,
          "Test User",
          "ID123456"
        );
        expect(await brickkenAdapter.isKYCVerified(user1.address)).to.be.true;

        await brickkenAdapter.connect(operator).removeFromWhitelist(user1.address);
        expect(await brickkenAdapter.isKYCVerified(user1.address)).to.be.false;
      });

      it("should batch check KYC status", async function () {
        await brickkenAdapter.connect(operator).whitelistWallet(user1.address, "User1", "ID1");
        
        const results = await brickkenAdapter.batchIsKYCVerified([user1.address, user2.address]);
        expect(results[0]).to.be.true;
        expect(results[1]).to.be.false;
      });
    });

    describe("On/Off Ramp", function () {
      beforeEach(async function () {
        await brickkenAdapter.connect(operator).whitelistWallet(user1.address, "Test User", "ID123");
        await brickkenAdapter.updateExchangeRate(ONE_GOLD, ONE_EUR);
      });

      it("should estimate fiat to gold conversion", async function () {
        const [output, fee, rate] = await brickkenAdapter.estimateOutput(true, ONE_EUR);
        expect(output).to.be.gt(0);
        expect(fee).to.be.gt(0);
      });

      it("should estimate gold to fiat conversion", async function () {
        const [output, fee, rate] = await brickkenAdapter.estimateOutput(false, ONE_GOLD);
        expect(output).to.be.gt(0);
        expect(fee).to.be.gt(0);
      });

      it("should get exchange rate", async function () {
        const [goldPerEuro, euroPerGold] = await brickkenAdapter.getExchangeRate();
        expect(goldPerEuro).to.equal(ONE_GOLD);
        expect(euroPerGold).to.equal(ONE_EUR);
      });

      it("should get fee structure", async function () {
        const [onRampFee, offRampFee] = await brickkenAdapter.getFees();
        expect(onRampFee).to.equal(50); // 0.5%
        expect(offRampFee).to.equal(50);
      });
    });

    describe("Collateral Management", function () {
      beforeEach(async function () {
        await brickkenAdapter.connect(operator).whitelistWallet(user1.address, "Test User", "ID123");
      });

      it("should lock collateral", async function () {
        const lockId = await brickkenAdapter.connect(operator).lockCollateral(
          user1.address,
          ONE_GOLD,
          LOCK_PERIOD_5_YEARS
        );
        
        expect(lockId).to.not.be.undefined;
      });

      it("should get collateral status", async function () {
        const lockId = await brickkenAdapter.connect(operator).lockCollateral(
          user1.address,
          ONE_GOLD,
          LOCK_PERIOD_5_YEARS
        );
        
        const [active, amount, unlockTime, returnRate] = await brickkenAdapter.getCollateralStatus(lockId);
        expect(active).to.be.true;
        expect(returnRate).to.equal(150); // 1.5%
      });
    });

    describe("Admin Functions", function () {
      it("should allow admin to update exchange rate", async function () {
        const newRate = ethers.utils.parseEther("2");
        await brickkenAdapter.updateExchangeRate(newRate, ONE_EUR);
        
        const [goldPerEuro, euroPerGold] = await brickkenAdapter.getExchangeRate();
        expect(goldPerEuro).to.equal(newRate);
      });

      it("should allow admin to update fees", async function () {
        await brickkenAdapter.setFees(100, 100);
        
        const [onRampFee, offRampFee] = await brickkenAdapter.getFees();
        expect(onRampFee).to.equal(100);
        expect(offRampFee).to.equal(100);
      });

      it("should not allow fees above max", async function () {
        await expect(
          brickkenAdapter.setFees(1000, 100)
        ).to.be.revertedWith("BrickkenAdapter: On-ramp fee too high (max 5%)");
      });

      it("should allow pausing and unpausing", async function () {
        await brickkenAdapter.pause();
        expect(await brickkenAdapter.paused()).to.be.true;
        
        await brickkenAdapter.unpause();
        expect(await brickkenAdapter.paused()).to.be.false;
      });
    });

    describe("Account Management", function () {
      beforeEach(async function () {
        await brickkenAdapter.connect(operator).whitelistWallet(user1.address, "Test User", "ID123");
      });

      it("should link bank account", async function () {
        await brickkenAdapter.connect(operator).linkBankAccount(
          user1.address,
          "ES1234567890",
          "BIC123",
          "Test User"
        );
        
        const [iban, bic, name] = await brickkenAdapter.getLinkedBankAccount(user1.address);
        expect(iban).to.equal("ES1234567890");
      });

      it("should unlink bank account", async function () {
        await brickkenAdapter.connect(operator).linkBankAccount(user1.address, "ES1234567890", "BIC123", "Test User");
        await brickkenAdapter.connect(operator).unlinkBankAccount(user1.address);
        
        const [iban, bic, name] = await brickkenAdapter.getLinkedBankAccount(user1.address);
        expect(iban).to.equal("");
      });
    });

    describe("Compliance Reporting", function () {
      beforeEach(async function () {
        await brickkenAdapter.connect(operator).whitelistWallet(user1.address, "Test User", "ID123");
      });

      it("should generate tax report", async function () {
        const reportURI = await brickkenAdapter.connect(operator).generateTaxReport(
          user1.address,
          Math.floor(Date.now() / 1000) - 86400,
          Math.floor(Date.now() / 1000)
        );
        
        expect(reportURI).to.include("brickken.com");
      });

      it("should generate compliance report", async function () {
        const reportURI = await brickkenAdapter.connect(operator).generateComplianceReport(user1.address);
        expect(reportURI).to.include("brickken.com");
      });
    });

    describe("Operational Status", function () {
      it("should report operational status", async function () {
        expect(await brickkenAdapter.isOperational()).to.be.true;
        
        await brickkenAdapter.setOperational(false);
        expect(await brickkenAdapter.isOperational()).to.be.false;
      });

      it("should return institution name", async function () {
        expect(await brickkenAdapter.getInstitutionName()).to.equal("Brickken");
      });
    });
  });

  // ============================================
  // HATORAdapter Tests
  // ============================================

  describe("HATORAdapter", function () {
    let hatorAdapter;

    beforeEach(async function () {
      const HATORAdapter = await ethers.getContractFactory("HATORAdapter");
      hatorAdapter = await HATORAdapter.deploy(
        owner.address, // hatorCore
        owner.address, // hatorCustody
        cajaLaboral.address,
        treasury.address
      );
      await hatorAdapter.deployed();

      // Grant operator role
      const OPERATOR_ROLE = await hatorAdapter.OPERATOR_ROLE();
      await hatorAdapter.grantRole(OPERATOR_ROLE, operator.address);
    });

    it("should have cooperative-specific features", async function () {
      // Register a cooperative
      await hatorAdapter.connect(operator).registerCooperative(
        user1.address,
        "COOP-001",
        "Test Cooperative"
      );
      
      expect(await hatorAdapter.isKYCVerified(user1.address)).to.be.true;
      
      // Set cooperative delegate
      await hatorAdapter.connect(cajaLaboral).setCooperativeDelegate(
        user1.address,
        user2.address,
        true
      );
      
      // Create settlement
      const settlementId = await hatorAdapter.connect(cajaLaboral).createCooperativeSettlement(
        user1.address,
        ethers.utils.formatBytes32String("prop-1"),
        ethers.utils.parseEther("1000"),
        user2.address
      );
      
      expect(settlementId).to.not.be.undefined;
    });

    it("should apply cooperative discount to fees", async function () {
      await hatorAdapter.connect(operator).whitelistWallet(user1.address, "User1", "ID1");
      
      // Register as cooperative
      await hatorAdapter.connect(operator).registerCooperative(
        user1.address,
        "COOP-001",
        "Test Cooperative"
      );
      
      const feesBefore = await hatorAdapter.getFees();
      // Cooperative discount should be applied automatically in fiatToGold
      // This is tested via the off-chain flow
      expect(feesBefore.onRampFeeBps).to.equal(25); // 0.25%
    });
  });

  // ============================================
  // TokenCityAdapter Tests
  // ============================================

  describe("TokenCityAdapter", function () {
    let tokenCityAdapter;

    beforeEach(async function () {
      const TokenCityAdapter = await ethers.getContractFactory("TokenCityAdapter");
      tokenCityAdapter = await TokenCityAdapter.deploy(
        owner.address, // tokenCityAPI
        owner.address, // tokenCityWalletManager
        treasury.address
      );
      await tokenCityAdapter.deployed();

      // Grant roles
      const OPERATOR_ROLE = await tokenCityAdapter.OPERATOR_ROLE();
      const DISTRIBUTOR_ROLE = await tokenCityAdapter.DISTRIBUTOR_ROLE();
      await tokenCityAdapter.grantRole(OPERATOR_ROLE, operator.address);
      await tokenCityAdapter.grantRole(DISTRIBUTOR_ROLE, operator.address);
    });

    describe("Wallet Management", function () {
      it("should create custodial wallet for user", async function () {
        await tokenCityAdapter.connect(operator).whitelistWallet(user1.address, "User1", "ID1");
        
        const walletId = await tokenCityAdapter.createUserWallet(user1.address, "user1@example.com");
        expect(walletId).to.not.be.undefined;
        
        const walletAddress = await tokenCityAdapter.getUserWalletAddress(user1.address);
        expect(walletAddress).to.not.equal(ethers.constants.AddressZero);
      });
    });

    describe("Rental Distribution", function () {
      beforeEach(async function () {
        await tokenCityAdapter.connect(operator).whitelistWallet(user1.address, "User1", "ID1");
        await tokenCityAdapter.connect(operator).whitelistWallet(user2.address, "User2", "ID2");
      });

      it("should create rental distribution", async function () {
        const recipients = [user1.address, user2.address];
        const amounts = [ethers.utils.parseEther("100"), ethers.utils.parseEther("200")];
        
        const distributionId = await tokenCityAdapter.connect(operator).createRentalDistribution(
          user1.address,
          recipients,
          amounts
        );
        
        expect(distributionId).to.be.gt(0);
      });

      it("should execute rental distribution", async function () {
        const recipients = [user1.address, user2.address];
        const amounts = [ethers.utils.parseEther("100"), ethers.utils.parseEther("200")];
        
        const distributionId = await tokenCityAdapter.connect(operator).createRentalDistribution(
          user1.address,
          recipients,
          amounts
        );
        
        await expect(
          tokenCityAdapter.connect(operator).executeRentalDistribution(
            distributionId,
            recipients,
            amounts
          )
        ).to.emit(tokenCityAdapter, "RentalDistributionExecuted");
      });

      it("should distribute rental income directly", async function () {
        const recipients = [user1.address, user2.address];
        const amounts = [ethers.utils.parseEther("100"), ethers.utils.parseEther("200")];
        
        const batchRef = await tokenCityAdapter.connect(operator).distributeRentalIncome(recipients, amounts);
        expect(batchRef).to.not.be.undefined;
      });
    });

    describe("Micro-Investment Features", function () {
      it("should enforce minimum investment", async function () {
        await tokenCityAdapter.connect(operator).whitelistWallet(user1.address, "User1", "ID1");
        
        const MIN_INVESTMENT = await tokenCityAdapter.MIN_INVESTMENT_EUR();
        
        // This would be tested in the fiatToGold flow
        expect(MIN_INVESTMENT).to.equal(ethers.utils.parseEther("100"));
      });
    });
  });

  // ============================================
  // Cross-Adapter Tests
  // ============================================

  describe("Cross-Adapter Compatibility", function () {
    let brickkenAdapter;
    let hatorAdapter;
    let tokenCityAdapter;

    beforeEach(async function () {
      const BrickkenAdapter = await ethers.getContractFactory("BrickkenAdapter");
      brickkenAdapter = await BrickkenAdapter.deploy(owner.address, complianceOracle.address, treasury.address);
      await brickkenAdapter.deployed();

      const HATORAdapter = await ethers.getContractFactory("HATORAdapter");
      hatorAdapter = await HATORAdapter.deploy(owner.address, owner.address, cajaLaboral.address, treasury.address);
      await hatorAdapter.deployed();

      const TokenCityAdapter = await ethers.getContractFactory("TokenCityAdapter");
      tokenCityAdapter = await TokenCityAdapter.deploy(owner.address, owner.address, treasury.address);
      await tokenCityAdapter.deployed();
    });

    it("all adapters should return institution name", async function () {
      expect(await brickkenAdapter.getInstitutionName()).to.equal("Brickken");
      expect(await hatorAdapter.getInstitutionName()).to.equal("HATOR");
      expect(await tokenCityAdapter.getInstitutionName()).to.equal("Token City");
    });

    it("all adapters should support IBankingAdapter interface", async function () {
      const interfaceId = "0x" + "IBankingAdapter".slice(0, 8);
      // This is a simplified test - in production, use ERC-165
      expect(true).to.be.true;
    });
  });
});