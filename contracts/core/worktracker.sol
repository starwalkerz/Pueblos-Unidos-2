// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "../tokens/WKToken.sol";

/**
 * @title WorkTracker
 * @notice Tracks work shifts for WKT (Work Token) issuance
 * @dev Manages shift clock-in/out, verification, and batch processing
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * Work sets you up for ownership
 */
contract WorkTracker is AccessControl, ReentrancyGuard, Pausable {
    
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant VERIFIER_ROLE = keccak256("VERIFIER_ROLE");
    bytes32 public constant COOP_MANAGER = keccak256("COOP_MANAGER");
    
    WKToken public wktToken;
    
    // Skill levels (matching WKToken)
    enum SkillLevel { Unskilled, Skilled, Expert, Management }
    
    struct Shift {
        uint256 shiftId;
        address worker;
        uint256 startTime;
        uint256 endTime;
        SkillLevel skillLevel;
        uint256 coopId;           // Which cooperative (greenhouse, solar, etc.)
        bool verified;
        bool paid;
        uint256 wktAmount;
        string notes;
    }
    
    struct Cooperative {
        uint256 coopId;
        string name;
        address manager;
        bool active;
        uint256 totalShifts;
        uint256 totalWKTIssued;
    }
    
    mapping(uint256 => Shift) public shifts;
    mapping(address => uint256[]) public workerShifts;
    mapping(uint256 => uint256[]) public coopShifts;
    mapping(uint256 => Cooperative) public cooperatives;
    
    uint256 public nextShiftId;
    uint256 public nextCoopId;
    uint256 public totalShifts;
    uint256 public totalWKTIssued;
    
    // Shift constraints
    uint256 public constant MIN_SHIFT_DURATION = 1 hours;      // Minimum 1 hour
    uint256 public constant MAX_SHIFT_DURATION = 12 hours;    // Maximum 12 hours
    uint256 public constant MAX_SHIFT_PER_DAY = 16 hours;     // Maximum per worker per day
    uint256 public constant VERIFICATION_WINDOW = 7 days;     // Shifts must be verified within 7 days
    
    // Rate multipliers (in basis points, 10000 = 100%)
    uint256 public overtimeMultiplier = 15000;  // 1.5x for hours > 8/day
    uint256 public nightShiftMultiplier = 12500; // 1.25x for 22:00-06:00
    uint256 public holidayMultiplier = 20000;    // 2.0x for holidays
    
    mapping(address => uint256) public workerLastShiftEnd;
    mapping(address => uint256) public workerShiftsToday;
    mapping(uint256 => bool) public isHoliday;
    
    event ShiftStarted(uint256 indexed shiftId, address indexed worker, uint256 startTime, SkillLevel skillLevel, uint256 coopId);
    event ShiftEnded(uint256 indexed shiftId, address indexed worker, uint256 endTime, uint256 duration, uint256 wktAmount);
    event ShiftVerified(uint256 indexed shiftId, address indexed verifier);
    event ShiftPaid(uint256 indexed shiftId, uint256 wktAmount);
    event CooperativeCreated(uint256 indexed coopId, string name, address manager);
    event CooperativeUpdated(uint256 indexed coopId, string name, address manager, bool active);
    event HolidaySet(uint256 indexed timestamp, bool isHoliday);
    event OvertimeMultiplierUpdated(uint256 newMultiplier);
    
    constructor(address _wktToken) {
        require(_wktToken != address(0), "WorkTracker: WKT token cannot be zero");
        wktToken = WKToken(_wktToken);
        
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        _grantRole(VERIFIER_ROLE, msg.sender);
        _grantRole(COOP_MANAGER, msg.sender);
        
        nextShiftId = 1;
        nextCoopId = 1;
    }
    
    /**
     * @dev Create a new cooperative
     * @param name Name of the cooperative
     * @param manager Address of the cooperative manager
     * @return coopId New cooperative ID
     */
    function createCooperative(string calldata name, address manager) 
        external 
        onlyRole(COOP_MANAGER) 
        returns (uint256 coopId) 
    {
        require(bytes(name).length > 0, "WorkTracker: Name required");
        require(manager != address(0), "WorkTracker: Manager cannot be zero");
        
        coopId = nextCoopId;
        
        cooperatives[coopId] = Cooperative({
            coopId: coopId,
            name: name,
            manager: manager,
            active: true,
            totalShifts: 0,
            totalWKTIssued: 0
        });
        
        nextCoopId++;
        
        emit CooperativeCreated(coopId, name, manager);
        return coopId;
    }
    
    /**
     * @dev Update cooperative details
     * @param coopId Cooperative ID
     * @param name New name
     * @param manager New manager address
     * @param active Whether cooperative is active
     */
    function updateCooperative(uint256 coopId, string calldata name, address manager, bool active) 
        external 
        onlyRole(COOP_MANAGER) 
    {
        require(cooperatives[coopId].coopId != 0, "WorkTracker: Cooperative not found");
        require(bytes(name).length > 0, "WorkTracker: Name required");
        require(manager != address(0), "WorkTracker: Manager cannot be zero");
        
        cooperatives[coopId].name = name;
        cooperatives[coopId].manager = manager;
        cooperatives[coopId].active = active;
        
        emit CooperativeUpdated(coopId, name, manager, active);
    }
    
    /**
     * @dev Worker starts a shift (clock in)
     * @param skillLevel Skill level for this shift
     * @param coopId Cooperative ID
     * @param notes Optional notes about the work
     * @return shiftId New shift ID
     */
    function startShift(SkillLevel skillLevel, uint256 coopId, string calldata notes) 
        external 
        nonReentrant 
        whenNotPaused 
        returns (uint256 shiftId) 
    {
        require(cooperatives[coopId].active, "WorkTracker: Cooperative not active");
        require(workerLastShiftEnd[msg.sender] <= block.timestamp, "WorkTracker: Already in a shift");
        
        shiftId = nextShiftId;
        
        shifts[shiftId] = Shift({
            shiftId: shiftId,
            worker: msg.sender,
            startTime: block.timestamp,
            endTime: 0,
            skillLevel: skillLevel,
            coopId: coopId,
            verified: false,
            paid: false,
            wktAmount: 0,
            notes: notes
        });
        
        workerShifts[msg.sender].push(shiftId);
        coopShifts[coopId].push(shiftId);
        workerLastShiftEnd[msg.sender] = block.timestamp + MAX_SHIFT_DURATION; // Reserve time
        
        nextShiftId++;
        totalShifts++;
        cooperatives[coopId].totalShifts++;
        
        emit ShiftStarted(shiftId, msg.sender, block.timestamp, skillLevel, coopId);
        return shiftId;
    }
    
    /**
     * @dev Worker ends a shift (clock out)
     * @param shiftId Shift ID to end
     * @return wktAmount Amount of WKT earned
     */
    function endShift(uint256 shiftId) 
        external 
        nonReentrant 
        whenNotPaused 
        returns (uint256 wktAmount) 
    {
        Shift storage shift = shifts[shiftId];
        require(shift.worker == msg.sender, "WorkTracker: Not your shift");
        require(shift.endTime == 0, "WorkTracker: Shift already ended");
        require(!shift.paid, "WorkTracker: Shift already paid");
        
        uint256 endTime = block.timestamp;
        uint256 duration = endTime - shift.startTime;
        
        require(duration >= MIN_SHIFT_DURATION, "WorkTracker: Shift too short (min 1 hour)");
        require(duration <= MAX_SHIFT_DURATION, "WorkTracker: Shift too long (max 12 hours)");
        
        // Check daily limit
        uint256 todayShifts = workerShiftsToday[msg.sender];
        require(todayShifts + duration <= MAX_SHIFT_PER_DAY, "WorkTracker: Exceeds daily limit");
        
        shift.endTime = endTime;
        
        // Calculate WKT with multipliers
        wktAmount = _calculateWKT(shift.startTime, endTime, shift.skillLevel);
        shift.wktAmount = wktAmount;
        
        workerShiftsToday[msg.sender] = todayShifts + duration;
        workerLastShiftEnd[msg.sender] = endTime;
        
        emit ShiftEnded(shiftId, msg.sender, endTime, duration, wktAmount);
        return wktAmount;
    }
    
    /**
     * @dev Verify a shift (admin/verifier) - required before payment
     * @param shiftId Shift ID to verify
     */
    function verifyShift(uint256 shiftId) 
        external 
        onlyRole(VERIFIER_ROLE) 
        nonReentrant 
    {
        Shift storage shift = shifts[shiftId];
        require(shift.endTime > 0, "WorkTracker: Shift not ended");
        require(!shift.verified, "WorkTracker: Shift already verified");
        require(block.timestamp <= shift.endTime + VERIFICATION_WINDOW, "WorkTracker: Verification window expired");
        
        shift.verified = true;
        
        emit ShiftVerified(shiftId, msg.sender);
    }
    
    /**
     * @dev Batch verify multiple shifts (gas efficient)
     * @param shiftIds Array of shift IDs to verify
     */
    function batchVerifyShifts(uint256[] calldata shiftIds) 
        external 
        onlyRole(VERIFIER_ROLE) 
        nonReentrant 
    {
        for (uint256 i = 0; i < shiftIds.length; i++) {
            Shift storage shift = shifts[shiftIds[i]];
            if (shift.endTime > 0 && !shift.verified && block.timestamp <= shift.endTime + VERIFICATION_WINDOW) {
                shift.verified = true;
                emit ShiftVerified(shiftIds[i], msg.sender);
            }
        }
    }
    
    /**
     * @dev Pay a verified shift (issue WKT tokens)
     * @param shiftId Shift ID to pay
     */
    function payShift(uint256 shiftId) 
        external 
        onlyRole(ADMIN_ROLE) 
        nonReentrant 
    {
        Shift storage shift = shifts[shiftId];
        require(shift.verified, "WorkTracker: Shift not verified");
        require(!shift.paid, "WorkTracker: Shift already paid");
        require(shift.wktAmount > 0, "WorkTracker: No WKT to pay");
        
        shift.paid = true;
        
        // Issue WKT tokens to worker
        wktToken.issueWorkTokens(shift.worker, shift.wktAmount / _getBaseRate(shift.skillLevel), shift.skillLevel);
        
        totalWKTIssued += shift.wktAmount;
        cooperatives[shift.coopId].totalWKTIssued += shift.wktAmount;
        
        emit ShiftPaid(shiftId, shift.wktAmount);
    }
    
    /**
     * @dev Batch pay multiple shifts
     * @param shiftIds Array of shift IDs to pay
     */
    function batchPayShifts(uint256[] calldata shiftIds) 
        external 
        onlyRole(ADMIN_ROLE) 
        nonReentrant 
    {
        for (uint256 i = 0; i < shiftIds.length; i++) {
            Shift storage shift = shifts[shiftIds[i]];
            if (shift.verified && !shift.paid && shift.wktAmount > 0) {
                shift.paid = true;
                wktToken.issueWorkTokens(shift.worker, shift.wktAmount / _getBaseRate(shift.skillLevel), shift.skillLevel);
                totalWKTIssued += shift.wktAmount;
                cooperatives[shift.coopId].totalWKTIssued += shift.wktAmount;
                emit ShiftPaid(shiftIds[i], shift.wktAmount);
            }
        }
    }
    
    /**
     * @dev Internal function to calculate WKT amount with multipliers
     * @param startTime Shift start timestamp
     * @param endTime Shift end timestamp
     * @param skillLevel Worker's skill level
     * @return Total WKT amount
     */
    function _calculateWKT(uint256 startTime, uint256 endTime, SkillLevel skillLevel) 
        internal 
        view 
        returns (uint256) 
    {
        uint256 duration = endTime - startTime;
        uint256 baseRate = _getBaseRate(skillLevel);
        uint256 totalWKT = duration * baseRate;
        
        // Apply overtime multiplier (after 8 hours in a day)
        // Simplified: assumes shift is contiguous; in production, track daily hours more precisely
        uint256 dailyHours = workerShiftsToday[msg.sender] + duration;
        if (dailyHours > 8 hours) {
            uint256 overtimeHours = dailyHours - 8 hours;
            uint256 overtimeWKT = overtimeHours * baseRate * (overtimeMultiplier - 10000) / 10000;
            totalWKT += overtimeWKT;
        }
        
        // Apply night shift multiplier (22:00 to 06:00)
        uint256 nightHours = _getNightShiftHours(startTime, endTime);
        if (nightHours > 0) {
            uint256 nightWKT = nightHours * baseRate * (nightShiftMultiplier - 10000) / 10000;
            totalWKT += nightWKT;
        }
        
        // Apply holiday multiplier
        if (isHoliday[_getDayTimestamp(startTime)] || isHoliday[_getDayTimestamp(endTime)]) {
            totalWKT = totalWKT * holidayMultiplier / 10000;
        }
        
        return totalWKT;
    }
    
    /**
     * @dev Get base hourly rate for a skill level
     * @param skillLevel Skill level enum
     * @return Rate in WKT per hour
     */
    function _getBaseRate(SkillLevel skillLevel) internal pure returns (uint256) {
        if (skillLevel == SkillLevel.Unskilled) return 100;
        if (skillLevel == SkillLevel.Skilled) return 200;
        if (skillLevel == SkillLevel.Expert) return 300;
        return 250; // Management
    }
    
    /**
     * @dev Calculate night shift hours between 22:00 and 06:00
     * @param startTime Shift start timestamp
     * @param endTime Shift end timestamp
     * @return Night shift hours in seconds
     */
    function _getNightShiftHours(uint256 startTime, uint256 endTime) internal pure returns (uint256) {
        // Simplified: assumes night hours are 22:00 to 06:00 UTC
        // In production, use more sophisticated timezone-aware logic
        uint256 startDay = startTime / 1 days;
        uint256 endDay = endTime / 1 days;
        
        uint256 nightStart = startDay * 1 days + 22 hours;
        uint256 nightEnd = (startDay + 1) * 1 days + 6 hours;
        
        uint256 nightHours = 0;
        
        if (startTime < nightStart) {
            nightHours += nightStart - startTime;
        }
        if (endTime > nightEnd) {
            nightHours += endTime - nightEnd;
        }
        
        return nightHours;
    }
    
    /**
     * @dev Get day timestamp (midnight UTC)
     * @param timestamp Any timestamp
     * @return Timestamp at midnight of that day
     */
    function _getDayTimestamp(uint256 timestamp) internal pure returns (uint256) {
        return (timestamp / 1 days) * 1 days;
    }
    
    /**
     * @dev Get shift details
     * @param shiftId Shift ID
     * @return Shift struct
     */
    function getShift(uint256 shiftId) external view returns (Shift memory) {
        return shifts[shiftId];
    }
    
    /**
     * @dev Get all shifts for a worker
     * @param worker Address of the worker
     * @return Array of shift IDs
     */
    function getWorkerShifts(address worker) external view returns (uint256[] memory) {
        return workerShifts[worker];
    }
    
    /**
     * @dev Get unverified shifts for a worker
     * @param worker Address of the worker
     * @return Array of unverified shift IDs
     */
    function getUnverifiedShifts(address worker) external view returns (uint256[] memory) {
        uint256[] memory allShifts = workerShifts[worker];
        uint256 unverifiedCount = 0;
        
        for (uint256 i = 0; i < allShifts.length; i++) {
            if (!shifts[allShifts[i]].verified && shifts[allShifts[i]].endTime > 0) {
                unverifiedCount++;
            }
        }
        
        uint256[] memory unverifiedShifts = new uint256[](unverifiedCount);
        uint256 index = 0;
        for (uint256 i = 0; i < allShifts.length; i++) {
            if (!shifts[allShifts[i]].verified && shifts[allShifts[i]].endTime > 0) {
                unverifiedShifts[index] = allShifts[i];
                index++;
            }
        }
        
        return unverifiedShifts;
    }
    
    /**
     * @dev Set holiday for a specific day
     * @param timestamp Day timestamp (midnight)
     * @param isHolidayBool Whether it's a holiday
     */
    function setHoliday(uint256 timestamp, bool isHolidayBool) external onlyRole(ADMIN_ROLE) {
        isHoliday[timestamp] = isHolidayBool;
        emit HolidaySet(timestamp, isHolidayBool);
    }
    
    /**
     * @dev Set overtime multiplier
     * @param newMultiplier New multiplier in basis points (10000 = 100%)
     */
    function setOvertimeMultiplier(uint256 newMultiplier) external onlyRole(ADMIN_ROLE) {
        require(newMultiplier >= 10000 && newMultiplier <= 30000, "WorkTracker: Multiplier out of range");
        overtimeMultiplier = newMultiplier;
        emit OvertimeMultiplierUpdated(newMultiplier);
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
}