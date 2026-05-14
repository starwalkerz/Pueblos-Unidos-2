// scripts-extra/generate-tax-report.js
// Pueblos Unidos 2 - Spanish Tax Report Generator
// Generates Modelo 720, 721, and IRPF compliant reports

const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

const REPORTS_PATH = path.join(__dirname, "../reports/tax");

// Spanish tax years
const TAX_YEARS = [2024, 2025, 2026];

// Tax rates (Spain 2024)
const CAPITAL_GAINS_RATES = {
  "0-6000": 19,
  "6000-50000": 21,
  "50000-200000": 23,
  "200000-300000": 27,
  "300000+": 28,
};

const SAVINGS_INCOME_RATES = {
  "0-6000": 19,
  "6000-50000": 21,
  "50000-200000": 23,
  "200000-300000": 27,
  "300000+": 28,
};

async function main() {
  console.log("=".repeat(60));
  console.log("PUEBLOS UNIDOS 2 - TAX REPORT GENERATOR");
  console.log("=".repeat(60));

  const [deployer] = await ethers.getSigners();
  console.log("\n📋 Executor:", await deployer.getAddress());

  // Ensure reports directory exists
  if (!fs.existsSync(REPORTS_PATH)) {
    fs.mkdirSync(REPORTS_PATH, { recursive: true });
    console.log("📁 Created reports/tax directory");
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
  const userAddress = args[0];
  const taxYear = args[1] || new Date().getFullYear().toString();

  if (!userAddress) {
    console.error("❌ Please provide user address: npm run generate-tax-report -- 0x1234... [year]");
    process.exit(1);
  }

  console.log(`\n📊 Generating tax report for: ${userAddress}`);
  console.log(`📅 Tax year: ${taxYear}`);

  // Initialize contracts
  const goldToken = await ethers.getContractAt("GOLDToken", addresses.GOLDToken);
  const wktToken = await ethers.getContractAt("WKToken", addresses.WKToken);
  const eqtToken = await ethers.getContractAt("EQToken", addresses.EQToken);
  const brickkenAdapter = await ethers.getContractAt("BrickkenAdapter", addresses.BrickkenAdapter);

  // Fetch user data (simulated - would query events in production)
  const report = await generateReport(
    userAddress,
    taxYear,
    goldToken,
    wktToken,
    eqtToken,
    brickkenAdapter
  );

  // Save report
  const reportPath = path.join(REPORTS_PATH, `${userAddress}-${taxYear}.json`);
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`\n✅ Report saved to: ${reportPath}`);

  // Print summary
  printSummary(report);
}

async function generateReport(userAddress, taxYear, goldToken, wktToken, eqtToken, brickkenAdapter) {
  // In production: query contract events for the tax year
  // For demo: create simulated data

  const report = {
    generatedAt: new Date().toISOString(),
    user: userAddress,
    taxYear: taxYear,
    personalInfo: {
      name: "Simulated User",
      nif: "XXXXXXXXX",
      address: "Calle Simulada 123, Madrid",
    },
    income: {
      wages: {
        euro: 0,
        wkt: 0,
        wktValue: 0,
      },
      wktToEqtConversion: [],
      residenceEquityAccrued: 0,
    },
    capitalGains: {
      goldTrades: [],
      eqtSales: [],
      totalGain: 0,
      totalLoss: 0,
      netGain: 0,
    },
    assets: {
      goldTokens: 0,
      wktTokens: 0,
      eqtTokens: 0,
      goldValueEur: 0,
      eqtValueEur: 0,
    },
    forms: {
      modelo720: null,
      modelo721: null,
      irpf: null,
    },
    taxLiability: {
      incomeTax: 0,
      capitalGainsTax: 0,
      wealthTax: 0,
      total: 0,
    },
  };

  // Simulate data (replace with actual on-chain queries)
  const goldBalance = await goldToken.balanceOf(userAddress);
  const wktBalance = await wktToken.balanceOf(userAddress);
  const eqtBalance = await eqtToken.balanceOf(userAddress);

  report.assets.goldTokens = ethers.utils.formatEther(goldBalance);
  report.assets.wktTokens = ethers.utils.formatEther(wktBalance);
  report.assets.eqtTokens = ethers.utils.formatEther(eqtBalance);

  // Get exchange rate
  const [goldPerEuro, euroPerGold] = await brickkenAdapter.getExchangeRate();
  const goldPriceEur = ethers.utils.formatEther(goldPerEuro);

  report.assets.goldValueEur = parseFloat(report.assets.goldTokens) * parseFloat(goldPriceEur);
  report.assets.eqtValueEur = parseFloat(report.assets.eqtTokens) * 1000; // Simulated EQT price

  // Generate Modelo 720 (foreign assets)
  if (parseFloat(report.assets.goldTokens) > 50000) {
    report.forms.modelo720 = {
      required: true,
      declarationDate: new Date().toISOString(),
      assets: [
        {
          type: "Virtual Currency (GOLD)",
          value: report.assets.goldValueEur,
          jurisdiction: "Spain",
          acquisitionDate: "2024-01-01",
        },
      ],
    };
  }

  // Generate Modelo 721 (virtual currencies)
  if (parseFloat(report.assets.goldTokens) > 0) {
    report.forms.modelo721 = {
      required: true,
      declarationDate: new Date().toISOString(),
      virtualCurrencies: [
        {
          name: "GOLD",
          balance: report.assets.goldTokens,
          valueEur: report.assets.goldValueEur,
          exchange: "CoopDEX",
        },
        {
          name: "WKT",
          balance: report.assets.wktTokens,
          valueEur: 0,
          exchange: "WorkTracker",
        },
        {
          name: "EQT",
          balance: report.assets.eqtTokens,
          valueEur: report.assets.eqtValueEur,
          exchange: "Cooperative",
        },
      ],
    };
  }

  // Generate IRPF summary
  report.forms.irpf = {
    taxYear: taxYear,
    incomeBracket: calculateIncomeBracket(report.income.wages.euro),
    taxRate: getTaxRate(report.income.wages.euro),
    estimatedTax: report.taxLiability.incomeTax,
  };

  return report;
}

function calculateIncomeBracket(income) {
  if (income < 12450) return "0-12450";
  if (income < 20200) return "12450-20200";
  if (income < 35200) return "20200-35200";
  if (income < 60000) return "35200-60000";
  return "60000+";
}

function getTaxRate(income) {
  if (income < 12450) return 19;
  if (income < 20200) return 24;
  if (income < 35200) return 30;
  if (income < 60000) return 37;
  return 45;
}

function printSummary(report) {
  console.log("\n" + "=".repeat(60));
  console.log("📊 TAX REPORT SUMMARY");
  console.log("=".repeat(60));

  console.log(`\n👤 User: ${report.user}`);
  console.log(`📅 Tax Year: ${report.taxYear}`);

  console.log("\n💰 Assets:");
  console.log(`   GOLD: ${parseFloat(report.assets.goldTokens).toFixed(4)} tokens (€${report.assets.goldValueEur.toFixed(2)})`);
  console.log(`   WKT: ${parseFloat(report.assets.wktTokens).toFixed(0)} tokens`);
  console.log(`   EQT: ${parseFloat(report.assets.eqtTokens).toFixed(4)} tokens (€${report.assets.eqtValueEur.toFixed(2)})`);

  console.log("\n📋 Forms Required:");
  if (report.forms.modelo720) console.log("   ✅ Modelo 720 (Foreign Assets)");
  else console.log("   ❌ Modelo 720 - Not required");
  if (report.forms.modelo721) console.log("   ✅ Modelo 721 (Virtual Currencies)");
  else console.log("   ❌ Modelo 721 - Not required");
  if (report.forms.irpf) console.log("   ✅ IRPF (Income Tax)");

  console.log("\n💶 Estimated Tax Liability:");
  console.log(`   Total: €${report.taxLiability.total.toFixed(2)}`);

  console.log("\n📁 Full report saved to: reports/tax/");
  console.log("\n⚠️ This is a simulated report. Actual tax calculations");
  console.log("   require on-chain transaction data and professional advice.");
}

// Execute
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\n❌ Report generation failed:", error);
    process.exit(1);
  });