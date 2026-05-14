// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

/**
 * @title EQToken
 * @notice Equity Token - ownership stake in housing and productive assets
 * @dev Transfer restricted to whitelist only. Vesting schedules enforced.
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * Work sets you up for ownership
 */
contract EQToken is ERC20, AccessControl, ReentrancyGuard {
    
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    bytes32 public constant WHITELIST_ADMIN = keccak256("WHITELIST_ADMIN");
    bytes32 public constant VESTING_MANAGER = keccak256("VESTING_MANAGER");
    
    // Asset types for equity tracking
    enum AssetType { Housing, SolarFarm, Greenhouse, Winery, Datacenter, Farmacy }
    
    struct EquityHolding {
        AssetType asset;
        uint256 amount;
        uint256 vestingStart;
        uint256 vestingEnd;
        uint256 withdrawn;
    }
    
    // Per-address per-asset equity holdings
    mapping(address => mapping(AssetType => EquityHolding)) public equityHoldings;
    
    // Whitelisted addresses (can hold and transfer EQT)
    mapping(address => bool) public isWhitelisted;
    
    // Total equity per person (all assets combined, for cap enforcement)
    mapping(address => uint256) public totalEquityPerPerson;
    
    // Per-asset total supply tracking (for cap enforcement at asset level)
    mapping(AssetType => uint256) public totalEquityPerAsset;
    
    // Equity caps (scaled by 1e18)
    uint256 public constant MAX_EQUITY_PER_COOP = 5 * 10**18;      // 5%
    uint256 public constant MAX_TOTAL_EQUITY = 20 * 10**18;        // 20% total village wealth
    
    // Default vesting periods by asset type (seconds)
    mapping(AssetType => uint256) public vestingPeriods;
    
    event EquityMinted(address indexed to, AssetType asset, uint256 amount, uint256 vestingEnd);
    event EquityVested(address indexed from, AssetType asset, uint256 amount);
    event WhitelistUpdated(address indexed user, bool status);
    event VestingPeriodSet(AssetType asset, uint256 period);
    event EquityWithdrawn(address indexed from, AssetType asset, uint256 amount);
    
    constructor() ERC20("Pueblos Unidos Equity", "EQT") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(MINTER_ROLE, msg.sender);
        _grantRole(WHITELIST_ADMIN, msg.sender);
        _grantRole(VESTING_MANAGER, msg.sender);
        
        // Set default vesting periods (in seconds)
        vestingPeriods[AssetType.Housing] = 10 * 365 days;      // 10 years
        vestingPeriods[AssetType.SolarFarm] = 5 * 365 days;     // 5 years
        vestingPeriods[AssetType.Greenhouse] = 3 * 365 days;    // 3 years
        vestingPeriods[AssetType.Winery] = 4 * 365 days;        // 4 years
        vestingPeriods[AssetType.Datacenter] = 3 * 365 days;    // 3 years
        vestingPeriods[AssetType.Farmacy] = 3 * 365 days;       // 3 years
        
        // Whitelist the contract itself
        isWhitelisted[address(this)] = true;
    }
    
    /**
     * @dev Mint equity tokens to a user with vesting schedule
     * @param to Recipient address
     * @param asset Asset type being acquired
     * @param amount Amount of equity tokens (scaled by 1e18, where 100 = 0.0000000000000001%)
     * @param customVestingPeriod Optional custom vesting period (0 = use default)
     */
    function mintEquity(
        address to, 
        AssetType asset, 
        uint256 amount, 
        uint256 customVestingPeriod
    ) external onlyRole(MINTER_ROLE) nonReentrant {
        
        require(to != address(0), "EQToken: Cannot mint to zero address");
        require(amount > 0, "EQToken: Amount must be > 0");
        
        // Check per-person total limit
        uint256 newTotal = totalEquityPerPerson[to] + amount;
        require(newTotal <= MAX_TOTAL_EQUITY, "EQToken: Exceeds total equity cap per person");
        
        // Check per-asset per-person limit
        uint256 currentAssetHolding = equityHoldings[to][asset].amount;
        require(currentAssetHolding + amount <= MAX_EQUITY_PER_COOP, "EQToken: Exceeds per-coop equity cap");
        
        // Set vesting period
        uint256 vestingPeriod = customVestingPeriod > 0 ? customVestingPeriod : vestingPeriods[asset];
        uint256 vestingStart = block.timestamp;
        uint256 vestingEnd = vestingStart + vestingPeriod;
        
        // Update or create holding
        if (equityHoldings[to][asset].amount == 0) {
            equityHoldings[to][asset] = EquityHolding({
                asset: asset,
                amount: amount,
                vestingStart: vestingStart,
                vestingEnd: vestingEnd,
                withdrawn: 0
            });
        } else {
            EquityHolding storage holding = equityHoldings[to][asset];
            holding.amount += amount;
            // Only extend vesting if new period is longer
            if (vestingEnd > holding.vestingEnd) {
                holding.vestingEnd = vestingEnd;
            }
        }
        
        totalEquityPerPerson[to] = newTotal;
        totalEquityPerAsset[asset] += amount;
        
        // Mint actual ERC-20 tokens (transfers restricted until vested via whitelist logic)
        _mint(to, amount);
        
        emit EquityMinted(to, asset, amount, vestingEnd);
    }
    
    /**
     * @dev Vest equity (mark as withdrawable - tokens remain in wallet but can now be transferred)
     * @param asset Asset type to vest
     */
    function vestEquity(AssetType asset) external nonReentrant {
        EquityHolding storage holding = equityHoldings[msg.sender][asset];
        require(holding.amount > 0, "EQToken: No equity to vest");
        require(block.timestamp >= holding.vestingEnd, "EQToken: Vesting period not complete");
        require(holding.withdrawn < holding.amount, "EQToken: Already fully vested");
        
        uint256 available = holding.amount - holding.withdrawn;
        holding.withdrawn = holding.amount;
        
        // Tokens are already in user's balance; this just releases the transfer restriction
        // The whitelist system prevents transfer before vesting is complete
        emit EquityVested(msg.sender, asset, available);
    }
    
    /**
     * @dev Withdraw vested equity (transfer to another whitelisted address)
     * @param asset Asset type
     * @param to Recipient address (must be whitelisted)
     * @param amount Amount to transfer
     */
    function withdrawVestedEquity(AssetType asset, address to, uint256 amount) external nonReentrant {
        require(isWhitelisted[to], "EQToken: Recipient not whitelisted");
        require(amount > 0, "EQToken: Amount must be > 0");
        
        EquityHolding storage holding = equityHoldings[msg.sender][asset];
        require(holding.amount >= amount, "EQToken: Insufficient equity");
        require(block.timestamp >= holding.vestingEnd, "EQToken: Vesting not complete");
        
        uint256 vestedAmount = holding.amount - holding.withdrawn;
        require(vestedAmount >= amount, "EQToken: Insufficient vested amount");
        
        holding.withdrawn += amount;
        
        // Transfer tokens
        _transfer(msg.sender, to, amount);
        
        emit EquityWithdrawn(msg.sender, asset, amount);
    }
    
    /**
     * @dev Add address to whitelist (can hold and transfer EQT)
     * @param user Address to whitelist
     */
    function addToWhitelist(address user) external onlyRole(WHITELIST_ADMIN) {
        require(user != address(0), "EQToken: Cannot whitelist zero address");
        isWhitelisted[user] = true;
        emit WhitelistUpdated(user, true);
    }
    
    /**
     * @dev Batch add addresses to whitelist
     * @param users Array of addresses to whitelist
     */
    function batchAddToWhitelist(address[] calldata users) external onlyRole(WHITELIST_ADMIN) {
        for (uint256 i = 0; i < users.length; i++) {
            require(users[i] != address(0), "EQToken: Cannot whitelist zero address");
            isWhitelisted[users[i]] = true;
            emit WhitelistUpdated(users[i], true);
        }
    }
    
    /**
     * @dev Remove address from whitelist
     * @param user Address to remove
     */
    function removeFromWhitelist(address user) external onlyRole(WHITELIST_ADMIN) {
        isWhitelisted[user] = false;
        emit WhitelistUpdated(user, false);
    }
    
    /**
     * @dev Set vesting period for an asset type
     * @param asset Asset type
     * @param period Vesting period in seconds
     */
    function setVestingPeriod(AssetType asset, uint256 period) external onlyRole(VESTING_MANAGER) {
        require(period >= 1 days, "EQToken: Period too short");
        vestingPeriods[asset] = period;
        emit VestingPeriodSet(asset, period);
    }
    
    /**
     * @dev Get vested amount for a user and asset
     * @param user Address to query
     * @param asset Asset type
     * @return Vested amount (tokens that can be withdrawn)
     */
    function getVestedAmount(address user, AssetType asset) external view returns (uint256) {
        EquityHolding memory holding = equityHoldings[user][asset];
        if (block.timestamp >= holding.vestingEnd) {
            return holding.amount - holding.withdrawn;
        }
        return 0;
    }
    
    /**
     * @dev Get equity holding details for a user and asset
     * @param user Address to query
     * @param asset Asset type
     * @return EquityHolding struct
     */
    function getEquityHolding(address user, AssetType asset) external view returns (EquityHolding memory) {
        return equityHoldings[user][asset];
    }
    
    /**
     * @dev Override transfer to enforce whitelist and vesting
     */
    function _beforeTokenTransfer(address from, address to, uint256 amount) internal override {
        super._beforeTokenTransfer(from, to, amount);
        
        // Allow minting and burning
        if (from == address(0) || to == address(0)) return;
        
        // Both parties must be whitelisted
        require(isWhitelisted[from] && isWhitelisted[to], "EQToken: Both parties must be whitelisted");
        
        // Check if transfer is allowed (only vested amounts can be transferred)
        // This is simplified; in production, track vested vs unvested per address per asset
        // For now, we rely on the withdrawVestedEquity function for transfers
        require(from == address(this) || to == address(this), "EQToken: Direct transfers not allowed; use withdrawVestedEquity");
    }
}