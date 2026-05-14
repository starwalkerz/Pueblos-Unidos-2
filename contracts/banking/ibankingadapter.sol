// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title IBankingAdapter
 * @notice Generic interface for connecting Pueblos Unidos 2 to any compliant
 *         Spanish financial institution providing tokenization services.
 * 
 * Supported providers (2026):
 * - Brickken (Barcelona) - Full tokenization suite, regulatory sandbox approved
 * - HATOR (Madrid) - Core banking for cooperatives, custody, payments
 * - Token City (Barcelona) - API-first, proven scale (120k+ users)
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * DeFi Mullet: Business in the front (regulated banking), party in the back (DeFi)
 */
interface IBankingAdapter {
    
    // ============================================
    // On/Off Ramp (EUR ↔ Tokens)
    // ============================================
    
    /**
     * @dev Convert EUR to GOLD tokens via regulated institution
     * @param user Wallet address (must have KYC completed with institution)
     * @param euroAmount Amount in EUR (with 2 decimals, typically scaled to cents)
     * @return goldAmount Amount of GOLD tokens minted (18 decimals)
     */
    function fiatToGold(address user, uint256 euroAmount) external returns (uint256 goldAmount);
    
    /**
     * @dev Convert GOLD tokens to EUR and send to user's bank account
     * @param user Wallet address (must have KYC completed)
     * @param goldAmount Amount of GOLD tokens to sell (18 decimals)
     * @return euroAmount Amount of EUR transferred (in cents, after fees)
     */
    function goldToFiat(address user, uint256 goldAmount) external returns (uint256 euroAmount);
    
    /**
     * @dev Bulk convert multiple users' EUR to GOLD (for payroll)
     * @param users Array of wallet addresses
     * @param euroAmounts Array of EUR amounts
     * @return goldAmounts Array of GOLD amounts minted
     */
    function batchFiatToGold(address[] calldata users, uint256[] calldata euroAmounts) 
        external 
        returns (uint256[] memory goldAmounts);
    
    // ============================================
    // KYC/AML
    // ============================================
    
    /**
     * @dev Verify a user has completed KYC with the institution
     * @param user Wallet address
     * @return true if KYC verified and wallet is whitelisted
     */
    function isKYCVerified(address user) external view returns (bool);
    
    /**
     * @dev Batch check KYC status for multiple users
     * @param users Array of wallet addresses
     * @return bool array of verification statuses
     */
    function batchIsKYCVerified(address[] calldata users) external view returns (bool[] memory);
    
    /**
     * @dev Whitelist a wallet after successful KYC
     * @param user Wallet address
     * @param legalName Legal name as verified by institution
     * @param documentId Government ID or passport number (hashed for privacy)
     */
    function whitelistWallet(address user, string calldata legalName, string calldata documentId) external;
    
    /**
     * @dev Remove wallet from whitelist (e.g., if KYC expires or user leaves)
     * @param user Wallet address
     */
    function removeFromWhitelist(address user) external;
    
    /**
     * @dev Get KYC level for a user (if institution has tiered verification)
     * @param user Wallet address
     * @return KYC level (0 = none, 1 = basic, 2 = enhanced, 3 = institutional)
     */
    function getKYCMetadata(address user) external view returns (uint8 level, uint256 verifiedAt, string memory country);
    
    // ============================================
    // Custody & Settlement
    // ============================================
    
    /**
     * @dev Lock GOLD tokens for use as collateral (investor phase)
     * @param user Wallet address
     * @param amount GOLD tokens to lock (18 decimals)
     * @param lockPeriodSeconds Duration of lock (3-7 years)
     * @return lockId Unique identifier for the lock
     */
    function lockCollateral(address user, uint256 amount, uint256 lockPeriodSeconds) 
        external 
        returns (bytes32 lockId);
    
    /**
     * @dev Release locked collateral after maturity
     * @param lockId Lock identifier
     * @return amountReleased GOLD tokens returned to user (plus capped return)
     */
    function releaseCollateral(bytes32 lockId) external returns (uint256 amountReleased);
    
    /**
     * @dev Get status of a collateral lock
     * @param lockId Lock identifier
     * @return active, amount, unlockTime, returnRate
     */
    function getCollateralStatus(bytes32 lockId) 
        external 
        view 
        returns (bool active, uint256 amount, uint256 unlockTime, uint256 returnRate);
    
    /**
     * @dev Get all active locks for a user
     * @param user Wallet address
     * @return Array of lock IDs
     */
    function getUserLocks(address user) external view returns (bytes32[] memory);
    
    // ============================================
    // Compliance Reporting
    // ============================================
    
    /**
     * @dev Generate tax report for a user for a given period
     * @param user Wallet address
     * @param startTimestamp Period start (Unix timestamp)
     * @param endTimestamp Period end (Unix timestamp)
     * @return reportURI URI of downloadable PDF report (ready for Spanish tax authorities)
     */
    function generateTaxReport(address user, uint256 startTimestamp, uint256 endTimestamp) 
        external 
        returns (string memory reportURI);
    
    /**
     * @dev Generate compliance report for a user (KYC, transaction history, etc.)
     * @param user Wallet address
     * @return reportURI URI of downloadable compliance report
     */
    function generateComplianceReport(address user) external returns (string memory reportURI);
    
    /**
     * @dev Get transaction history for a user for a given period
     * @param user Wallet address
     * @param startTimestamp Period start
     * @param endTimestamp Period end
     * @return transactionHashes Array of transaction hashes (off-chain reference)
     */
    function getUserTransactionHistory(address user, uint256 startTimestamp, uint256 endTimestamp) 
        external 
        view 
        returns (string[] memory transactionHashes);
    
    // ============================================
    // Account Management
    // ============================================
    
    /**
     * @dev Get the bank account details associated with a wallet
     * @param user Wallet address
     * @return iban, bic, accountHolderName (or empty strings if not linked)
     */
    function getLinkedBankAccount(address user) 
        external 
        view 
        returns (string memory iban, string memory bic, string memory accountHolderName);
    
    /**
     * @dev Link a bank account to a wallet (callable by user or admin)
     * @param user Wallet address
     * @param iban International Bank Account Number
     * @param bic Bank Identifier Code
     * @param accountHolderName Legal name on the account
     */
    function linkBankAccount(address user, string calldata iban, string calldata bic, string calldata accountHolderName) 
        external;
    
    /**
     * @dev Unlink bank account from wallet
     * @param user Wallet address
     */
    function unlinkBankAccount(address user) external;
    
    // ============================================
    // Exchange Rate & Fees
    // ============================================
    
    /**
     * @dev Get current exchange rate between EUR and GOLD
     * @return goldPerEuro Amount of GOLD per 1 EUR (18 decimals)
     * @return euroPerGold Amount of EUR per 1 GOLD (2 decimals, scaled to cents)
     */
    function getExchangeRate() external view returns (uint256 goldPerEuro, uint256 euroPerGold);
    
    /**
     * @dev Get current fee structure
     * @return onRampFeeBps Fee in basis points for EUR -> GOLD (e.g., 50 = 0.5%)
     * @return offRampFeeBps Fee in basis points for GOLD -> EUR
     */
    function getFees() external view returns (uint256 onRampFeeBps, uint256 offRampFeeBps);
    
    /**
     * @dev Estimate output amount for a given input (with fees)
     * @param isFiatToGold true for EUR -> GOLD, false for GOLD -> EUR
     * @param inputAmount Amount in input currency
     * @return outputAmount Amount in output currency after fees
     */
    function estimateOutput(bool isFiatToGold, uint256 inputAmount) external view returns (uint256 outputAmount);
    
    // ============================================
    // Health & Status
    // ============================================
    
    /**
     * @dev Check if the banking adapter is operational
     * @return true if all systems operational
     */
    function isOperational() external view returns (bool);
    
    /**
     * @dev Get the last block timestamp when the adapter synced with the bank
     * @return Last sync timestamp
     */
    function getLastSyncTimestamp() external view returns (uint256);
    
    /**
     * @dev Get the name of the banking institution
     * @return Institution name (e.g., "Brickken", "HATOR", "Token City")
     */
    function getInstitutionName() external view returns (string memory);
    
    // ============================================
    // Events
    // ============================================
    
    /**
     * @dev Emitted when fiat is converted to gold
     */
    event FiatDeposited(address indexed user, uint256 euroAmount, uint256 goldAmount, string reference);
    
    /**
     * @dev Emitted when gold is converted to fiat
     */
    event FiatWithdrawn(address indexed user, uint256 euroAmount, uint256 goldAmount, string reference);
    
    /**
     * @dev Emitted when collateral is locked
     */
    event CollateralLocked(address indexed user, bytes32 lockId, uint256 amount, uint256 unlockTime);
    
    /**
     * @dev Emitted when collateral is released
     */
    event CollateralReleased(address indexed user, bytes32 lockId, uint256 amount);
    
    /**
     * @dev Emitted when KYC is completed
     */
    event KYCCompleted(address indexed user, string customerId, uint8 level);
    
    /**
     * @dev Emitted when a bank account is linked
     */
    event BankAccountLinked(address indexed user, string iban, string accountHolderName);
    
    /**
     * @dev Emitted when a bank account is unlinked
     */
    event BankAccountUnlinked(address indexed user);
    
    /**
     * @dev Emitted when a tax report is generated
     */
    event TaxReportGenerated(address indexed user, string reportURI, uint256 startTimestamp, uint256 endTimestamp);
}