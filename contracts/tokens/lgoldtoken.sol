// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/Pausable.sol";

/**
 * @title LGOLDToken
 * @notice Locked Gold proof token - non-transferable proof of locked GOLD
 * @dev ERC-1155 where each token ID represents a unique lock.
 *      Non-transferable: transfer functions are overridden to revert.
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * Investor locking mechanism for Phase 1 collateral
 */
contract LGOLDToken is ERC1155, AccessControl, Pausable {
    
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    bytes32 public constant BURNER_ROLE = keccak256("BURNER_ROLE");
    
    // Lock ID -> metadata
    struct LockMetadata {
        uint256 lockId;
        address investor;
        uint256 amount;         // Amount of GOLD locked (18 decimals)
        uint256 startTime;
        uint256 unlockTime;
        bool active;
    }
    
    mapping(uint256 => LockMetadata) public lockMetadata;
    mapping(address => uint256[]) public investorLockIds;
    
    uint256 public nextLockId;
    
    event LockProofMinted(uint256 indexed lockId, address indexed investor, uint256 amount, uint256 unlockTime);
    event LockProofBurned(uint256 indexed lockId, address indexed investor, uint256 amount);
    event LockMetadataUpdated(uint256 indexed lockId, string key, string value);
    
    constructor() ERC1155("https://pueblosunidos.com/metadata/lock/{id}.json") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(MINTER_ROLE, msg.sender);
        _grantRole(BURNER_ROLE, msg.sender);
        nextLockId = 1;
    }
    
    /**
     * @dev Mint a lock proof token when GOLD is locked
     * @param investor Address of the investor locking GOLD
     * @param amount Amount of GOLD locked (18 decimals)
     * @param lockPeriodSeconds Duration of lock in seconds
     * @return lockId The unique ID of the lock proof
     */
    function mintLockProof(address investor, uint256 amount, uint256 lockPeriodSeconds) 
        external 
        onlyRole(MINTER_ROLE) 
        whenNotPaused 
        returns (uint256 lockId) 
    {
        require(investor != address(0), "LGOLD: Investor cannot be zero");
        require(amount > 0, "LGOLD: Amount must be > 0");
        require(lockPeriodSeconds >= 3 * 365 days, "LGOLD: Lock period too short (min 3 years)");
        require(lockPeriodSeconds <= 7 * 365 days, "LGOLD: Lock period too long (max 7 years)");
        
        lockId = nextLockId;
        nextLockId++;
        
        uint256 unlockTime = block.timestamp + lockPeriodSeconds;
        
        lockMetadata[lockId] = LockMetadata({
            lockId: lockId,
            investor: investor,
            amount: amount,
            startTime: block.timestamp,
            unlockTime: unlockTime,
            active: true
        });
        
        investorLockIds[investor].push(lockId);
        
        // Mint the ERC-1155 token (amount = 1 per lock)
        _mint(investor, lockId, 1, "");
        
        emit LockProofMinted(lockId, investor, amount, unlockTime);
        
        return lockId;
    }
    
    /**
     * @dev Burn a lock proof token when GOLD is unlocked
     * @param lockId ID of the lock proof to burn
     */
    function burnLockProof(uint256 lockId) external onlyRole(BURNER_ROLE) whenNotPaused {
        LockMetadata storage metadata = lockMetadata[lockId];
        require(metadata.active, "LGOLD: Lock already burned");
        require(block.timestamp >= metadata.unlockTime, "LGOLD: Lock period not finished");
        
        address investor = metadata.investor;
        uint256 amount = metadata.amount;
        
        metadata.active = false;
        
        // Remove from investor's list (optional optimization - can be gas heavy)
        // For production, consider leaving in list but checking active status
        
        // Burn the ERC-1155 token
        _burn(investor, lockId, 1);
        
        emit LockProofBurned(lockId, investor, amount);
    }
    
    /**
     * @dev Force burn a lock proof (emergency use only, admin)
     * @param lockId ID of the lock proof to burn
     */
    function forceBurnLockProof(uint256 lockId) external onlyRole(DEFAULT_ADMIN_ROLE) whenPaused {
        LockMetadata storage metadata = lockMetadata[lockId];
        require(metadata.active, "LGOLD: Lock already inactive");
        
        address investor = metadata.investor;
        uint256 amount = metadata.amount;
        
        metadata.active = false;
        _burn(investor, lockId, 1);
        
        emit LockProofBurned(lockId, investor, amount);
    }
    
    /**
     * @dev Get lock metadata for a specific lock ID
     * @param lockId ID of the lock
     * @return LockMetadata struct
     */
    function getLockMetadata(uint256 lockId) external view returns (LockMetadata memory) {
        return lockMetadata[lockId];
    }
    
    /**
     * @dev Get all lock IDs for an investor
     * @param investor Address of the investor
     * @return Array of lock IDs
     */
    function getInvestorLocks(address investor) external view returns (uint256[] memory) {
        return investorLockIds[investor];
    }
    
    /**
     * @dev Get active locks for an investor (only those still active)
     * @param investor Address of the investor
     * @return Array of active lock IDs
     */
    function getActiveInvestorLocks(address investor) external view returns (uint256[] memory) {
        uint256[] memory allLocks = investorLockIds[investor];
        uint256 activeCount = 0;
        
        // First count active locks
        for (uint256 i = 0; i < allLocks.length; i++) {
            if (lockMetadata[allLocks[i]].active) {
                activeCount++;
            }
        }
        
        // Build array of active locks
        uint256[] memory activeLocks = new uint256[](activeCount);
        uint256 index = 0;
        for (uint256 i = 0; i < allLocks.length; i++) {
            if (lockMetadata[allLocks[i]].active) {
                activeLocks[index] = allLocks[i];
                index++;
            }
        }
        
        return activeLocks;
    }
    
    /**
     * @dev Update lock metadata (off-chain reference)
     * @param lockId ID of the lock
     * @param key Metadata key
     * @param value Metadata value
     */
    function updateLockMetadata(uint256 lockId, string calldata key, string calldata value) 
        external 
        onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        require(lockMetadata[lockId].active, "LGOLD: Lock not active");
        emit LockMetadataUpdated(lockId, key, value);
    }
    
    /**
     * @dev Set the base URI for metadata
     * @param newUri New base URI
     */
    function setURI(string calldata newUri) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setURI(newUri);
    }
    
    /**
     * @dev Check if a lock is active
     * @param lockId ID of the lock
     * @return true if active
     */
    function isLockActive(uint256 lockId) external view returns (bool) {
        return lockMetadata[lockId].active;
    }
    
    /**
     * @dev Get total value locked for an investor (sum of all active locks)
     * @param investor Address of the investor
     * @return Total GOLD amount locked
     */
    function getTotalValueLocked(address investor) external view returns (uint256) {
        uint256[] memory locks = investorLockIds[investor];
        uint256 total = 0;
        
        for (uint256 i = 0; i < locks.length; i++) {
            LockMetadata memory metadata = lockMetadata[locks[i]];
            if (metadata.active) {
                total += metadata.amount;
            }
        }
        
        return total;
    }
    
    /**
     * @dev Pause all minting/burning
     */
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }
    
    /**
     * @dev Unpause minting/burning
     */
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }
    
    /**
     * @dev Override transfer functions to make token non-transferable
     */
    function safeTransferFrom(
        address from,
        address to,
        uint256 id,
        uint256 amount,
        bytes memory data
    ) public override {
        revert("LGOLD: Token is non-transferable");
    }
    
    function safeBatchTransferFrom(
        address from,
        address to,
        uint256[] memory ids,
        uint256[] memory amounts,
        bytes memory data
    ) public override {
        revert("LGOLD: Token is non-transferable");
    }
    
    /**
     * @dev Required override for ERC1155 with AccessControl
     */
    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC1155, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}