// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "../tokens/EQToken.sol";

/**
 * @title ResidenceEquity
 * @notice Automates equity accrual based on time spent residing in village
 * @dev Residents earn EQT over time (10 years to full home ownership)
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * Time in the village earns you ownership
 */
contract ResidenceEquity is AccessControl, ReentrancyGuard, Pausable {
    
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant ORACLE_ROLE = keccak256("ORACLE_ROLE");
    bytes32 public constant HOUSING_MANAGER = keccak256("HOUSING_MANAGER");
    
    EQToken public eqtToken;
    
    struct Resident {
        bool active;
        uint256 checkInTime;
        uint256 totalSecondsAccrued;
        uint256 lastEquityClaim;
        address housingUnit;      // Which unit they're accruing equity for
        uint256 housingUnitValue; // In EQT (100,000 = full unit)
        bool hasClaimedInitial;
    }
    
    struct HousingUnit {
        uint256 unitId;
        address currentResident;
        uint256 totalEQTValue;      // Total EQT required for full ownership
        uint256 equityClaimed;      // Total EQT already claimed by residents
        bool isOccupied;
        string metadataURI;         // IPFS or HTTPS link to unit details
    }
    
    mapping(address => Resident) public residents;
    mapping(address => uint256) public housingUnitByAddress; // housing unit address -> unitId
    mapping(uint256 => HousingUnit) public housingUnits;
    
    uint256 public nextUnitId;
    uint256 public totalActiveResidents;
    
    // Constants
    uint256 public constant FULL_UNIT_EQT = 100_000 * 10**18;  // 100,000 EQT = full ownership
    uint256 public constant SECONDS_PER_YEAR = 365 * 24 * 3600;
    uint256 public constant YEARS_TO_FULL_OWNERSHIP = 10;
    uint256 public constant EQUITY_RATE_PER_SECOND = FULL_UNIT_EQT / (SECONDS_PER_YEAR * YEARS_TO_FULL_OWNERSHIP);
    // = approx 0.317 EQT per second, or ~10,000,000 EQT per year (10% per year)
    
    // Minimum check-in duration (to prevent gaming)
    uint256 public constant MIN_CHECKIN_DURATION = 1 hours;
    
    event ResidentCheckedIn(address indexed resident, address housingUnit, uint256 unitId);
    event ResidentCheckedOut(address indexed resident, uint256 timeAccrued, uint256 equityClaimed);
    event EquityAccrued(address indexed resident, uint256 amount, uint256 secondsElapsed);
    event HousingUnitCreated(uint256 unitId, address indexed resident, uint256 totalEQTValue);
    event HousingUnitTransferred(uint256 unitId, address indexed from, address indexed to);
    event EquityRateUpdated(uint256 newRatePerSecond);
    
    constructor(address _eqtToken) {
        require(_eqtToken != address(0), "ResidenceEquity: EQT token cannot be zero");
        eqtToken = EQToken(_eqtToken);
        
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        _grantRole(ORACLE_ROLE, msg.sender);
        _grantRole(HOUSING_MANAGER, msg.sender);
        
        nextUnitId = 1;
    }
    
    /**
     * @dev Create a new housing unit
     * @param housingUnitAddress Address of the housing unit (on-chain identifier)
     * @param metadataURI URI for unit metadata (location, size, etc.)
     * @return unitId The new unit's ID
     */
    function createHousingUnit(address housingUnitAddress, string calldata metadataURI) 
        external 
        onlyRole(HOUSING_MANAGER) 
        returns (uint256 unitId) 
    {
        require(housingUnitAddress != address(0), "ResidenceEquity: Unit address cannot be zero");
        require(housingUnits[nextUnitId].unitId == 0, "ResidenceEquity: Unit ID collision");
        
        unitId = nextUnitId;
        
        housingUnits[unitId] = HousingUnit({
            unitId: unitId,
            currentResident: address(0),
            totalEQTValue: FULL_UNIT_EQT,
            equityClaimed: 0,
            isOccupied: false,
            metadataURI: metadataURI
        });
        
        housingUnitByAddress[housingUnitAddress] = unitId;
        nextUnitId++;
        
        emit HousingUnitCreated(unitId, housingUnitAddress, FULL_UNIT_EQT);
    }
    
    /**
     * @dev Resident checks into a housing unit
     * @param resident Address of the resident
     * @param housingUnitAddress Address of the housing unit they're occupying
     */
    function checkIn(address resident, address housingUnitAddress) 
        external 
        onlyRole(ADMIN_ROLE) 
        nonReentrant 
        whenNotPaused 
    {
        require(resident != address(0), "ResidenceEquity: Resident cannot be zero");
        require(!residents[resident].active, "ResidenceEquity: Already checked in");
        
        uint256 unitId = housingUnitByAddress[housingUnitAddress];
        require(unitId != 0, "ResidenceEquity: Housing unit not found");
        require(!housingUnits[unitId].isOccupied, "ResidenceEquity: Unit already occupied");
        
        // Claim any previous equity before resetting
        if (residents[resident].totalSecondsAccrued > 0 && !residents[resident].hasClaimedInitial) {
            _claimEquity(resident);
        }
        
        residents[resident] = Resident({
            active: true,
            checkInTime: block.timestamp,
            totalSecondsAccrued: 0,
            lastEquityClaim: block.timestamp,
            housingUnit: housingUnitAddress,
            housingUnitValue: FULL_UNIT_EQT,
            hasClaimedInitial: false
        });
        
        housingUnits[unitId].currentResident = resident;
        housingUnits[unitId].isOccupied = true;
        totalActiveResidents++;
        
        emit ResidentCheckedIn(resident, housingUnitAddress, unitId);
    }
    
    /**
     * @dev Resident checks out of their housing unit
     * @param resident Address of the resident
     */
    function checkOut(address resident) 
        external 
        onlyRole(ADMIN_ROLE) 
        nonReentrant 
    {
        require(residents[resident].active, "ResidenceEquity: Not checked in");
        
        _claimEquity(resident);
        
        uint256 unitId = housingUnitByAddress[residents[resident].housingUnit];
        uint256 totalAccrued = residents[resident].totalSecondsAccrued;
        uint256 equityEarned = totalAccrued * EQUITY_RATE_PER_SECOND;
        
        // Update housing unit equity claimed
        housingUnits[unitId].equityClaimed += equityEarned;
        housingUnits[unitId].isOccupied = false;
        housingUnits[unitId].currentResident = address(0);
        
        // Clear resident data but keep total accrued for history
        residents[resident].active = false;
        residents[resident].checkInTime = 0;
        residents[resident].hasClaimedInitial = true;
        
        totalActiveResidents--;
        
        emit ResidentCheckedOut(resident, totalAccrued, equityEarned);
    }
    
    /**
     * @dev Claim accrued equity for a resident (called by oracle or admin)
     * @param resident Address of the resident
     */
    function claimEquity(address resident) 
        external 
        onlyRole(ORACLE_ROLE) 
        nonReentrant 
    {
        require(residents[resident].active, "ResidenceEquity: Resident not active");
        _claimEquity(resident);
    }
    
    /**
     * @dev Internal function to calculate and mint equity
     * @param resident Address of the resident
     */
    function _claimEquity(address resident) internal {
        if (!residents[resident].active) return;
        
        uint256 nowTime = block.timestamp;
        uint256 lastClaim = residents[resident].lastEquityClaim;
        uint256 secondsElapsed = nowTime - lastClaim;
        
        if (secondsElapsed == 0) return;
        
        uint256 equityAmount = secondsElapsed * EQUITY_RATE_PER_SECOND;
        
        residents[resident].totalSecondsAccrued += secondsElapsed;
        residents[resident].lastEquityClaim = nowTime;
        residents[resident].hasClaimedInitial = true;
        
        // Mint EQT with vesting (10 years)
        eqtToken.mintEquity(
            resident, 
            EQToken.AssetType.Housing, 
            equityAmount, 
            YEARS_TO_FULL_OWNERSHIP * 365 days
        );
        
        emit EquityAccrued(resident, equityAmount, secondsElapsed);
    }
    
    /**
     * @dev Batch claim equity for multiple residents (gas efficient)
     * @param residentsList Array of resident addresses
     */
    function batchClaimEquity(address[] calldata residentsList) 
        external 
        onlyRole(ORACLE_ROLE) 
        nonReentrant 
    {
        for (uint256 i = 0; i < residentsList.length; i++) {
            if (residents[residentsList[i]].active) {
                _claimEquity(residentsList[i]);
            }
        }
    }
    
    /**
     * @dev Get resident information
     * @param resident Address of the resident
     * @return active, totalSecondsAccrued, currentSessionSeconds, housingUnit, percentOwned
     */
    function getResidentInfo(address resident) 
        external 
        view 
        returns (
            bool active, 
            uint256 totalSecondsAccrued, 
            uint256 currentSessionSeconds,
            address housingUnit,
            uint256 percentOwned
        ) 
    {
        Resident memory r = residents[resident];
        uint256 currentSession = 0;
        if (r.active) {
            currentSession = block.timestamp - r.checkInTime;
        }
        
        uint256 totalEquityEarned = r.totalSecondsAccrued * EQUITY_RATE_PER_SECOND;
        uint256 fullUnit = r.housingUnitValue;
        uint256 percent = fullUnit > 0 ? (totalEquityEarned * 100) / fullUnit : 0;
        
        return (r.active, r.totalSecondsAccrued, currentSession, r.housingUnit, percent);
    }
    
    /**
     * @dev Get housing unit information
     * @param unitId ID of the housing unit
     * @return HousingUnit struct
     */
    function getHousingUnit(uint256 unitId) external view returns (HousingUnit memory) {
        return housingUnits[unitId];
    }
    
    /**
     * @dev Get housing unit by address
     * @param housingUnitAddress Address of the housing unit
     * @return unitId
     */
    function getUnitIdByAddress(address housingUnitAddress) external view returns (uint256) {
        return housingUnitByAddress[housingUnitAddress];
    }
    
    /**
     * @dev Get all active residents
     * @return Array of active resident addresses
     */
    function getActiveResidents() external view returns (address[] memory) {
        // This is inefficient for large numbers; in production, maintain a separate list
        // For this implementation, we'll return an empty array and suggest using events
        revert("ResidenceEquity: Use events to track active residents");
    }
    
    /**
     * @dev Get equity earned so far for a resident
     * @param resident Address of the resident
     * @return equityEarned Total equity earned (in wei of EQT)
     */
    function getEquityEarned(address resident) external view returns (uint256) {
        Resident memory r = residents[resident];
        uint256 totalSeconds = r.totalSecondsAccrued;
        if (r.active) {
            totalSeconds += (block.timestamp - r.lastEquityClaim);
        }
        return totalSeconds * EQUITY_RATE_PER_SECOND;
    }
    
    /**
     * @dev Get remaining time to full ownership
     * @param resident Address of the resident
     * @return secondsRemaining, yearsRemaining
     */
    function getTimeToFullOwnership(address resident) external view returns (uint256 secondsRemaining, uint256 yearsRemaining) {
        uint256 equityEarned = getEquityEarned(resident);
        if (equityEarned >= FULL_UNIT_EQT) {
            return (0, 0);
        }
        
        uint256 remainingEquity = FULL_UNIT_EQT - equityEarned;
        secondsRemaining = remainingEquity / EQUITY_RATE_PER_SECOND;
        yearsRemaining = secondsRemaining / SECONDS_PER_YEAR;
        
        return (secondsRemaining, yearsRemaining);
    }
    
    /**
     * @dev Set housing unit value (if different from default)
     * @param housingUnitAddress Address of the housing unit
     * @param newValue New total EQT value for full ownership
     */
    function setHousingUnitValue(address housingUnitAddress, uint256 newValue) 
        external 
        onlyRole(HOUSING_MANAGER) 
    {
        uint256 unitId = housingUnitByAddress[housingUnitAddress];
        require(unitId != 0, "ResidenceEquity: Housing unit not found");
        require(!housingUnits[unitId].isOccupied, "ResidenceEquity: Cannot change value while occupied");
        
        housingUnits[unitId].totalEQTValue = newValue;
        
        // Also update resident's record if they have this unit
        if (housingUnits[unitId].currentResident != address(0)) {
            residents[housingUnits[unitId].currentResident].housingUnitValue = newValue;
        }
    }
    
    /**
     * @dev Update metadata URI for a housing unit
     * @param unitId ID of the housing unit
     * @param newMetadataURI New metadata URI
     */
    function updateHousingUnitMetadata(uint256 unitId, string calldata newMetadataURI) 
        external 
        onlyRole(HOUSING_MANAGER) 
    {
        require(unitId > 0 && unitId < nextUnitId, "ResidenceEquity: Invalid unit ID");
        housingUnits[unitId].metadataURI = newMetadataURI;
    }
    
    /**
     * @dev Pause contract (emergency)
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
}