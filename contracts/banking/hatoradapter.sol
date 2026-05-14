// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "./IBankingAdapter.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

/**
 * @title HATORAdapter
 * @notice Adapter for HATOR's core banking infrastructure.
 * 
 * HATOR is based in Madrid, part of Madrid Innova network.
 * Specifically designed for cooperatives ("cooperativas").
 * 
 * Services:
 * - Custody of digital assets
 * - Stablecoin payments
 * - On/off ramp
 * - Backoffice compliance
 * - Direct integration with Caja Laboral (cooperative bank)
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * DeFi Mullet: Business in the front (HATOR cooperative banking)
 */
contract HATORAdapter is IBankingAdapter, AccessControl, Pausable, ReentrancyGuard {
    
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant COOP_BANK_ROLE = keccak256("COOP_BANK_ROLE");
    
    // HATOR core banking addresses
    address public hatorCore;
    address public hatorCustody;
    address public cajaLaboral;      // Direct integration with cooperative bank
    address public treasury;
    
    // KYC/AML records (HATOR-specific)
    struct HATORComplianceRecord {
        bool isVerified;
        string legalName;
        string customerId;
        uint256 verifiedAt;
        uint8 kycLevel;
        string cooperativaId;         // If user is part of a cooperative
    }
    
    mapping(address => HATORComplianceRecord) public complianceRecords;
    mapping(address => string) public linkedBankAccounts;
    mapping(bytes32 => bool) public activeLocks;
    mapping(address => mapping(address => bool)) public cooperativeDelegates; // coop -> delegate -> hasPermission
    
    // Cooperative settlement tracking
    struct CooperativeSettlement {
        uint256 settlementId;
        address cooperative;
        bytes32 proposalId;
        uint256 amount;
        address recipient;
        bool executed;
        uint256 executedAt;
    }
    
    mapping(uint256 => CooperativeSettlement) public settlements;
    uint256 public nextSettlementId;
    
    // Fee structure (HATOR specific - lower for cooperatives)
    uint256 public onRampFeeBps = 25;       // 0.25% for EUR -> GOLD (cooperative rate)
    uint256 public offRampFeeBps = 25;      // 0.25% for GOLD -> EUR
    uint256 public cooperativeDiscount = 50; // 50% discount for registered cooperatives (basis points reduction)
    
    // Exchange rate cache
    uint256 public cachedGoldPerEuro;
    uint256 public cachedEuroPerGold;
    uint256 public lastRateUpdate;
    
    // Operational status
    bool public operational = true;
    uint256 public lastSyncTimestamp;
    
    // Events
    event HATORCoreSet(address indexed coreAddress);
    event CajaLaboralAttached(address indexed cajaLaboralAddress);
    event CooperativeRegistered(address indexed cooperative, string cooperativaId);
    event CooperativeDelegateSet(address indexed cooperative, address indexed delegate, bool active);
    event CooperativeSettlementCreated(uint256 indexed settlementId, address indexed cooperative, bytes32 proposalId, uint256 amount, address recipient);
    event CooperativeSettlementExecuted(uint256 indexed settlementId, address indexed cooperative, uint256 amount, address recipient);
    event TransactionLogged(uint256 indexed txId, string reference, address indexed user, string action);
    
    constructor(address _hatorCore, address _hatorCustody, address _cajaLaboral, address _treasury) {
        require(_hatorCore != address(0), "HATORAdapter: Core address cannot be zero");
        require(_hatorCustody != address(0), "HATORAdapter: Custody address cannot be zero");
        require(_cajaLaboral != address(0), "HATORAdapter: Caja Laboral address cannot be zero");
        require(_treasury != address(0), "HATORAdapter: Treasury cannot be zero");
        
        hatorCore = _hatorCore;
        hatorCustody = _hatorCustody;
        cajaLaboral = _cajaLaboral;
        treasury = _treasury;
        
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        _grantRole(OPERATOR_ROLE, msg.sender);
        _grantRole(COOP_BANK_ROLE, _cajaLaboral);
        
        lastSyncTimestamp = block.timestamp;
        nextSettlementId = 1;
    }
    
    // ============================================
    // Cooperative-Specific Functions
    // ============================================
    
    /**
     * @dev Register a cooperative with HATOR
     * @param cooperative Address of the cooperative
     * @param cooperativaId Official cooperative registration number
     * @param legalName Legal name of the cooperative
     */
    function registerCooperative(address cooperative, string calldata cooperativaId, string calldata legalName) 
        external 
        onlyRole(OPERATOR_ROLE) 
    {
        require(cooperative != address(0), "HATORAdapter: Cooperative cannot be zero");
        require(bytes(cooperativaId).length > 0, "HATORAdapter: Cooperativa ID required");
        require(!complianceRecords[cooperative].isVerified, "HATORAdapter: Already registered");
        
        complianceRecords[cooperative] = HATORComplianceRecord({
            isVerified: true,
            legalName: legalName,
            customerId: cooperativaId,
            verifiedAt: block.timestamp,
            kycLevel: 3,  // Institutional level for cooperatives
            cooperativaId: cooperativaId
        });
        
        emit CooperativeRegistered(cooperative, cooperativaId);
        emit KYCCompleted(cooperative, cooperativaId, 3);
    }
    
    /**
     * @dev Set a delegate for a cooperative (can vote on settlements)
     * @param cooperative Address of the cooperative
     * @param delegate Address of the delegate
     * @param active Whether delegate is active
     */
    function setCooperativeDelegate(address cooperative, address delegate, bool active) 
        external 
        onlyRole(COOP_BANK_ROLE) 
    {
        require(complianceRecords[cooperative].isVerified, "HATORAdapter: Cooperative not registered");
        require(delegate != address(0), "HATORAdapter: Delegate cannot be zero");
        
        cooperativeDelegates[cooperative][delegate] = active;
        emit CooperativeDelegateSet(cooperative, delegate, active);
    }
    
    /**
     * @dev Create a cooperative settlement (e.g., dividend distribution, inter-coop payment)
     * @param cooperative Address of the cooperative
     * @param proposalId Governance proposal ID
     * @param amount Amount in EUR (cents)
     * @param recipient Recipient address (wallet or bank account reference)
     * @return settlementId Unique identifier
     */
    function createCooperativeSettlement(
        address cooperative,
        bytes32 proposalId,
        uint256 amount,
        address recipient
    ) 
        external 
        onlyRole(COOP_BANK_ROLE) 
        returns (uint256 settlementId) 
    {
        require(complianceRecords[cooperative].isVerified, "HATORAdapter: Cooperative not registered");
        require(amount > 0, "HATORAdapter: Amount must be > 0");
        require(recipient != address(0), "HATORAdapter: Recipient cannot be zero");
        
        settlementId = nextSettlementId;
        
        settlements[settlementId] = CooperativeSettlement({
            settlementId: settlementId,
            cooperative: cooperative,
            proposalId: proposalId,
            amount: amount,
            recipient: recipient,
            executed: false,
            executedAt: 0
        });
        
        nextSettlementId++;
        
        emit CooperativeSettlementCreated(settlementId, cooperative, proposalId, amount, recipient);
        return settlementId;
    }
    
    /**
     * @dev Execute a cooperative settlement (transfer funds)
     * @param settlementId Settlement identifier
     */
    function executeCooperativeSettlement(uint256 settlementId) 
        external 
        onlyRole(COOP_BANK_ROLE) 
        nonReentrant 
    {
        CooperativeSettlement storage settlement = settlements[settlementId];
        require(!settlement.executed, "HATORAdapter: Already executed");
        require(settlement.cooperative != address(0), "HATORAdapter: Settlement not found");
        
        settlement.executed = true;
        settlement.executedAt = block.timestamp;
        
        // In production: trigger actual bank transfer via HATOR/Caja Laboral
        emit CooperativeSettlementExecuted(settlementId, settlement.cooperative, settlement.amount, settlement.recipient);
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
        require(complianceRecords[user].isVerified, "HATORAdapter: KYC required");
        require(euroAmount > 0, "HATORAdapter: Amount must be > 0");
        require(operational, "HATORAdapter: Not operational");
        
        // Apply cooperative discount if applicable
        uint256 effectiveFee = onRampFeeBps;
        if (bytes(complianceRecords[user].cooperativaId).length > 0) {
            effectiveFee = onRampFeeBps * (10000 - cooperativeDiscount) / 10000;
        }
        
        uint256 fee = (euroAmount * effectiveFee) / 10000;
        uint256 euroAmountAfterFee = euroAmount - fee;
        
        (uint256 goldPerEuro, ) = getExchangeRate();
        goldAmount = (euroAmountAfterFee * goldPerEuro) / 10**18;
        
        require(goldAmount > 0, "HATORAdapter: Gold amount too small");
        
        string memory reference = _generateReference("HATOR-DEPOSIT", user);
        
        emit FiatDeposited(user, euroAmount, goldAmount, reference);
        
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
        require(complianceRecords[user].isVerified, "HATORAdapter: KYC required");
        require(goldAmount > 0, "HATORAdapter: Amount must be > 0");
        require(operational, "HATORAdapter: Not operational");
        
        uint256 effectiveFee = offRampFeeBps;
        if (bytes(complianceRecords[user].cooperativaId).length > 0) {
            effectiveFee = offRampFeeBps * (10000 - cooperativeDiscount) / 10000;
        }
        
        uint256 fee = (goldAmount * effectiveFee) / 10000;
        uint256 goldAmountAfterFee = goldAmount - fee;
        
        (, uint256 euroPerGold) = getExchangeRate();
        euroAmount = (goldAmountAfterFee * euroPerGold) / 10**18;
        
        require(euroAmount > 0, "HATORAdapter: Euro amount too small");
        
        string memory reference = _generateReference("HATOR-WITHDRAWAL", user);
        
        emit FiatWithdrawn(user, euroAmount, goldAmount, reference);
        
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
        require(users.length == euroAmounts.length, "HATORAdapter: Array length mismatch");
        
        goldAmounts = new uint256[](users.length);
        
        for (uint256 i = 0; i < users.length; i++) {
            if (complianceRecords[users[i]].isVerified && euroAmounts[i] > 0) {
                uint256 effectiveFee = onRampFeeBps;
                if (bytes(complianceRecords[users[i]].cooperativaId).length > 0) {
                    effectiveFee = onRampFeeBps * (10000 - cooperativeDiscount) / 10000;
                }
                
                uint256 fee = (euroAmounts[i] * effectiveFee) / 10000;
                uint256 euroAmountAfterFee = euroAmounts[i] - fee;
                (uint256 goldPerEuro, ) = getExchangeRate();
                goldAmounts[i] = (euroAmountAfterFee * goldPerEuro) / 10**18;
                
                emit FiatDeposited(users[i], euroAmounts[i], goldAmounts[i], _generateReference("HATOR-BATCH", users[i]));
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
        require(bytes(legalName).length > 0, "HATORAdapter: Legal name required");
        require(bytes(documentId).length > 0, "HATORAdapter: Document ID required");
        require(!complianceRecords[user].isVerified, "HATORAdapter: Already whitelisted");
        
        complianceRecords[user] = HATORComplianceRecord({
            isVerified: true,
            legalName: legalName,
            customerId: string(abi.encodePacked("HATOR-", block.timestamp, "-", uint160(user))),
            verifiedAt: block.timestamp,
            kycLevel: 2,
            cooperativaId: ""
        });
        
        emit KYCCompleted(user, complianceRecords[user].customerId, 2);
    }
    
    function removeFromWhitelist(address user) external override onlyRole(OPERATOR_ROLE) {
        require(complianceRecords[user].isVerified, "HATORAdapter: Not whitelisted");
        delete complianceRecords[user];
        emit KYCCompleted(user, "", 0);
    }
    
    function getKYCMetadata(address user) 
        external 
        view 
        override 
        returns (uint8 level, uint256 verifiedAt, string memory country) 
    {
        HATORComplianceRecord memory record = complianceRecords[user];
        return (record.kycLevel, record.verifiedAt, "ES");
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
        require(complianceRecords[user].isVerified, "HATORAdapter: KYC required");
        require(amount > 0, "HATORAdapter: Amount must be > 0");
        require(lockPeriodSeconds >= 3 * 365 days, "HATORAdapter: Lock period too short");
        require(lockPeriodSeconds <= 7 * 365 days, "HATORAdapter: Lock period too long");
        
        lockId = keccak256(abi.encodePacked(user, amount, block.timestamp, lockPeriodSeconds));
        activeLocks[lockId] = true;
        
        // In production: HATOR custody integration
        emit CollateralLocked(user, lockId, amount, block.timestamp + lockPeriodSeconds);
        return lockId;
    }
    
    function releaseCollateral(bytes32 lockId) 
        external 
        override 
        onlyRole(OPERATOR_ROLE) 
        returns (uint256 amountReleased) 
    {
        require(activeLocks[lockId], "HATORAdapter: Lock not active");
        activeLocks[lockId] = false;
        amountReleased = 0;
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
        return (active, 0, 0, 150);
    }
    
    function getUserLocks(address user) external view override returns (bytes32[] memory) {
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
        require(complianceRecords[user].isVerified, "HATORAdapter: KYC required");
        
        reportURI = string(abi.encodePacked(
            "https://hator.com/api/reports/tax/",
            complianceRecords[user].customerId,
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
        require(complianceRecords[user].isVerified, "HATORAdapter: KYC required");
        
        reportURI = string(abi.encodePacked(
            "https://hator.com/api/reports/compliance/",
            complianceRecords[user].customerId
        ));
        
        return reportURI;
    }
    
    function getUserTransactionHistory(address user, uint256 startTimestamp, uint256 endTimestamp) 
        external 
        view 
        override 
        returns (string[] memory transactionHashes) 
    {
        string[] memory empty = new string[](0);
        return empty;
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
        require(complianceRecords[user].isVerified, "HATORAdapter: KYC required");
        require(bytes(iban).length > 0, "HATORAdapter: IBAN required");
        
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
    
    function getExchangeRate() public view override returns (uint256 goldPerEuro, uint256 euroPerGold) {
        if (cachedGoldPerEuro == 0) {
            return (10**18, 10**18);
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
        uint256 effectiveFee = isFiatToGold ? onRampFeeBps : offRampFeeBps;
        uint256 fee = (inputAmount * effectiveFee) / 10000;
        uint256 amountAfterFee = inputAmount - fee;
        
        if (isFiatToGold) {
            (uint256 goldPerEuro, ) = getExchangeRate();
            outputAmount = (amountAfterFee * goldPerEuro) / 10**18;
        } else {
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
        return "HATOR";
    }
    
    // ============================================
    // Admin Functions
    // ============================================
    
    function setHATORCore(address newCore) external onlyRole(ADMIN_ROLE) {
        require(newCore != address(0), "HATORAdapter: Core cannot be zero");
        hatorCore = newCore;
        emit HATORCoreSet(newCore);
    }
    
    function attachCajaLaboral(address newCajaLaboral) external onlyRole(ADMIN_ROLE) {
        require(newCajaLaboral != address(0), "HATORAdapter: Caja Laboral cannot be zero");
        cajaLaboral = newCajaLaboral;
        _grantRole(COOP_BANK_ROLE, newCajaLaboral);
        emit CajaLaboralAttached(newCajaLaboral);
    }
    
    function updateExchangeRate(uint256 goldPerEuro, uint256 euroPerGold) external onlyRole(ADMIN_ROLE) {
        require(goldPerEuro > 0 && euroPerGold > 0, "HATORAdapter: Invalid rate");
        cachedGoldPerEuro = goldPerEuro;
        cachedEuroPerGold = euroPerGold;
        lastRateUpdate = block.timestamp;
    }
    
    function setFees(uint256 newOnRampFeeBps, uint256 newOffRampFeeBps) external onlyRole(ADMIN_ROLE) {
        require(newOnRampFeeBps <= 500, "HATORAdapter: On-ramp fee too high");
        require(newOffRampFeeBps <= 500, "HATORAdapter: Off-ramp fee too high");
        onRampFeeBps = newOnRampFeeBps;
        offRampFeeBps = newOffRampFeeBps;
    }
    
    function setCooperativeDiscount(uint256 discountBps) external onlyRole(ADMIN_ROLE) {
        require(discountBps <= 10000, "HATORAdapter: Discount cannot exceed 100%");
        cooperativeDiscount = discountBps;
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