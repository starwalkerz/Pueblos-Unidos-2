// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "../tokens/GOLDToken.sol";
import "../banking/IBankingAdapter.sol";

/**
 * @title CoopDEX
 * @notice Cooperative-owned decentralized exchange for GOLD/EUR conversion
 * @dev EUR side is represented via banking adapter (fiat on/off ramp)
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * DeFi Mullet: Party in the back (cooperative-owned DEX)
 */
contract CoopDEX is AccessControl, ReentrancyGuard, Pausable {
    
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant LIQUIDITY_PROVIDER = keccak256("LIQUIDITY_PROVIDER");
    bytes32 public constant ORACLE_ROLE = keccak256("ORACLE_ROLE");
    
    GOLDToken public goldToken;
    IBankingAdapter public bankingAdapter;
    
    // Liquidity pool reserves
    uint256 public goldReserve;      // GOLD tokens (18 decimals)
    uint256 public euroReserve;      // EUR in cents (2 decimals, stored as uint256)
    
    // Pool shares (for liquidity providers)
    mapping(address => uint256) public liquidityShares;
    uint256 public totalShares;
    
    // Fee structure
    uint256 public constant MAX_FEE_BPS = 500;        // Max 5%
    uint256 public constant MIN_FEE_BPS = 10;         // Min 0.1%
    uint256 public feeBps = 50;                       // 0.5% default
    
    // Slippage protection
    uint256 public constant MAX_SLIPPAGE_BPS = 500;   // Max 5%
    uint256 public defaultSlippageBps = 100;          // 1% default
    
    // Swap limits
    uint256 public maxSwapAmount = 100_000 * 10**18;   // Max 100,000 GOLD per swap
    uint256 public minSwapAmount = 1 * 10**18;         // Min 1 GOLD
    
    // Daily volume tracking
    struct DailyVolume {
        uint256 date;
        uint256 volumeGold;
        uint256 volumeEuro;
    }
    
    mapping(uint256 => DailyVolume) public dailyVolume;
    uint256 public totalVolumeGold;
    uint256 public totalVolumeEuro;
    
    // Price oracle data (Chainlink or similar)
    uint256 public lastPriceUpdate;
    uint256 public cachedGoldPrice;      // Price in EUR per GOLD (18 decimals)
    uint256 public constant PRICE_UPDATE_THRESHOLD = 1 hours;
    
    // Events
    event Swap(
        address indexed user, 
        bool goldToEuro, 
        uint256 inputAmount, 
        uint256 outputAmount, 
        uint256 fee,
        uint256 exchangeRate
    );
    event LiquidityAdded(address indexed provider, uint256 goldAmount, uint256 euroAmount, uint256 shares);
    event LiquidityRemoved(address indexed provider, uint256 goldAmount, uint256 euroAmount, uint256 shares);
    event FeesUpdated(uint256 newFeeBps);
    event ReservesUpdated(uint256 goldReserve, uint256 euroReserve);
    event PriceUpdated(uint256 goldPrice, uint256 timestamp);
    event MaxSwapAmountUpdated(uint256 newMax);
    event MinSwapAmountUpdated(uint256 newMin);
    event BankingAdapterUpdated(address indexed newAdapter);
    
    constructor(address _goldToken, address _bankingAdapter) {
        require(_goldToken != address(0), "CoopDEX: Gold token cannot be zero");
        require(_bankingAdapter != address(0), "CoopDEX: Banking adapter cannot be zero");
        
        goldToken = GOLDToken(_goldToken);
        bankingAdapter = IBankingAdapter(_bankingAdapter);
        
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        _grantRole(LIQUIDITY_PROVIDER, msg.sender);
        _grantRole(ORACLE_ROLE, msg.sender);
        
        lastPriceUpdate = block.timestamp;
    }
    
    // ============================================
    // Swaps
    // ============================================
    
    /**
     * @dev Swap GOLD for EUR
     * @param goldAmount Amount of GOLD to swap
     * @param minEuroOut Minimum EUR expected (slippage protection)
     * @return euroOut Amount of EUR received
     */
    function swapGoldForEuro(uint256 goldAmount, uint256 minEuroOut) 
        external 
        nonReentrant 
        whenNotPaused 
        returns (uint256 euroOut) 
    {
        require(goldAmount >= minSwapAmount, "CoopDEX: Amount below minimum");
        require(goldAmount <= maxSwapAmount, "CoopDEX: Amount exceeds maximum");
        require(goldReserve > 0 && euroReserve > 0, "CoopDEX: Insufficient liquidity");
        
        // KYC check via banking adapter
        require(bankingAdapter.isKYCVerified(msg.sender), "CoopDEX: KYC required");
        
        // Calculate output using constant product formula (x * y = k)
        uint256 fee = (goldAmount * feeBps) / 10000;
        uint256 goldAfterFee = goldAmount - fee;
        
        // euroOut = (goldAfterFee * euroReserve) / (goldReserve + goldAfterFee)
        euroOut = (goldAfterFee * euroReserve) / (goldReserve + goldAfterFee);
        
        require(euroOut >= minEuroOut, "CoopDEX: Slippage too high");
        require(euroOut <= euroReserve, "CoopDEX: Insufficient euro reserve");
        require(euroOut >= minSwapAmount / 10, "CoopDEX: Output too small");
        
        // Transfer GOLD from user to contract
        require(goldToken.transferFrom(msg.sender, address(this), goldAmount), "CoopDEX: GOLD transfer failed");
        
        // Transfer EUR to user via banking adapter
        bankingAdapter.goldToFiat(msg.sender, euroOut);
        
        // Update reserves
        goldReserve += goldAmount;
        euroReserve -= euroOut;
        
        // Update volume
        _updateVolume(goldAmount, euroOut);
        
        uint256 exchangeRate = (euroOut * 10**18) / goldAmount;
        
        emit Swap(msg.sender, true, goldAmount, euroOut, fee, exchangeRate);
        emit ReservesUpdated(goldReserve, euroReserve);
        
        return euroOut;
    }
    
    /**
     * @dev Swap EUR for GOLD
     * @param euroAmount Amount of EUR to swap (in cents)
     * @param minGoldOut Minimum GOLD expected (slippage protection)
     * @return goldOut Amount of GOLD received
     */
    function swapEuroForGold(uint256 euroAmount, uint256 minGoldOut) 
        external 
        nonReentrant 
        whenNotPaused 
        returns (uint256 goldOut) 
    {
        require(euroAmount >= minSwapAmount / 10, "CoopDEX: Amount below minimum");
        require(euroAmount <= maxSwapAmount / 10, "CoopDEX: Amount exceeds maximum");
        require(goldReserve > 0 && euroReserve > 0, "CoopDEX: Insufficient liquidity");
        
        // KYC check via banking adapter
        require(bankingAdapter.isKYCVerified(msg.sender), "CoopDEX: KYC required");
        
        // Calculate output using constant product formula (x * y = k)
        uint256 fee = (euroAmount * feeBps) / 10000;
        uint256 euroAfterFee = euroAmount - fee;
        
        // goldOut = (euroAfterFee * goldReserve) / (euroReserve + euroAfterFee)
        goldOut = (euroAfterFee * goldReserve) / (euroReserve + euroAfterFee);
        
        require(goldOut >= minGoldOut, "CoopDEX: Slippage too high");
        require(goldOut <= goldReserve, "CoopDEX: Insufficient gold reserve");
        require(goldOut >= minSwapAmount, "CoopDEX: Output too small");
        
        // Transfer EUR from user via banking adapter
        bankingAdapter.fiatToGold(msg.sender, euroAmount);
        
        // Transfer GOLD from contract to user
        require(goldToken.transfer(msg.sender, goldOut), "CoopDEX: GOLD transfer failed");
        
        // Update reserves
        goldReserve -= goldOut;
        euroReserve += euroAmount;
        
        // Update volume
        _updateVolume(goldOut, euroAmount);
        
        uint256 exchangeRate = (goldOut * 10**18) / euroAmount;
        
        emit Swap(msg.sender, false, euroAmount, goldOut, fee, exchangeRate);
        emit ReservesUpdated(goldReserve, euroReserve);
        
        return goldOut;
    }
    
    /**
     * @dev Estimate output for a swap (without executing)
     * @param goldToEuro true for GOLD->EUR, false for EUR->GOLD
     * @param inputAmount Amount to swap
     * @return outputAmount Estimated output after fees
     * @return fee Amount of fee
     * @return exchangeRate Exchange rate (output/input)
     */
    function estimateSwap(bool goldToEuro, uint256 inputAmount) 
        external 
        view 
        returns (uint256 outputAmount, uint256 fee, uint256 exchangeRate) 
    {
        if (goldReserve == 0 || euroReserve == 0) return (0, 0, 0);
        
        uint256 inputAmountWithDecimals = inputAmount;
        uint256 feeAmount = (inputAmountWithDecimals * feeBps) / 10000;
        uint256 inputAfterFee = inputAmountWithDecimals - feeAmount;
        
        if (goldToEuro) {
            outputAmount = (inputAfterFee * euroReserve) / (goldReserve + inputAfterFee);
            exchangeRate = (outputAmount * 10**18) / inputAmountWithDecimals;
        } else {
            outputAmount = (inputAfterFee * goldReserve) / (euroReserve + inputAfterFee);
            exchangeRate = (outputAmount * 10**18) / inputAmountWithDecimals;
        }
        
        fee = feeAmount;
        return (outputAmount, fee, exchangeRate);
    }
    
    // ============================================
    // Liquidity Management
    // ============================================
    
    /**
     * @dev Add liquidity to the pool
     * @param goldAmount Amount of GOLD to add
     * @param euroAmount Amount of EUR to add (in cents)
     */
    function addLiquidity(uint256 goldAmount, uint256 euroAmount) 
        external 
        onlyRole(LIQUIDITY_PROVIDER) 
        nonReentrant 
        whenNotPaused 
    {
        require(goldAmount > 0 && euroAmount > 0, "CoopDEX: Amounts must be > 0");
        
        // Calculate shares based on existing pool ratio
        uint256 shares;
        if (totalShares == 0) {
            // Initial liquidity: shares = sqrt(goldAmount * euroAmount)
            shares = _sqrt(goldAmount * euroAmount);
        } else {
            uint256 sharesByGold = (goldAmount * totalShares) / goldReserve;
            uint256 sharesByEuro = (euroAmount * totalShares) / euroReserve;
            shares = sharesByGold < sharesByEuro ? sharesByGold : sharesByEuro;
        }
        
        require(shares > 0, "CoopDEX: Shares too small");
        
        // Transfer GOLD from provider
        require(goldToken.transferFrom(msg.sender, address(this), goldAmount), "CoopDEX: GOLD transfer failed");
        
        // Transfer EUR via banking adapter
        bankingAdapter.fiatToGold(msg.sender, euroAmount);
        
        // Update reserves and shares
        goldReserve += goldAmount;
        euroReserve += euroAmount;
        liquidityShares[msg.sender] += shares;
        totalShares += shares;
        
        emit LiquidityAdded(msg.sender, goldAmount, euroAmount, shares);
        emit ReservesUpdated(goldReserve, euroReserve);
    }
    
    /**
     * @dev Remove liquidity from the pool
     * @param shares Amount of shares to burn
     * @param minGoldOut Minimum GOLD expected
     * @param minEuroOut Minimum EUR expected
     */
    function removeLiquidity(uint256 shares, uint256 minGoldOut, uint256 minEuroOut) 
        external 
        onlyRole(LIQUIDITY_PROVIDER) 
        nonReentrant 
        whenNotPaused 
    {
        require(shares > 0 && shares <= liquidityShares[msg.sender], "CoopDEX: Invalid shares");
        
        uint256 goldOut = (shares * goldReserve) / totalShares;
        uint256 euroOut = (shares * euroReserve) / totalShares;
        
        require(goldOut >= minGoldOut, "CoopDEX: Gold slippage too high");
        require(euroOut >= minEuroOut, "CoopDEX: Euro slippage too high");
        
        // Update reserves and shares
        goldReserve -= goldOut;
        euroReserve -= euroOut;
        liquidityShares[msg.sender] -= shares;
        totalShares -= shares;
        
        // Transfer GOLD to provider
        require(goldToken.transfer(msg.sender, goldOut), "CoopDEX: GOLD transfer failed");
        
        // Transfer EUR via banking adapter
        bankingAdapter.goldToFiat(msg.sender, euroOut);
        
        emit LiquidityRemoved(msg.sender, goldOut, euroOut, shares);
        emit ReservesUpdated(goldReserve, euroReserve);
    }
    
    /**
     * @dev Get liquidity provider's share percentage
     * @param provider Address of liquidity provider
     * @return sharePercentage Percentage of pool (in basis points)
     */
    function getProviderShare(address provider) external view returns (uint256) {
        if (totalShares == 0) return 0;
        return (liquidityShares[provider] * 10000) / totalShares;
    }
    
    // ============================================
    // Price Oracle
    // ============================================
    
    /**
     * @dev Update gold price from oracle (Chainlink or similar)
     * @param newPrice New gold price in EUR per GOLD (18 decimals)
     */
    function updatePrice(uint256 newPrice) external onlyRole(ORACLE_ROLE) {
        require(newPrice > 0, "CoopDEX: Invalid price");
        cachedGoldPrice = newPrice;
        lastPriceUpdate = block.timestamp;
        emit PriceUpdated(newPrice, block.timestamp);
    }
    
    /**
     * @dev Get current gold price (from oracle with fallback to pool price)
     * @return goldPrice Price in EUR per GOLD (18 decimals)
     */
    function getGoldPrice() public view returns (uint256) {
        // Use cached oracle price if fresh
        if (block.timestamp - lastPriceUpdate <= PRICE_UPDATE_THRESHOLD && cachedGoldPrice > 0) {
            return cachedGoldPrice;
        }
        
        // Fallback to pool price
        if (goldReserve > 0 && euroReserve > 0) {
            return (euroReserve * 10**18) / goldReserve;
        }
        
        return 10**18; // Default 1:1
    }
    
    /**
     * @dev Get exchange rate with fees included
     * @param goldToEuro true for GOLD->EUR rate, false for EUR->GOLD rate
     * @return rate Exchange rate (output/input, 18 decimals)
     */
    function getExchangeRate(bool goldToEuro) external view returns (uint256) {
        if (goldReserve == 0 || euroReserve == 0) return 0;
        
        if (goldToEuro) {
            // How much EUR for 1 GOLD (after fees)
            uint256 afterFee = (10**18 * (10000 - feeBps)) / 10000;
            return (afterFee * euroReserve) / (goldReserve + afterFee);
        } else {
            // How much GOLD for 1 EUR (after fees)
            uint256 afterFee = (10**18 * (10000 - feeBps)) / 10000;
            return (afterFee * goldReserve) / (euroReserve + afterFee);
        }
    }
    
    // ============================================
    // Internal Functions
    // ============================================
    
    function _updateVolume(uint256 goldAmount, uint256 euroAmount) internal {
        uint256 today = block.timestamp / 1 days;
        if (dailyVolume[today].date != today) {
            dailyVolume[today] = DailyVolume(today, 0, 0);
        }
        
        dailyVolume[today].volumeGold += goldAmount;
        dailyVolume[today].volumeEuro += euroAmount;
        
        totalVolumeGold += goldAmount;
        totalVolumeEuro += euroAmount;
    }
    
    function _sqrt(uint256 y) internal pure returns (uint256 z) {
        if (y > 3) {
            z = y;
            uint256 x = y / 2 + 1;
            while (x < z) {
                z = x;
                x = (y / x + x) / 2;
            }
        } else if (y != 0) {
            z = 1;
        }
    }
    
    // ============================================
    // Admin Functions
    // ============================================
    
    function setFeeBps(uint256 newFeeBps) external onlyRole(ADMIN_ROLE) {
        require(newFeeBps >= MIN_FEE_BPS && newFeeBps <= MAX_FEE_BPS, "CoopDEX: Fee out of range");
        feeBps = newFeeBps;
        emit FeesUpdated(newFeeBps);
    }
    
    function setMaxSwapAmount(uint256 newMax) external onlyRole(ADMIN_ROLE) {
        require(newMax >= minSwapAmount, "CoopDEX: Max must be > min");
        maxSwapAmount = newMax;
        emit MaxSwapAmountUpdated(newMax);
    }
    
    function setMinSwapAmount(uint256 newMin) external onlyRole(ADMIN_ROLE) {
        require(newMin > 0 && newMin <= maxSwapAmount, "CoopDEX: Invalid min amount");
        minSwapAmount = newMin;
        emit MinSwapAmountUpdated(newMin);
    }
    
    function setBankingAdapter(address newAdapter) external onlyRole(ADMIN_ROLE) {
        require(newAdapter != address(0), "CoopDEX: Adapter cannot be zero");
        bankingAdapter = IBankingAdapter(newAdapter);
        emit BankingAdapterUpdated(newAdapter);
    }
    
    /**
     * @dev Emergency withdraw (admin only, paused state)
     */
    function emergencyWithdraw(address token, address to, uint256 amount) 
        external 
        onlyRole(ADMIN_ROLE) 
        whenPaused 
    {
        require(to != address(0), "CoopDEX: Cannot withdraw to zero");
        if (token == address(0)) {
            payable(to).transfer(amount);
        } else {
            IERC20(token).transfer(to, amount);
        }
    }
    
    function pause() external onlyRole(ADMIN_ROLE) {
        _pause();
    }
    
    function unpause() external onlyRole(ADMIN_ROLE) {
        _unpause();
    }
    
    // ============================================
    // View Functions
    // ============================================
    
    function getReserves() external view returns (uint256 gold, uint256 euro) {
        return (goldReserve, euroReserve);
    }
    
    function getLiquidity(address provider) external view returns (uint256 shares, uint256 goldValue, uint256 euroValue) {
        shares = liquidityShares[provider];
        if (totalShares > 0 && shares > 0) {
            goldValue = (shares * goldReserve) / totalShares;
            euroValue = (shares * euroReserve) / totalShares;
        }
        return (shares, goldValue, euroValue);
    }
    
    function getDailyVolume(uint256 date) external view returns (uint256 volumeGold, uint256 volumeEuro) {
        return (dailyVolume[date].volumeGold, dailyVolume[date].volumeEuro);
    }
    
    function getTotalVolume() external view returns (uint256 gold, uint256 euro) {
        return (totalVolumeGold, totalVolumeEuro);
    }
    
    function getPoolStats() external view returns (uint256 gold, uint256 euro, uint256 shares, uint256 fee, uint256 price) {
        return (goldReserve, euroReserve, totalShares, feeBps, getGoldPrice());
    }
}

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
}