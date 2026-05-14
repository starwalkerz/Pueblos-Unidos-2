// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "./IBankingAdapter.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

/**
 * @title TokenCityAdapter
 * @notice Adapter for Token City's API-first tokenization platform.
 * 
 * Token City is based in Barcelona, powers Equito (120k+ users, production proven).
 * Features:
 * - Automated dividend distribution (rents to wallets)
 * - Wallet management for non-crypto users
 * - Micro-investment infrastructure (from €100)
 * - Ready for secondary market
 * 
 * Best for: Housing equity and rental income distribution.
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * DeFi Mullet: Business in the front (Token City API-first tokenization)
 */
contract TokenCityAdapter is IBankingAdapter, AccessControl, Pausable, ReentrancyGuard {
    
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant DISTRIBUTOR_ROLE = keccak256("DISTRIBUTOR_ROLE");
    
    // Token City API endpoints
    address public tokenCityAPI;
    address public tokenCityWalletManager;
    address public treasury;
    
    // User wallet mappings (custodial wallets for non-crypto users)
    struct TokenCityWallet {
        bool exists;
        string walletId;
        address custodialAddress;
        uint256 createdAt;
        bool isCustodial;  // true = managed by Token City, false = user's own wallet
    }
    
    mapping(address => TokenCityWallet) public userWallets;
    mapping(string => address) public walletIdToAddress;
    
    // Rental income distribution tracking
    struct RentalDistribution {
        uint256 distributionId;
        address propertyAddress;
        uint256 totalAmount;
        uint256 recipientCount;
        uint256 executedAt;
        string batchReference;
        bool completed;
    }
    
    mapping(uint256 => RentalDistribution) public distributions;
    uint256 public nextDistributionId;
    
    // KYC/AML records (simplified for Token City)
    struct TokenCityComplianceRecord {
        bool isVerified;
        string email;
        string customerId;
        uint256 verifiedAt;
        uint8 kycLevel;
    }
    
    mapping(address => TokenCityComplianceRecord) public complianceRecords;
    mapping(address => string) public linkedBankAccounts;
    mapping(bytes32 => bool) public activeLocks;
    
    // Fee structure (Token City specific - micro-investment friendly)
    uint256 public onRampFeeBps = 30;       // 0.3% for EUR -> GOLD
    uint256 public offRampFeeBps = 30;      // 0.3% for GOLD -> EUR
    uint256 public distributionFeeBps = 10;  // 0.1% for rental distribution
    
    // Minimum investment amounts (micro-investment friendly)
    uint256 public constant MIN_INVESTMENT_EUR = 100 * 10**2;  // €100 in cents
    uint256 public constant MIN_RENTAL_DISTRIBUTION = 10 * 10**2;  // €10 in cents
    
    // Exchange rate cache
    uint256 public cachedGoldPerEuro;
    uint256 public cachedEuroPerGold;
    uint256 public lastRateUpdate;
    
    // Operational status
    bool public operational = true;
    uint256 public lastSyncTimestamp;
    
    // Events
    event TokenCityAPISet(address indexed apiAddress);
    event UserWalletCreated(address indexed user, string walletId, address custodialAddress, bool isCustodial);
    event RentalDistributionCreated(uint256 indexed distributionId, address indexed property, uint256 totalAmount, uint256 recipientCount);
    event RentalDistributionExecuted(uint256 indexed distributionId, string batchReference);
    event BulkDistributionExecuted(address indexed from, uint256 totalAmount, uint256 recipientCount);
    event TransactionLogged(uint256 indexed txId, string reference, address indexed user, string action);
    
    constructor(address _tokenCityAPI, address _tokenCityWalletManager, address _treasury) {
        require(_tokenCityAPI != address(0), "TokenCityAdapter: API address cannot be zero");
        require(_tokenCityWalletManager != address(0), "TokenCityAdapter: Wallet manager cannot be zero");
        require(_treasury != address(0), "TokenCityAdapter: Treasury cannot be zero");
        
        tokenCityAPI = _tokenCityAPI;
        tokenCityWalletManager = _tokenCityWalletManager;
        treasury = _treasury;
        
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        _grantRole(OPERATOR_ROLE, msg.sender);
        _grantRole(DISTRIBUTOR_ROLE, msg.sender);
        
        lastSyncTimestamp = block.timestamp;
        nextDistributionId = 1;
    }
    
    // ============================================
    // Wallet Management (for non-crypto users)
    // ============================================
    
    /**
     * @dev Create a custodial wallet for a user (non-crypto native)
     * @param user Address to associate with the wallet
     * @param email User's email for notifications
     * @return walletId Token City wallet identifier
     */
    function createUserWallet(address user, string calldata email) 
        external 
        onlyRole(OPERATOR_ROLE) 
        returns (string memory walletId) 
    {
        require(user != address(0), "TokenCityAdapter: User cannot be zero");
        require(bytes(email).length > 0, "TokenCityAdapter: Email required");
        require(!userWallets[user].exists, "TokenCityAdapter: Wallet already exists");
        
        walletId = string(abi.encodePacked("TC-", block.timestamp, "-", uint160(user)));
        
        // In production: call Token City API to create custodial wallet
        // For now, simulate a custodial address
        address custodialAddress = address(uint160(uint256(keccak256(abi.encodePacked(walletId)))));
        
        userWallets[user] = TokenCityWallet({
            exists: true,
            walletId: walletId,
            custodialAddress: custodialAddress,
            createdAt: block.timestamp,
            isCustodial: true
        });
        
        walletIdToAddress[walletId] = user;
        
        emit UserWalletCreated(user, walletId, custodialAddress, true);
        return walletId;
    }
    
    /**
     * @dev Get a user's wallet address (custodial or their own)
     * @param user User address
     * @return walletAddress The wallet to use for transactions
     */
    function getUserWalletAddress(address user) public view returns (address) {
        if (userWallets[user].exists && userWallets[user].isCustodial) {
            return userWallets[user].custodialAddress;
        }
        return user; // Assume user's own wallet if not custodial
    }
    
    // ============================================
    // Rental Income Distribution
    // ============================================
    
    /**
     * @dev Create a rental distribution batch (for housing equity)
     * @param propertyAddress Address identifier for the property
     * @param recipients Array of recipient addresses
     * @param amounts Array of amounts in cents (EUR)
     * @return distributionId Unique identifier
     */
    function createRentalDistribution(
        address propertyAddress,
        address[] calldata recipients,
        uint256[] calldata amounts
    ) 
        external 
        onlyRole(DISTRIBUTOR_ROLE) 
        returns (uint256 distributionId) 
    {
        require(recipients.length == amounts.length, "TokenCityAdapter: Array length mismatch");
        require(recipients.length > 0, "TokenCityAdapter: No recipients");
        
        uint256 totalAmount = 0;
        for (uint256 i = 0; i < amounts.length; i++) {
            require(amounts[i] >= MIN_RENTAL_DISTRIBUTION, "TokenCityAdapter: Amount below minimum");
            totalAmount += amounts[i];
        }
        
        distributionId = nextDistributionId;
        
        distributions[distributionId] = RentalDistribution({
            distributionId: distributionId,
            propertyAddress: propertyAddress,
            totalAmount: totalAmount,
            recipientCount: recipients.length,
            executedAt: 0,
            batchReference: "",
            completed: false
        });
        
        // In production: call Token City API to queue distribution
        emit RentalDistributionCreated(distributionId, propertyAddress, totalAmount, recipients.length);
        
        nextDistributionId++;
        return distributionId;
    }
    
    /**
     * @dev Execute a rental distribution (send funds)
     * @param distributionId Distribution identifier
     * @param recipients Array of recipient addresses
     * @param amounts Array of amounts in cents
     */
    function executeRentalDistribution(
        uint256 distributionId,
        address[] calldata recipients,
        uint256[] calldata amounts
    ) 
        external 
        onlyRole(DISTRIBUTOR_ROLE) 
        nonReentrant 
    {
        require(distributions[distributionId].distributionId != 0, "TokenCityAdapter: Distribution not found");
        require(!distributions[distributionId].completed, "TokenCityAdapter: Already executed");
        require(recipients.length == amounts.length, "TokenCityAdapter: Array length mismatch");
        
        uint256 totalAmount = 0;
        for (uint256 i = 0; i < amounts.length; i++) {
            totalAmount += amounts[i];
        }
        
        require(totalAmount == distributions[distributionId].totalAmount, "TokenCityAdapter: Amount mismatch");
        
        // Calculate fee
        uint256 fee = (totalAmount * distributionFeeBps) / 10000;
        uint256 amountAfterFee = totalAmount - fee;
        
        // In production: Token City API handles actual transfers
        string memory batchRef = string(abi.encodePacked(
            "DIST-", distributionId, "-", block.timestamp
        ));
        
        distributions[distributionId].executedAt = block.timestamp;
        distributions[distributionId].batchReference = batchRef;
        distributions[distributionId].completed = true;
        
        emit RentalDistributionExecuted(distributionId, batchRef);
        emit BulkDistributionExecuted(msg.sender, amountAfterFee, recipients.length);
    }
    
    /**
     * @dev Distribute rental income directly (simplified)
     * @param recipients Array of recipient addresses
     * @param amounts Array of amounts in cents
     * @return batchReference Token City batch reference
     */
    function distributeRentalIncome(address[] calldata recipients, uint256[] calldata amounts) 
        external 
        onlyRole(DISTRIBUTOR_ROLE) 
        returns (string memory batchReference) 
    {
        require(recipients.length == amounts.length, "TokenCityAdapter: Array length mismatch");
        require(recipients.length > 0, "TokenCityAdapter: No recipients");
        
        uint256 totalAmount = 0;
        for (uint256 i = 0; i < amounts.length; i++) {
            totalAmount += amounts[i];
        }
        
        uint256 fee = (totalAmount * distributionFeeBps) / 10000;
        uint256 amountAfterFee = totalAmount - fee;
        
        batchReference = string(abi.encodePacked("BULK-", block.timestamp, "-", uint160(msg.sender)));
        
        emit BulkDistributionExecuted(msg.sender, amountAfterFee, recipients.length);
        return batchReference;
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
        require(complianceRecords[user].isVerified, "TokenCityAdapter: KYC required");
        require(euroAmount >= MIN_INVESTMENT_EUR, "TokenCityAdapter: Below minimum investment");
        require(operational, "TokenCityAdapter: Not operational");
        
        uint256 fee = (euroAmount * onRampFeeBps) / 10000;
        uint256 euroAmountAfterFee = euroAmount - fee;
        
        (uint256 goldPerEuro, ) = getExchangeRate();
        goldAmount = (euroAmountAfterFee * goldPerEuro) / 10**18;
        
        require(goldAmount > 0, "TokenCityAdapter: Gold amount too small");
        
        string memory reference = _generateReference("TC-DEPOSIT", user);
        
        // Ensure user has a wallet
        if (!userWallets[user].exists) {
            // Auto-create a custodial wallet for new users
            this.createUserWallet(user, "");
        }
        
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
        require(complianceRecords[user].isVerified, "TokenCityAdapter: KYC required");
        require(goldAmount > 0, "TokenCityAdapter: Amount must be > 0");
        require(operational, "TokenCityAdapter: Not operational");
        
        uint256 fee = (goldAmount * offRampFeeBps) / 10000;
        uint256 goldAmountAfterFee = goldAmount - fee;
        
        (, uint256 euroPerGold) = getExchangeRate();
        euroAmount = (goldAmountAfterFee * euroPerGold) / 10**18;
        
        require(euroAmount >= MIN_RENTAL_DISTRIBUTION, "TokenCityAdapter: Euro amount too small");
        
        string memory reference = _generateReference("TC-WITHDRAWAL", user);
        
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
        require(users.length == euroAmounts.length, "TokenCityAdapter: Array length mismatch");
        
        goldAmounts = new uint256[](users.length);
        
        for (uint256 i = 0; i < users.length; i++) {
            if (complianceRecords[users[i]].isVerified && euroAmounts[i] >= MIN_INVESTMENT_EUR) {
                uint256 fee = (euroAmounts[i] * onRampFeeBps) / 10000;
                uint256 euroAmountAfterFee = euroAmounts[i] - fee;
                (uint256 goldPerEuro, ) = getExchangeRate();
                goldAmounts[i] = (euroAmountAfterFee * goldPerEuro) / 10**18;
                
                emit FiatDeposited(users[i], euroAmounts[i], goldAmounts[i], _generateReference("TC-BATCH", users[i]));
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
        require(bytes(legalName).length > 0, "TokenCityAdapter: Legal name required");
        require(!complianceRecords[user].isVerified, "TokenCityAdapter: Already whitelisted");
        
        complianceRecords[user] = TokenCityComplianceRecord({
            isVerified: true,
            email: "",
            customerId: string(abi.encodePacked("TC-", block.timestamp, "-", uint160(user))),
            verifiedAt: block.timestamp,
            kycLevel: 2
        });
        
        // Auto-create wallet if not exists
        if (!userWallets[user].exists) {
            this.createUserWallet(user, "");
        }
        
        emit KYCCompleted(user, complianceRecords[user].customerId, 2);
    }
    
    function removeFromWhitelist(address user) external override onlyRole(OPERATOR_ROLE) {
        require(complianceRecords[user].isVerified, "TokenCityAdapter: Not whitelisted");
        delete complianceRecords[user];
        emit KYCCompleted(user, "", 0);
    }
    
    function getKYCMetadata(address user) 
        external 
        view 
        override 
        returns (uint8 level, uint256 verifiedAt, string memory country) 
    {
        TokenCityComplianceRecord memory record = complianceRecords[user];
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
        require(complianceRecords[user].isVerified, "TokenCityAdapter: KYC required");
        require(amount > 0, "TokenCityAdapter: Amount must be > 0");
        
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
        require(activeLocks[lockId], "TokenCityAdapter: Lock not active");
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
        require(complianceRecords[user].isVerified, "TokenCityAdapter: KYC required");
        
        reportURI = string(abi.encodePacked(
            "https://tokencity.com/api/reports/tax/",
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
        require(complianceRecords[user].isVerified, "TokenCityAdapter: KYC required");
        
        reportURI = string(abi.encodePacked(
            "https://tokencity.com/api/reports/compliance/",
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
        require(complianceRecords[user].isVerified, "TokenCityAdapter: KYC required");
        require(bytes(iban).length > 0, "TokenCityAdapter: IBAN required");
        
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
        return "Token City";
    }
    
    // ============================================
    // Admin Functions
    // ============================================
    
    function setTokenCityAPI(address newAPI) external onlyRole(ADMIN_ROLE) {
        require(newAPI != address(0), "TokenCityAdapter: API cannot be zero");
        tokenCityAPI = newAPI;
        emit TokenCityAPISet(newAPI);
    }
    
    function updateExchangeRate(uint256 goldPerEuro, uint256 euroPerGold) external onlyRole(ADMIN_ROLE) {
        require(goldPerEuro > 0 && euroPerGold > 0, "TokenCityAdapter: Invalid rate");
        cachedGoldPerEuro = goldPerEuro;
        cachedEuroPerGold = euroPerGold;
        lastRateUpdate = block.timestamp;
    }
    
    function setFees(uint256 newOnRampFeeBps, uint256 newOffRampFeeBps, uint256 newDistributionFeeBps) 
        external 
        onlyRole(ADMIN_ROLE) 
    {
        require(newOnRampFeeBps <= 500, "TokenCityAdapter: On-ramp fee too high");
        require(newOffRampFeeBps <= 500, "TokenCityAdapter: Off-ramp fee too high");
        require(newDistributionFeeBps <= 200, "TokenCityAdapter: Distribution fee too high");
        
        onRampFeeBps = newOnRampFeeBps;
        offRampFeeBps = newOffRampFeeBps;
        distributionFeeBps = newDistributionFeeBps;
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