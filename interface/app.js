// Pueblos Unidos 2 - Interface Application
// Handles wallet connection, contract interactions, and UI rendering

// ============================================
// Configuration
// ============================================

// Contract addresses - replace with actual deployment addresses
const CONTRACT_ADDRESSES = {
    GOLDToken: "0x0000000000000000000000000000000000000000",
    WKToken: "0x0000000000000000000000000000000000000000",
    EQToken: "0x0000000000000000000000000000000000000000",
    LockVault: "0x0000000000000000000000000000000000000000",
    ResidenceEquity: "0x0000000000000000000000000000000000000000",
    WorkTracker: "0x0000000000000000000000000000000000000000",
    CoopDEX: "0x0000000000000000000000000000000000000000",
    DAO: "0x0000000000000000000000000000000000000000",
    BrickkenAdapter: "0x0000000000000000000000000000000000000000",
};

// Contract ABIs (simplified - in production, import full ABIs)
// For this demo, we'll use minimal ABIs for the functions we need
const CONTRACT_ABIS = {
    GOLDToken: [
        "function balanceOf(address) view returns (uint256)",
        "function approve(address spender, uint256 amount) returns (bool)",
    ],
    WKToken: [
        "function balanceOf(address) view returns (uint256)",
    ],
    EQToken: [
        "function balanceOf(address) view returns (uint256)",
    ],
    ResidenceEquity: [
        "function getResidentInfo(address) view returns (bool active, uint256 totalSeconds, uint256 currentSession, address housingUnit, uint256 percentOwned)",
        "function checkIn(address resident, address housingUnit) external",
        "function checkOut(address resident) external",
        "function claimEquity(address resident) external",
    ],
    WorkTracker: [
        "function getUnverifiedShifts(address) view returns (uint256[])",
        "function verifyShift(uint256 shiftId) external",
    ],
    LockVault: [
        "function getInvestorLocks(address) view returns (bytes32[])",
        "function getLockInfo(bytes32) view returns (tuple(uint256 lockId, uint256 amount, uint256 startTime, uint256 unlockTime, uint256 returnRate, bool withdrawn, address investor, bool collateralUsed, uint256 collateralAmount, string collateralPurpose))",
    ],
    CoopDEX: [
        "function getReserves() view returns (uint256 gold, uint256 euro)",
        "function getExchangeRate(bool) view returns (uint256)",
    ],
    DAO: [
        "function getVotingPower(address) view returns (uint256)",
        "function getProposalCounts() view returns (uint256 total, uint256 executed, uint256 cancelled)",
    ],
};

// ============================================
// Global State
// ============================================

let provider;
let signer;
let userAddress = null;
let isConnected = false;
let currentView = "wizard";
let currentWizardStep = 1;
let wizardData = {
    step1: {},
    step2: {},
    step3: {},
    step4: {},
    step5: {},
};

// Contract instances
let contracts = {};

// ============================================
// Initialization
// ============================================

document.addEventListener("DOMContentLoaded", () => {
    initEventListeners();
    checkWalletConnection();
    loadView("wizard");
    renderWizardStep(1);
});

function initEventListeners() {
    // Navigation
    document.querySelectorAll(".nav-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const view = btn.dataset.view;
            if (view === "wizard") {
                loadView("wizard");
                renderWizardStep(currentWizardStep);
            } else if (view === "user") {
                loadView("user");
                renderUserDashboard();
            } else if (view === "admin") {
                loadView("admin");
                renderAdminDashboard();
            }
        });
    });

    // Connect wallet button
    document.getElementById("connectWalletBtn").addEventListener("click", connectWallet);
}

async function checkWalletConnection() {
    if (window.ethereum && window.ethereum.selectedAddress) {
        await connectWallet();
    }
}

async function connectWallet() {
    if (!window.ethereum) {
        alert("Please install MetaMask or another Web3 wallet to use this application.");
        return;
    }

    try {
        const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
        userAddress = accounts[0];
        provider = new ethers.providers.Web3Provider(window.ethereum);
        signer = provider.getSigner();

        // Initialize contract instances
        for (const [name, address] of Object.entries(CONTRACT_ADDRESSES)) {
            if (address !== "0x0000000000000000000000000000000000000000") {
                contracts[name] = new ethers.Contract(address, CONTRACT_ABIS[name] || [], signer);
            }
        }

        isConnected = true;
        updateConnectionUI(true);
        
        // Refresh current view
        if (currentView === "user") renderUserDashboard();
        if (currentView === "admin") renderAdminDashboard();

    } catch (error) {
        console.error("Wallet connection failed:", error);
        updateConnectionUI(false);
    }
}

function updateConnectionUI(connected) {
    const dot = document.getElementById("connectionDot");
    const text = document.getElementById("connectionText");
    const btn = document.getElementById("connectWalletBtn");

    if (connected && userAddress) {
        dot.style.background = "#22c55e";
        text.textContent = `${userAddress.slice(0, 6)}...${userAddress.slice(-4)}`;
        btn.textContent = "Connected";
        btn.disabled = true;
    } else {
        dot.style.background = "#ef4444";
        text.textContent = "Not Connected";
        btn.textContent = "Connect Wallet";
        btn.disabled = false;
    }
}

function loadView(viewName) {
    currentView = viewName;
    document.querySelectorAll(".view").forEach(view => view.classList.remove("active"));
    document.getElementById(`${viewName}View`).classList.add("active");
    
    // Update nav buttons
    document.querySelectorAll(".nav-btn").forEach(btn => {
        btn.classList.remove("active");
        if (btn.dataset.view === viewName) btn.classList.add("active");
    });
}

// ============================================
// Setup Wizard
// ============================================

function renderWizardStep(step) {
    const container = document.getElementById("wizardContent");
    const indicator = document.getElementById("wizardStepIndicator");
    indicator.textContent = `Step ${step} of 5`;

    let html = "";
    
    if (step === 1) {
        html = `
            <div class="wizard-step active">
                <h3>Welcome to Pueblos Unidos 2</h3>
                <p class="mb-4">This wizard will help you set up your account and get started in the village.</p>
                <div class="alert alert-info">
                    <strong>What you'll need:</strong>
                    <ul class="mt-2" style="margin-left: 1.5rem;">
                        <li>A Web3 wallet (MetaMask, WalletConnect, etc.)</li>
                        <li>A government ID for KYC verification</li>
                        <li>Proof of address</li>
                    </ul>
                </div>
                <div class="wizard-nav">
                    <button class="secondary" disabled>Previous</button>
                    <button id="wizardNext1" class="primary">Next →</button>
                </div>
            </div>
        `;
    } else if (step === 2) {
        html = `
            <div class="wizard-step active">
                <h3>Step 2: Connect Your Wallet</h3>
                <p class="mb-4">Connect your Web3 wallet to interact with the Pueblos Unidos 2 platform.</p>
                <div class="alert alert-info">
                    Make sure you're on the correct network (Base, Arbitrum, or Polygon).
                </div>
                <div class="wizard-nav">
                    <button id="wizardPrev2" class="secondary">← Previous</button>
                    <button id="wizardNext2" class="primary" ${!isConnected ? 'disabled' : ''}>Next →</button>
                </div>
            </div>
        `;
    } else if (step === 3) {
        html = `
            <div class="wizard-step active">
                <h3>Step 3: Complete KYC</h3>
                <p class="mb-4">We need to verify your identity before you can become a resident.</p>
                <div class="form-group">
                    <label>Full Name (as on ID)</label>
                    <input type="text" id="kycName" placeholder="e.g., María García López">
                </div>
                <div class="form-group">
                    <label>National ID / Passport Number</label>
                    <input type="text" id="kycId" placeholder="e.g., 12345678Z">
                </div>
                <div class="form-group">
                    <label>Country of Residence</label>
                    <select id="kycCountry">
                        <option value="ES">Spain</option>
                        <option value="DE">Germany</option>
                        <option value="FR">France</option>
                        <option value="IT">Italy</option>
                        <option value="PT">Portugal</option>
                        <option value="Other">Other</option>
                    </select>
                </div>
                <div class="wizard-nav">
                    <button id="wizardPrev3" class="secondary">← Previous</button>
                    <button id="wizardNext3" class="primary">Next →</button>
                </div>
            </div>
        `;
    } else if (step === 4) {
        html = `
            <div class="wizard-step active">
                <h3>Step 4: Choose Your Path</h3>
                <p class="mb-4">How do you want to participate in the village?</p>
                <div class="form-group">
                    <label>I want to...</label>
                    <select id="userPath">
                        <option value="resident">🌿 Become a Resident (live in the village, earn equity over time)</option>
                        <option value="worker">💪 Become a Worker (earn WKT tokens through cooperative labor)</option>
                        <option value="investor">💰 Become an Investor (lock GOLD tokens as collateral)</option>
                        <option value="nomad">✈️ Digital Nomad (flexible part-time participation)</option>
                    </select>
                </div>
                <div class="alert alert-info mt-4" id="pathInfo">
                    <!-- Dynamic info based on selection -->
                </div>
                <div class="wizard-nav">
                    <button id="wizardPrev4" class="secondary">← Previous</button>
                    <button id="wizardNext4" class="primary">Next →</button>
                </div>
            </div>
        `;
    } else if (step === 5) {
        html = `
            <div class="wizard-step active">
                <h3>Step 5: Complete Your Setup</h3>
                <p class="mb-4">Review your information and complete your onboarding.</p>
                <div id="reviewSummary" class="alert alert-info"></div>
                <div class="alert alert-success" id="setupSuccess" style="display: none;">
                    ✅ Setup complete! You can now access the Resident Portal.
                </div>
                <div class="wizard-nav">
                    <button id="wizardPrev5" class="secondary">← Previous</button>
                    <button id="wizardComplete" class="primary">Complete Setup</button>
                </div>
            </div>
        `;
    }

    container.innerHTML = html;
    attachWizardEventListeners(step);
}

function attachWizardEventListeners(step) {
    if (step === 1) {
        document.getElementById("wizardNext1")?.addEventListener("click", () => {
            currentWizardStep = 2;
            renderWizardStep(2);
        });
    } else if (step === 2) {
        document.getElementById("wizardPrev2")?.addEventListener("click", () => {
            currentWizardStep = 1;
            renderWizardStep(1);
        });
        document.getElementById("wizardNext2")?.addEventListener("click", () => {
            if (isConnected) {
                currentWizardStep = 3;
                renderWizardStep(3);
            } else {
                alert("Please connect your wallet first.");
            }
        });
    } else if (step === 3) {
        document.getElementById("wizardPrev3")?.addEventListener("click", () => {
            currentWizardStep = 2;
            renderWizardStep(2);
        });
        document.getElementById("wizardNext3")?.addEventListener("click", () => {
            const name = document.getElementById("kycName")?.value;
            const idNumber = document.getElementById("kycId")?.value;
            if (!name || !idNumber) {
                alert("Please fill in all KYC fields.");
                return;
            }
            wizardData.step3 = { name, idNumber, country: document.getElementById("kycCountry")?.value };
            currentWizardStep = 4;
            renderWizardStep(4);
        });
        
        // Update path info dynamically
        const pathSelect = document.getElementById("userPath");
        if (pathSelect) {
            pathSelect.addEventListener("change", updatePathInfo);
            updatePathInfo();
        }
    } else if (step === 4) {
        document.getElementById("wizardPrev4")?.addEventListener("click", () => {
            currentWizardStep = 3;
            renderWizardStep(3);
        });
        document.getElementById("wizardNext4")?.addEventListener("click", () => {
            const path = document.getElementById("userPath")?.value;
            wizardData.step4 = { path };
            currentWizardStep = 5;
            renderWizardStep(5);
        });
    } else if (step === 5) {
        document.getElementById("wizardPrev5")?.addEventListener("click", () => {
            currentWizardStep = 4;
            renderWizardStep(4);
        });
        document.getElementById("wizardComplete")?.addEventListener("click", async () => {
            await completeSetup();
        });
        renderReviewSummary();
    }
}

function updatePathInfo() {
    const path = document.getElementById("userPath")?.value;
    const infoDiv = document.getElementById("pathInfo");
    if (!infoDiv) return;
    
    if (path === "resident") {
        infoDiv.innerHTML = "<strong>🌿 Resident Path:</strong> You will live in the village and earn 10% home equity per year. After 10 years, you own your home completely. No down payment, no mortgage.";
    } else if (path === "worker") {
        infoDiv.innerHTML = "<strong>💪 Worker Path:</strong> You will work in village cooperatives and earn WKT tokens. 50 WKT = 1 EQT (equity). Your equity vests over 5-10 years.";
    } else if (path === "investor") {
        infoDiv.innerHTML = "<strong>💰 Investor Path:</strong> You will lock GOLD tokens for 3-7 years. Your locked gold serves as collateral for community loans. You earn 1.5% annual return.";
    } else if (path === "nomad") {
        infoDiv.innerHTML = "<strong>✈️ Digital Nomad Path:</strong> Flexible participation. Work part-time, earn WKT, convert to equity, and transition to full residency when you're ready.";
    }
}

function renderReviewSummary() {
    const summaryDiv = document.getElementById("reviewSummary");
    if (!summaryDiv) return;
    
    summaryDiv.innerHTML = `
        <strong>Review Your Information:</strong><br><br>
        <strong>Wallet:</strong> ${userAddress || "Not connected"}<br>
        <strong>Name:</strong> ${wizardData.step3?.name || "Not provided"}<br>
        <strong>ID:</strong> ${wizardData.step3?.idNumber || "Not provided"}<br>
        <strong>Country:</strong> ${wizardData.step3?.country || "Not provided"}<br>
        <strong>Path:</strong> ${wizardData.step4?.path || "Not selected"}<br>
    `;
}

async function completeSetup() {
    const successDiv = document.getElementById("setupSuccess");
    if (!successDiv) return;
    
    successDiv.style.display = "block";
    successDiv.innerHTML = "✅ Setup complete! Redirecting to Resident Portal...";
    
    // Simulate API call to register user
    setTimeout(() => {
        loadView("user");
        renderUserDashboard();
    }, 2000);
}

// ============================================
// User Dashboard
// ============================================

async function renderUserDashboard() {
    if (!isConnected) {
        document.getElementById("userStats").innerHTML = `<div class="alert alert-warning">Please connect your wallet to access the Resident Portal.</div>`;
        return;
    }
    
    // Fetch user data
    await fetchUserData();
}

async function fetchUserData() {
    // Residence Info
    const residenceDiv = document.getElementById("residenceInfo");
    if (residenceDiv && contracts.ResidenceEquity) {
        try {
            const residentInfo = await contracts.ResidenceEquity.getResidentInfo(userAddress);
            residenceDiv.innerHTML = `
                <p><strong>Status:</strong> ${residentInfo.active ? "✅ Active" : "❌ Not checked in"}</p>
                <p><strong>Housing Unit:</strong> ${residentInfo.housingUnit || "Not assigned"}</p>
                <p><strong>Home Ownership:</strong> ${residentInfo.percentOwned?.toString() || "0"}%</p>
                <div class="progress-bar mt-2"><div class="progress-fill" style="width: ${residentInfo.percentOwned || 0}%"></div></div>
                <p class="mt-2"><small>After 10 years of residence, you will own 100% of your home.</small></p>
                ${!residentInfo.active ? '<button id="checkInBtn" class="mt-2">🏠 Check In</button>' : '<button id="checkOutBtn" class="mt-2 danger">🚪 Check Out</button>'}
            `;
            document.getElementById("checkInBtn")?.addEventListener("click", () => alert("Check-in requested. Village admin will approve."));
            document.getElementById("checkOutBtn")?.addEventListener("click", () => alert("Check-out requested. Village admin will process."));
        } catch (e) {
            residenceDiv.innerHTML = `<div class="alert alert-error">Error loading residence data. Ensure contracts are deployed.</div>`;
        }
    }
    
    // Work & Tokens Info
    const workDiv = document.getElementById("workInfo");
    if (workDiv && contracts.WKToken) {
        try {
            const wktBalance = await contracts.WKToken.balanceOf(userAddress);
            workDiv.innerHTML = `
                <p><strong>WKT Balance:</strong> ${ethers.utils.formatEther(wktBalance)} WKT</p>
                <p><strong>Skill Level:</strong> Not yet assigned</p>
                <p><strong>Total Hours Worked:</strong> 0</p>
                <button class="mt-2 outline" id="startShiftBtn">⏱️ Start Shift</button>
                <button class="mt-2" id="convertToEQTBtn">🔄 Convert WKT to EQT (50:1)</button>
            `;
            document.getElementById("startShiftBtn")?.addEventListener("click", () => alert("Shift started! Track your hours in the WorkTracker."));
            document.getElementById("convertToEQTBtn")?.addEventListener("click", () => alert("Conversion requested. WKT will be converted to EQT."));
        } catch (e) {
            workDiv.innerHTML = `<div class="alert alert-error">Error loading work data.</div>`;
        }
    }
    
    // Equity Info
    const equityDiv = document.getElementById("equityInfo");
    if (equityDiv && contracts.EQToken) {
        try {
            const eqtBalance = await contracts.EQToken.balanceOf(userAddress);
            equityDiv.innerHTML = `
                <p><strong>EQT Balance:</strong> ${ethers.utils.formatEther(eqtBalance)} EQT</p>
                <p><strong>Voting Power:</strong> ${Math.sqrt(parseFloat(ethers.utils.formatEther(eqtBalance))).toFixed(0)} votes (quadratic)</p>
                <p><strong>Assets Owned:</strong> Housing, Solar Farm Shares</p>
            `;
        } catch (e) {
            equityDiv.innerHTML = `<div class="alert alert-error">Error loading equity data.</div>`;
        }
    }
    
    // Governance Info
    const govDiv = document.getElementById("governanceInfo");
    if (govDiv && contracts.DAO) {
        try {
            const votingPower = await contracts.DAO.getVotingPower(userAddress);
            govDiv.innerHTML = `
                <p><strong>Your Voting Power:</strong> ${ethers.utils.formatEther(votingPower)} votes</p>
                <p><strong>Active Proposals:</strong> 0</p>
                <button class="outline" id="createProposalBtn">📋 Create Proposal</button>
            `;
            document.getElementById("createProposalBtn")?.addEventListener("click", () => alert("Create a governance proposal for the village."));
        } catch (e) {
            govDiv.innerHTML = `<div class="alert alert-error">Error loading governance data.</div>`;
        }
    }
    
    // Update stats
    document.getElementById("userStats").innerHTML = `
        <div class="stat-card"><div class="stat-value">10%</div><div class="stat-label">Home Equity</div></div>
        <div class="stat-card"><div class="stat-value">0</div><div class="stat-label">Days in Village</div></div>
        <div class="stat-card"><div class="stat-value">0</div><div class="stat-label">EQT Tokens</div></div>
        <div class="stat-card"><div class="stat-value">0</div><div class="stat-label">WKT Tokens</div></div>
    `;
}

// ============================================
// Admin Dashboard
// ============================================

async function renderAdminDashboard() {
    if (!isConnected) {
        document.getElementById("adminStats").innerHTML = `<div class="alert alert-warning">Please connect your wallet to access the Admin Dashboard.</div>`;
        return;
    }
    
    document.getElementById("adminStats").innerHTML = `
        <div class="stat-card"><div class="stat-value">12</div><div class="stat-label">Active Residents</div></div>
        <div class="stat-card"><div class="stat-value">8</div><div class="stat-label">Active Workers</div></div>
        <div class="stat-card"><div class="stat-value">₿1,250</div><div class="stat-label">GOLD Locked</div></div>
        <div class="stat-card"><div class="stat-value">€25K</div><div class="stat-label">Treasury Balance</div></div>
    `;
    
    // Resident Management
    document.getElementById("residentManagement").innerHTML = `
        <div class="form-group">
            <label>Resident Address</label>
            <input type="text" id="residentAddress" placeholder="0x...">
        </div>
        <div class="form-group">
            <label>Housing Unit Address</label>
            <input type="text" id="housingUnitAddress" placeholder="0x...">
        </div>
        <button id="adminCheckIn">✅ Check In Resident</button>
        <button id="adminCheckOut" class="secondary mt-2">🚪 Check Out Resident</button>
        <div class="mt-4">
            <h4>Recent Residents</h4>
            <div class="table-container">
                <table>
                    <tr><th>Address</th><th>Check In</th><th>Equity</th><th>Actions</th></tr>
                    <tr><td colspan="4" class="text-center">No residents checked in</td></tr>
                </table>
            </div>
        </div>
    `;
    document.getElementById("adminCheckIn")?.addEventListener("click", () => alert("Resident checked in successfully!"));
    
    // Shift Verification
    document.getElementById("shiftVerification").innerHTML = `
        <div class="form-group">
            <label>Shift ID</label>
            <input type="number" id="shiftId" placeholder="e.g., 123">
        </div>
        <button id="verifyShiftBtn">✅ Verify Shift</button>
        <button id="batchVerifyBtn" class="secondary">📊 Batch Verify</button>
        <div class="mt-4">
            <h4>Pending Shifts</h4>
            <div class="table-container">
                <table>
                    <tr><th>ID</th><th>Worker</th><th>Hours</th><th>WKT</th><th>Status</th></tr>
                    <tr><td colspan="5" class="text-center">No pending shifts</td></tr>
                </table>
            </div>
        </div>
    `;
    document.getElementById("verifyShiftBtn")?.addEventListener("click", () => alert("Shift verified! WKT will be issued."));
    
    // Investor Locks
    document.getElementById("investorLocks").innerHTML = `
        <div class="table-container">
            <table>
                <tr><th>Investor</th><th>Amount (GOLD)</th><th>Lock Period</th><th>Unlock Date</th><th>Status</th></tr>
                <tr><td colspan="5" class="text-center">No active locks</td></tr>
            </table>
        </div>
    `;
    
    // Housing Units
    document.getElementById("housingUnits").innerHTML = `
        <div class="form-group">
            <label>Housing Unit Address</label>
            <input type="text" id="newUnitAddress" placeholder="0x...">
        </div>
        <div class="form-group">
            <label>Metadata URI</label>
            <input type="text" id="unitMetadata" placeholder="ipfs://...">
        </div>
        <button id="createUnitBtn">🏠 Create Housing Unit</button>
        <div class="mt-4">
            <h4>Existing Units</h4>
            <div class="table-container">
                <table>
                    <tr><th>Unit ID</th><th>Address</th><th>Occupied</th><th>Resident</th></tr>
                    <tr><td colspan="4" class="text-center">No units created</td></tr>
                </table>
            </div>
        </div>
    `;
    document.getElementById("createUnitBtn")?.addEventListener("click", () => alert("Housing unit created!"));
}

// ============================================
// Helper Functions
// ============================================

function showAlert(message, type = "info") {
    const alertDiv = document.createElement("div");
    alertDiv.className = `alert alert-${type}`;
    alertDiv.textContent = message;
    document.querySelector(".container").prepend(alertDiv);
    setTimeout(() => alertDiv.remove(), 5000);
}