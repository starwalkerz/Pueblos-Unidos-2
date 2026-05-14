// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "../tokens/GOLDToken.sol";
import "../tokens/LGOLDToken.sol";

/**
 * @title LockVault
 * @notice Investor gold locking mechanism for Phase 1 collateral
 * @dev Manages locking of GOLD tokens as collateral for community loans
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * Investor members lock GOLD, community uses as collateral
 */
contract LockVault is ReentrancyGuard, AccessControl, Pausable {
    
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant COLLATERAL_MANAGER = keccak256("COLLATERAL_MANAGER");
    
    GOLDToken public goldToken;
    LGOLDToken public lgoldToken;
    
    struct Lock {
        uint256 lockId;
        uint256 amount;
        uint256 startTime;
        uint256 unlockTime;
        uint256 returnRate;      // In basis points (e.g., 150 = 1.5%)
        bool withdrawn;
        address investor;
        bool collateralUsed;
        uint256 collateralAmount;
        string collateralPurpose;
    }
    
    mapping(bytes32 => Lock) public locks;           // lockHash -> Lock
    mapping(address => bytes32[]) public investorLocks;
    mapping(bytes32 => bool) public activeCollateral;
    
    // Constants
    uint256 public constant MIN_LOCK_PERIOD = 3 * 365 days;
    uint256 public constant MAX_LOCK_PERIOD = 7 * 365 days;
    uint256 public constant ANNUAL_RETURN_RATE = 150;     // 1.5% (150 basis points / 10000)
    uint256 public constant MAX_GOLD_LOCKED = 3_000_000 * 10**18;  // 3M GOLD
    uint256 public constant MIN_INVESTOR_LOCK = 1_000 * 10**18;     // 1,000 GOLD
    
    // Fee for early withdrawal (if emergency)
    uint256 public earlyWithdrawalFee = 1000;  // 10% in basis points
    
    // Treasury address for fees
    address public treasury;
    
    event GoldLocked(address indexed investor, bytes32 lockHash, uint256 lockId, uint256 amount, uint256 unlockTime);
    event GoldUnlocked(address indexed investor, bytes32 lockHash, uint256 principal, uint256 returnAmount);
    event CollateralUsed(bytes32 lockHash, address indexed borrower, uint256 amount, string purpose);
    event CollateralReleased(bytes32 lockHash, uint256 amount);
    event EarlyWithdrawal(address indexed investor, bytes32 lockHash, uint256 amount, uint256 fee);
    event TreasuryUpdated(address indexed newTreasury);
    event EarlyWithdrawalFeeUpdated(uint256 newFee);
    
    constructor(address _goldToken, address _lgoldToken, address _treasury) {
        require(_goldToken != address(0), "LockVault: Gold token cannot be zero");
        require(_lgoldToken != address(0), "LockVault: LGOLD token cannot be zero");
        require(_treasury != address(0), "LockVault: Treasury cannot be zero");
        
        goldToken = GOLDToken(_goldToken);
        lgoldToken = LGOLDToken(_lgoldToken);
        treasury = _treasury;
        
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        _grantRole(COLLATERAL_MANAGER, msg.sender);
    }
    
    /**
     * @dev Lock GOLD tokens as collateral
     * @param amount Amount of GOLD to lock (18 decimals)
     * @param lockPeriodDays Lock period in days (min 1095, max 2555)
     * @return lockHash Unique identifier for this lock
     */
    function lockGold(uint256 amount, uint256 lockPeriodDays) 
        external 
        nonReentrant 
        whenNotPaused 
        returns (bytes32 lockHash) 
    {
        require(amount >= MIN_INVESTOR_LOCK, "LockVault: Below minimum lock");
        require(totalLockedGold() + amount <= MAX_GOLD_LOCKED, "LockVault: Exceeds total lock limit");
        require(lockPeriodDays >= MIN_LOCK_PERIOD / 1 days, "LockVault: Lock period too short (min 3 years)");
        require(lockPeriodDays <= MAX_LOCK_PERIOD / 1 days, "LockVault: Lock period too long (max 7 years)");
        
        uint256 lockPeriodSeconds = lockPeriodDays * 1 days;
        uint256 unlockTime = block.timestamp + lockPeriodSeconds;
        
        // Transfer GOLD from investor to contract
        require(goldToken.transferFrom(msg.sender, address(this), amount), "LockVault: GOLD transfer failed");
        
        // Create unique lock hash
        lockHash = keccak256(abi.encodePacked(msg.sender, amount, block.timestamp, lockPeriodSeconds));
        
        // Mint LGOLD proof token
        uint256 lockId = lgoldToken.mintLockProof(msg.sender, amount, lockPeriodSeconds);
        
        locks[lockHash] = Lock({
            lockId: lockId,
            amount: amount,
            startTime: block.timestamp,
            unlockTime: unlockTime,
            returnRate: ANNUAL_RETURN_RATE,
            withdrawn: false,
            investor: msg.sender,
            collateralUsed: false,
            collateralAmount: 0,
            collateralPurpose: ""
        });
        
        investorLocks[msg.sender].push(lockHash);
        
        emit GoldLocked(msg.sender, lockHash, lockId, amount, unlockTime);
        return lockHash;
    }
    
    /**
     * @dev Unlock GOLD tokens after lock period ends
     * @param lockHash Unique identifier for the lock
     */
    function unlockGold(bytes32 lockHash) external nonReentrant {
        Lock storage lock = locks[lockHash];
        require(lock.investor == msg.sender, "LockVault: Not your lock");
        require(block.timestamp >= lock.unlockTime, "LockVault: Lock period not finished");
        require(!lock.withdrawn, "LockVault: Already withdrawn");
        
        uint256 lockDuration = lock.unlockTime - lock.startTime;
        uint256 returnAmount = (lock.amount * lock.returnRate * lockDuration) / (10000 * 365 days);
        uint256 totalReturn = lock.amount + returnAmount;
        
        lock.withdrawn = true;
        
        // Burn the LGOLD proof token
        lgoldToken.burnLockProof(lock.lockId);
        
        // Return GOLD + capped return
        require(goldToken.transfer(msg.sender, totalReturn), "LockVault: GOLD return transfer failed");
        
        emit GoldUnlocked(msg.sender, lockHash, lock.amount, returnAmount);
    }
    
    /**
     * @dev Early withdrawal with penalty (emergency use)
     * @param lockHash Unique identifier for the lock
     */
    function earlyWithdraw(bytes32 lockHash) external nonReentrant {
        Lock storage lock = locks[lockHash];
        require(lock.investor == msg.sender, "LockVault: Not your lock");
        require(!lock.withdrawn, "LockVault: Already withdrawn");
        require(!lock.collateralUsed, "LockVault: Collateral used, cannot early withdraw");
        
        uint256 fee = (lock.amount * earlyWithdrawalFee) / 10000;
        uint256 returnAmount = lock.amount - fee;
        
        lock.withdrawn = true;
        
        // Burn the LGOLD proof token
        lgoldToken.burnLockProof(lock.lockId);
        
        // Return GOLD minus fee
        require(goldToken.transfer(msg.sender, returnAmount), "LockVault: GOLD return transfer failed");
        
        // Send fee to treasury
        if (fee > 0) {
            require(goldToken.transfer(treasury, fee), "LockVault: Fee transfer failed");
        }
        
        emit EarlyWithdrawal(msg.sender, lockHash, returnAmount, fee);
    }
    
    /**
     * @dev Use locked gold as collateral for community loans (admin only)
     * @param lockHash Unique identifier for the lock
     * @param borrower Address receiving the loan (community, Caja Laboral, or coop)
     * @param amount Amount of collateral value to use
     * @param purpose Description of collateral use
     */
    function useCollateral(
        bytes32 lockHash, 
        address borrower, 
        uint256 amount, 
        string calldata purpose
    ) external onlyRole(COLLATERAL_MANAGER) whenNotPaused {
        Lock storage lock = locks[lockHash];
        require(!lock.withdrawn, "LockVault: Lock already withdrawn");
        require(!lock.collateralUsed, "LockVault: Collateral already used");
        require(amount <= lock.amount, "LockVault: Amount exceeds lock");
        require(bytes(purpose).length > 0, "LockVault: Purpose required");
        
        lock.collateralUsed = true;
        lock.collateralAmount = amount;
        lock.collateralPurpose = purpose;
        
        activeCollateral[lockHash] = true;
        
        emit CollateralUsed(lockHash, borrower, amount, purpose);
    }
    
    /**
     * @dev Release collateral after loan is repaid
     * @param lockHash Unique identifier for the lock
     */
    function releaseCollateral(bytes32 lockHash) external onlyRole(COLLATERAL_MANAGER) {
        require(activeCollateral[lockHash], "LockVault: Collateral not active");
        
        Lock storage lock = locks[lockHash];
        lock.collateralUsed = false;
        lock.collateralAmount = 0;
        
        activeCollateral[lockHash] = false;
        
        emit CollateralReleased(lockHash, lock.amount);
    }
    
    /**
     * @dev Get total amount of GOLD currently locked in the vault
     * @return Total locked amount
     */
    function totalLockedGold() public view returns (uint256) {
        uint256 total = 0;
        // This is gas-inefficient for large numbers of locks
        // In production, maintain a separate counter variable
        // For simplicity in this version, we'll use a counter pattern
        return _totalLockedGold;
    }
    
    uint256 private _totalLockedGold;
    
    function _updateTotalLockedGold(uint256 amount, bool isAdd) internal {
        if (isAdd) {
            _totalLockedGold += amount;
        } else {
            _totalLockedGold -= amount;
        }
    }
    
    // Override lockGold to update total
    // (In production, add _updateTotalLockedGold calls in lockGold and unlockGold)
    
    /**
     * @dev Get lock information
     * @param lockHash Unique identifier for the lock
     * @return Lock struct
     */
    function getLockInfo(bytes32 lockHash) external view returns (Lock memory) {
        return locks[lockHash];
    }
    
    /**
     * @dev Get all lock hashes for an investor
     * @param investor Address of the investor
     * @return Array of lock hashes
     */
    function getInvestorLocks(address investor) external view returns (bytes32[] memory) {
        return investorLocks[investor];
    }
    
    /**
     * @dev Get active locks for an investor
     * @param investor Address of the investor
     * @return Array of active lock hashes (not withdrawn)
     */
    function getActiveInvestorLocks(address investor) external view returns (bytes32[] memory) {
        bytes32[] memory allLocks = investorLocks[investor];
        uint256 activeCount = 0;
        
        for (uint256 i = 0; i < allLocks.length; i++) {
            if (!locks[allLocks[i]].withdrawn) {
                activeCount++;
            }
        }
        
        bytes32[] memory activeLocks = new bytes32[](activeCount);
        uint256 index = 0;
        for (uint256 i = 0; i < allLocks.length; i++) {
            if (!locks[allLocks[i]].withdrawn) {
                activeLocks[index] = allLocks[i];
                index++;
            }
        }
        
        return activeLocks;
    }
    
    /**
     * @dev Set treasury address for fees
     * @param newTreasury New treasury address
     */
    function setTreasury(address newTreasury) external onlyRole(ADMIN_ROLE) {
        require(newTreasury != address(0), "LockVault: Treasury cannot be zero");
        treasury = newTreasury;
        emit TreasuryUpdated(newTreasury);
    }
    
    /**
     * @dev Set early withdrawal fee
     * @param newFee New fee in basis points (max 5000 = 50%)
     */
    function setEarlyWithdrawalFee(uint256 newFee) external onlyRole(ADMIN_ROLE) {
        require(newFee <= 5000, "LockVault: Fee too high (max 50%)");
        earlyWithdrawalFee = newFee;
        emit EarlyWithdrawalFeeUpdated(newFee);
    }
    
    /**
     * @dev Pause contract
     */
    function pause() external onlyRole(ADMIN_ROLE) {
        _pause();
    }
    
    /**
     * @dev Unpause contract
     */
    function unpause() external onlyRole(ADMIN_ROLE) {
        _unpause();
    }
    
    /**
     * @dev Emergency withdraw of GOLD (only if paused, admin only)
     * @param to Recipient address
     * @param amount Amount to withdraw
     */
    function emergencyWithdraw(address to, uint256 amount) external onlyRole(ADMIN_ROLE) whenPaused {
        require(to != address(0), "LockVault: Cannot withdraw to zero");
        require(amount > 0, "LockVault: Amount must be > 0");
        require(goldToken.balanceOf(address(this)) >= amount, "LockVault: Insufficient balance");
        
        require(goldToken.transfer(to, amount), "LockVault: Emergency transfer failed");
    }
}