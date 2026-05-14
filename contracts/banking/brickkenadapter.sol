// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "./IBankingAdapter.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

/**
 * @title BrickkenAdapter
 * @notice Adapter for Brickken's institutional tokenization platform.
 * 
 * Brickken is Barcelona-based, Spanish Regulatory Sandbox approved,
 * with $450M+ tokenized assets, 100+ institutional clients.
 * 
 * Features:
 * - Full KYC/AML embedded
 * - Investor whitelisting
 * - API for earnings distribution, governance, corporate actions
 * - Strategic partnerships: Circle Alliance, Chainlink BUILD
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * DeFi Mullet: Business in the front (Brickken regulated banking)
 */
contract BrickkenAdapter is IBankingAdapter, AccessControl, Pausable, ReentrancyGuard {
    
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    
    // Brickken API endpoints (off-chain, represented by contract addresses for on-chain calls)
    address public brickkenAPI;
    address public complianceOracle;
    address public treasury;
    
    // KYC/AML compliance records
    struct ComplianceRecord {
        bool isVerified;
        string legalName;
        string documentIdHash;      // Hashed for privacy
        string brickkenCustomerId;
        uint256 verifiedAt;
        uint8 kycLevel;             // 1 = basic, 2 = enhanced, 3 = institutional
        string countryCode;         // ISO 3166-1 alpha-2
    }
    
    mapping(address => ComplianceRecord) public complianceRecords;
    mapping(address => string) public linkedBankAccounts; // IBAN or reference
    mapping(bytes32 => bool) public activeLocks;
    
    // Fee structure
    uint256 public onRampFeeBps = 50;      // 0.5% for EUR -> GOLD
    uint256 public offRampFeeBps = 50;     // 0.5% for GOLD -> EUR
    
    // Exchange rate cache (updated by oracle)
    uint256 public cachedGoldPerEuro;
    uint256 public cachedEuroPerGold;
    uint256 public lastRateUpdate;
    uint256 public constant RATE_UPDATE_THRESHOLD = 1 hours;
    
    // Operational status
    bool public operational = true;
    uint256 public lastSyncTimestamp;
    
    // Reference tracking
    uint256 private _transactionCounter;
    mapping(uint256 => string) public transactionReferences;
    
    // Events specific to Brickken
    event BrickkenAPISet(address indexed apiAddress);
    event ComplianceOracleSet(address indexed oracleAddress);
    event RateUpdated(uint256 goldPerEuro, uint256 euroPerGold);
    event FeesUpdated(uint256 onRampFeeBps, uint256 offRampFeeBps);
    event TransactionLogged(uint256 indexed txId, string reference, address indexed user, string action);
    
    constructor(address _brickkenAPI, address _complianceOracle, address _treasury) {
        require(_brickkenAPI != address(0), "BrickkenAdapter: API address cannot be zero");
        require(_complianceOracle != address(0), "BrickkenAdapter: Compliance oracle cannot be zero");
        require(_treasury != address(0), "BrickkenAdapter: Treasury cannot be zero");
        
        brickkenAPI = _brickkenAPI;
        complianceOracle = _complianceOracle;
        treasury = _treasury;
        
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        _grantRole(OPERATOR_ROLE, msg.sender);
        
        lastSyncTimestamp = block.timestamp;
        _transactionCounter = 1;
    }
    
    // ============================================
    // On/Off Ramp (EUR ↔ Tokens)
    // ============================================
    
    function fiatToGold(address user, uint256 euroAmount) 
        external 
        override 
        onlyRole(OPERATOR_ROLE) 
        nonReentrant 
        whenNotPaused 
        returns (uint256 goldAmount) 
    {
        require(complianceRecords[user].isVerified, "BrickkenAdapter: KYC required");
        require(euroAmount > 0, "BrickkenAdapter: Amount must be > 0");
        require(operational, "BrickkenAdapter: Not operational");
        
        // Calculate amount after fee
        uint256 fee = (euroAmount * onRampFeeBps) / 10000;
        uint256 euroAmountAfterFee = euroAmount - fee;
        
        // Get exchange rate
        (uint256 goldPerEuro, ) = getExchangeRate();
        goldAmount = (euroAmountAfterFee * goldPerEuro) / 10**18;
        
        require(goldAmount > 0, "BrickkenAdapter: Gold amount too small");
        
        // In production: emit event → off-chain service calls Brickken API
        // Brickken handles:
        // 1. Euro collection from user's bank account
        // 2. Gold token minting (via XAUE or similar)
        // 3. Transfer to user's wallet
        
        string memory reference = _generateReference("DEPOSIT", user);
        
        emit FiatDeposited(user, euroAmount, goldAmount, reference);
        emit TransactionLogged(_transactionCounter++, reference, user, "FIAT_TO_GOLD");
        
        return goldAmount;
    }
    
    function goldToFiat(address user, uint256 goldAmount) 
        external 
        override 
        onlyRole(OPERATOR_ROLE) 
        nonReentrant 
        whenNotPaused 
        returns (uint256 euroAmount) 
    {
        require(complianceRecords[user].isVerified, "BrickkenAdapter: KYC required");
        require(goldAmount > 0, "BrickkenAdapter: Amount must be > 0");
        require(operational, "BrickkenAdapter: Not operational");
        
        // Calculate amount after fee
        uint256 fee = (goldAmount * offRampFeeBps) / 10000;
        uint256 goldAmountAfterFee = goldAmount - fee;
        
        // Get exchange rate
        (, uint256 euroPerGold) = getExchangeRate();
        euroAmount = (goldAmountAfterFee * euroPerGold) / 10**18;
        
        require(euroAmount > 0, "BrickkenAdapter: Euro amount too small");
        
        string memory reference = _generateReference("WITHDRAWAL", user);
        
        emit FiatWithdrawn(user, euroAmount, goldAmount, reference);
        emit TransactionLogged(_transactionCounter++, reference, user, "GOLD_TO_FIAT");
        
        return euroAmount;
    }
    
    function batchFiatToGold(address[] calldata users, uint256[] calldata euroAmounts) 
        external 
        override 
        onlyRole(OPERATOR_ROLE) 
        nonReentrant 
        whenNotPaused 
        returns (uint256[] memory goldAmounts) 
    {
        require(users.length == euroAmounts.length, "BrickkenAdapter: Array length mismatch");
        
        goldAmounts = new uint256[](users.length);
        
        for (uint256 i = 0; i < users.length; i++) {
            if (complianceRecords[users[i]].isVerified && euroAmounts[i] > 0) {
                uint256 fee = (euroAmounts[i] * onRampFeeBps) / 10000;
                uint256 euroAmountAfterFee = euroAmounts[i] - fee;
                (uint256 goldPerEuro, ) = getExchangeRate();
                goldAmounts[i] = (euroAmountAfterFee * goldPerEuro) / 10**18;
                
                emit FiatDeposited(users[i], euroAmounts[i], goldAmounts[i], _generateReference("BATCH", users[i]));
            }
        }
        
        return goldAmounts;
    }
    
    // ============================================
    // KYC/AML
    // ============================================
    
    function isKYCVerified(address user) external view override returns (bool) {
        return complianceRecords[user].isVerified;
    }
    
    function batchIsKYCVerified(address[] calldata users) 
        external 
        view 
        override 
        returns (bool[] memory results) 
    {
        results = new bool[](users.length);
        for (uint256 i = 0; i < users.length; i++) {
            results[i] = complianceRecords[users[i]].isVerified;
        }
        return results;
    }
    
    function whitelistWallet(address user, string calldata legalName, string calldata documentId) 
        external 
        override 
        onlyRole(OPERATOR_ROLE) 
    {
        require(bytes(legalName).length > 0, "BrickkenAdapter: Legal name required");
        require(bytes(documentId).length > 0, "BrickkenAdapter: Document ID required");
        require(!complianceRecords[user].isVerified, "BrickkenAdapter: Already whitelisted");
        
        // Hash the document ID for privacy (in production, use proper hashing)
        string memory hashedDocId = string(abi.encodePacked(keccak256(abi.encodePacked(documentId))));
        
        complianceRecords[user] = ComplianceRecord({
            isVerified: true,
            legalName: legalName,
            documentIdHash: hashedDocId,
            brickkenCustomerId: string(abi.encodePacked("PB-", block.timestamp, "-", uint160(user))),
            verifiedAt: block.timestamp,
            kycLevel: 2,  // Enhanced KYC for financial transactions
            countryCode: "ES"
        });
        
        emit KYCCompleted(user, complianceRecords[user].brickkenCustomerId, 2);
    }
    
    function removeFromWhitelist(address user) external override onlyRole(OPERATOR_ROLE) {
        require(complianceRecords[user].isVerified, "BrickkenAdapter: Not whitelisted");
        
        delete complianceRecords[user];
        emit KYCCompleted(user, "", 0);
    }
    
    function getKYCMetadata(address user) 
        external 
        view 
        override 
        returns (uint8 level, uint256 verifiedAt, string memory country) 
    {
        ComplianceRecord memory record = complianceRecords[user];
        return (record.kycLevel, record.verifiedAt, record.countryCode);
    }
    
    // ============================================
    // Custody & Settlement
    // ============================================
    
    function lockCollateral(address user, uint256 amount, uint256 lockPeriodSeconds) 
        external 
        override 
        onlyRole(OPERATOR_ROLE) 
        returns (bytes32 lockId) 
    {
        require(complianceRecords[user].isVerified, "BrickkenAdapter: KYC required");
        require(amount > 0, "BrickkenAdapter: Amount must be > 0");
        require(lockPeriodSeconds >= 3 * 365 days, "BrickkenAdapter: Lock period too short (min 3 years)");
        require(lockPeriodSeconds <= 7 * 365 days, "BrickkenAdapter: Lock period too long (max 7 years)");
        
        lockId = keccak256(abi.encodePacked(user, amount, block.timestamp, lockPeriodSeconds));
        activeLocks[lockId] = true;
        
        emit CollateralLocked(user, lockId, amount, block.timestamp + lockPeriodSeconds);
        return lockId;
    }
    
    function releaseCollateral(bytes32 lockId) 
        external 
        override 
        onlyRole(OPERATOR_ROLE) 
        returns (uint256 amountReleased) 
    {
        require(activeLocks[lockId], "BrickkenAdapter: Lock not active");
        
        activeLocks[lockId] = false;
        amountReleased = 0; // Actual amount would come from Brickken
        
        emit CollateralReleased(address(0), lockId, amountReleased);
        return amountReleased;
    }
    
    function getCollateralStatus(bytes32 lockId) 
        external 
        view 
        override 
        returns (bool active, uint256 amount, uint256 unlockTime, uint256 returnRate) 
    {
        active = activeLocks[lockId];
        // In production, would query Brickken for full details
        return (active, 0, 0, 150); // 1.5% default return rate
    }
    
    function getUserLocks(address user) external view override returns (bytes32[] memory) {
        // In production, would query Brickken's API
        // For now, return empty array
        bytes32[] memory empty = new bytes32[](0);
        return empty;
    }
    
    // ============================================
    // Compliance Reporting
    // ============================================
    
    function generateTaxReport(address user, uint256 startTimestamp, uint256 endTimestamp) 
        external 
        override 
        onlyRole(OPERATOR_ROLE) 
        returns (string memory reportURI) 
    {
        require(complianceRecords[user].isVerified, "BrickkenAdapter: KYC required");
        require(startTimestamp < endTimestamp, "BrickkenAdapter: Invalid date range");
        
        // In production: call Brickken's tax reporting API
        reportURI = string(abi.encodePacked(
            "https://brickken.com/api/v1/reports/tax/",
            complianceRecords[user].brickkenCustomerId,
            "/",
            startTimestamp,
            "-",
            endTimestamp
        ));
        
        emit TaxReportGenerated(user, reportURI, startTimestamp, endTimestamp);
        return reportURI;
    }
    
    function generateComplianceReport(address user) 
        external 
        override 
        onlyRole(OPERATOR_ROLE) 
        returns (string memory reportURI) 
    {
        require(complianceRecords[user].isVerified, "BrickkenAdapter: KYC required");
        
        reportURI = string(abi.encodePacked(
            "https://brickken.com/api/v1/reports/compliance/",
            complianceRecords[user].brickkenCustomerId
        ));
        
        return reportURI;
    }
    
    function getUserTransactionHistory(address user, uint256 startTimestamp, uint256 endTimestamp) 
        external 
        view 
        override 
        returns (string[] memory transactionHashes) 
    {
        // In production: query Brickken's API
        // For now, return empty array
        transactionHashes = new string[](0);
        return transactionHashes;
    }
    
    // ============================================
    // Account Management
    // ============================================
    
    function getLinkedBankAccount(address user) 
        external 
        view 
        override 
        returns (string memory iban, string memory bic, string memory accountHolderName) 
    {
        // In production, would query Brickken's custodian
        string memory ref = linkedBankAccounts[user];
        if (bytes(ref).length > 0) {
            return (ref, "", "");
        }
        return ("", "", "");
    }
    
    function linkBankAccount(address user, string calldata iban, string calldata bic, string calldata accountHolderName) 
        external 
        override 
        onlyRole(OPERATOR_ROLE) 
    {
        require(complianceRecords[user].isVerified, "BrickkenAdapter: KYC required");
        require(bytes(iban).length > 0, "BrickkenAdapter: IBAN required");
        require(bytes(accountHolderName).length > 0, "BrickkenAdapter: Account holder name required");
        
        linkedBankAccounts[user] = iban;
        
        emit BankAccountLinked(user, iban, accountHolderName);
    }
    
    function unlinkBankAccount(address user) external override onlyRole(OPERATOR_ROLE) {
        delete linkedBankAccounts[user];
        emit BankAccountUnlinked(user);
    }
    
    // ============================================
    // Exchange Rate & Fees
    // ============================================
    
    function getExchangeRate() 
        public 
        view 
        override 
        returns (uint256 goldPerEuro, uint256 euroPerGold) 
    {
        // In production: fetch from Chainlink oracle or Brickken API
        // For now, use cached values or defaults (1 GOLD = 1 EUR)
        if (cachedGoldPerEuro == 0) {
            return (10**18, 10**18); // 1:1 ratio as default
        }
        return (cachedGoldPerEuro, cachedEuroPerGold);
    }
    
    function getFees() external view override returns (uint256 onRampFeeBps, uint256 offRampFeeBps) {
        return (onRampFeeBps, offRampFeeBps);
    }
    
    function estimateOutput(bool isFiatToGold, uint256 inputAmount) 
        external 
        view 
        override 
        returns (uint256 outputAmount) 
    {
        if (isFiatToGold) {
            uint256 fee = (inputAmount * onRampFeeBps) / 10000;
            uint256 amountAfterFee = inputAmount - fee;
            (uint256 goldPerEuro, ) = getExchangeRate();
            outputAmount = (amountAfterFee * goldPerEuro) / 10**18;
        } else {
            uint256 fee = (inputAmount * offRampFeeBps) / 10000;
            uint256 amountAfterFee = inputAmount - fee;
            (, uint256 euroPerGold) = getExchangeRate();
            outputAmount = (amountAfterFee * euroPerGold) / 10**18;
        }
        return outputAmount;
    }
    
    // ============================================
    // Health & Status
    // ============================================
    
    function isOperational() external view override returns (bool) {
        return operational && !paused();
    }
    
    function getLastSyncTimestamp() external view override returns (uint256) {
        return lastSyncTimestamp;
    }
    
    function getInstitutionName() external pure override returns (string memory) {
        return "Brickken";
    }
    
    // ============================================
    // Admin Functions
    // ============================================
    
    function setBrickkenAPI(address newAPI) external onlyRole(ADMIN_ROLE) {
        require(newAPI != address(0), "BrickkenAdapter: API address cannot be zero");
        brickkenAPI = newAPI;
        emit BrickkenAPISet(newAPI);
    }
    
    function setComplianceOracle(address newOracle) external onlyRole(ADMIN_ROLE) {
        require(newOracle != address(0), "BrickkenAdapter: Oracle cannot be zero");
        complianceOracle = newOracle;
        emit ComplianceOracleSet(newOracle);
    }
    
    function updateExchangeRate(uint256 goldPerEuro, uint256 euroPerGold) external onlyRole(ADMIN_ROLE) {
        require(goldPerEuro > 0 && euroPerGold > 0, "BrickkenAdapter: Invalid rate");
        cachedGoldPerEuro = goldPerEuro;
        cachedEuroPerGold = euroPerGold;
        lastRateUpdate = block.timestamp;
        emit RateUpdated(goldPerEuro, euroPerGold);
    }
    
    function setFees(uint256 newOnRampFeeBps, uint256 newOffRampFeeBps) external onlyRole(ADMIN_ROLE) {
        require(newOnRampFeeBps <= 500, "BrickkenAdapter: On-ramp fee too high (max 5%)");
        require(newOffRampFeeBps <= 500, "BrickkenAdapter: Off-ramp fee too high (max 5%)");
        onRampFeeBps = newOnRampFeeBps;
        offRampFeeBps = newOffRampFeeBps;
        emit FeesUpdated(newOnRampFeeBps, newOffRampFeeBps);
    }
    
    function setOperational(bool _operational) external onlyRole(ADMIN_ROLE) {
        operational = _operational;
    }
    
    function pause() external onlyRole(ADMIN_ROLE) {
        _pause();
    }
    
    function unpause() external onlyRole(ADMIN_ROLE) {
        _unpause();
    }
    
    // ============================================
    // Internal Functions
    // ============================================
    
    function _generateReference(string memory prefix, address user) internal view returns (string memory) {
        return string(abi.encodePacked(prefix, "-", block.timestamp, "-", uint160(user)));
    }
    
    // ============================================
    // ERC-165 Support
    // ============================================
    
    function supportsInterface(bytes4 interfaceId) 
        public 
        view 
        override(AccessControl) 
        returns (bool) 
    {
        return interfaceId == type(IBankingAdapter).interfaceId || super.supportsInterface(interfaceId);
    }
}