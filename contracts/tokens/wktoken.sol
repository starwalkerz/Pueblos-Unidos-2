// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title WKToken
 * @notice Work Token - earned per hour of cooperative labor
 * @dev Minted by admin (village cooperative), burned on conversion
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * Work sets you up for ownership
 */
contract WKToken is ERC20, AccessControl {
    
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    bytes32 public constant BURNER_ROLE = keccak256("BURNER_ROLE");
    bytes32 public constant SKILL_MANAGER_ROLE = keccak256("SKILL_MANAGER_ROLE");
    
    // Skill levels and their hourly rates (WKT per hour)
    uint256 public constant UNSKILLED_RATE = 100;      // 100 WKT/hour
    uint256 public constant SKILLED_RATE = 200;        // 200 WKT/hour
    uint256 public constant EXPERT_RATE = 300;         // 300 WKT/hour
    uint256 public constant MANAGEMENT_RATE = 250;     // 250 WKT/hour
    
    enum SkillLevel { Unskilled, Skilled, Expert, Management }
    
    mapping(address => SkillLevel) public skillLevel;
    mapping(address => uint256) public hoursWorked;
    mapping(address => uint256) public totalWKTIssued;
    mapping(address => uint256) public lastPayoutBlock;
    
    event WorkTokenIssued(address indexed worker, uint256 amount, SkillLevel level, uint256 hours);
    event SkillLevelUpdated(address indexed worker, SkillLevel oldLevel, SkillLevel newLevel);
    event WorkTokensBurned(address indexed from, uint256 amount, string reason);
    
    constructor() ERC20("Pueblos Unidos Work Token", "WKT") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(MINTER_ROLE, msg.sender);
        _grantRole(BURNER_ROLE, msg.sender);
        _grantRole(SKILL_MANAGER_ROLE, msg.sender);
    }
    
    /**
     * @dev Issue work tokens for completed labor
     * @param worker Address receiving tokens
     * @param hours Number of hours worked
     * @param level Skill level for this work session
     */
    function issueWorkTokens(address worker, uint256 hours, SkillLevel level) external onlyRole(MINTER_ROLE) {
        require(worker != address(0), "WKToken: Cannot issue to zero address");
        require(hours > 0 && hours <= 24, "WKToken: Hours must be between 1 and 24");
        
        uint256 rate;
        if (level == SkillLevel.Unskilled) rate = UNSKILLED_RATE;
        else if (level == SkillLevel.Skilled) rate = SKILLED_RATE;
        else if (level == SkillLevel.Expert) rate = EXPERT_RATE;
        else rate = MANAGEMENT_RATE;
        
        uint256 amount = hours * rate;
        
        _mint(worker, amount);
        hoursWorked[worker] += hours;
        totalWKTIssued[worker] += amount;
        lastPayoutBlock[worker] = block.number;
        
        emit WorkTokenIssued(worker, amount, level, hours);
    }
    
    /**
     * @dev Batch issue work tokens to multiple workers (gas efficient)
     * @param workers Array of worker addresses
     * @param hours Array of hours worked
     * @param levels Array of skill levels
     */
    function batchIssueWorkTokens(address[] calldata workers, uint256[] calldata hours, SkillLevel[] calldata levels) 
        external onlyRole(MINTER_ROLE) 
    {
        require(workers.length == hours.length && hours.length == levels.length, "WKToken: Array length mismatch");
        
        for (uint256 i = 0; i < workers.length; i++) {
            uint256 rate;
            if (levels[i] == SkillLevel.Unskilled) rate = UNSKILLED_RATE;
            else if (levels[i] == SkillLevel.Skilled) rate = SKILLED_RATE;
            else if (levels[i] == SkillLevel.Expert) rate = EXPERT_RATE;
            else rate = MANAGEMENT_RATE;
            
            uint256 amount = hours[i] * rate;
            _mint(workers[i], amount);
            hoursWorked[workers[i]] += hours[i];
            totalWKTIssued[workers[i]] += amount;
            lastPayoutBlock[workers[i]] = block.number;
            
            emit WorkTokenIssued(workers[i], amount, levels[i], hours[i]);
        }
    }
    
    /**
     * @dev Update a worker's skill level (admin only)
     * @param worker Address to update
     * @param newLevel New skill level
     */
    function setSkillLevel(address worker, SkillLevel newLevel) external onlyRole(SKILL_MANAGER_ROLE) {
        require(worker != address(0), "WKToken: Cannot set level for zero address");
        SkillLevel oldLevel = skillLevel[worker];
        skillLevel[worker] = newLevel;
        emit SkillLevelUpdated(worker, oldLevel, newLevel);
    }
    
    /**
     * @dev Burn work tokens (e.g., when converting to equity)
     * @param from Address burning tokens
     * @param amount Amount to burn
     * @param reason Reason for burning (for event logging)
     */
    function burnForConversion(address from, uint256 amount, string calldata reason) external onlyRole(BURNER_ROLE) {
        require(from != address(0), "WKToken: Cannot burn from zero address");
        require(amount > 0, "WKToken: Amount must be > 0");
        require(balanceOf(from) >= amount, "WKToken: Insufficient balance");
        
        _burn(from, amount);
        emit WorkTokensBurned(from, amount, reason);
    }
    
    /**
     * @dev Get the hourly rate for a given skill level
     * @param level Skill level enum
     * @return Rate in WKT per hour
     */
    function getRateForSkill(SkillLevel level) external pure returns (uint256) {
        if (level == SkillLevel.Unskilled) return UNSKILLED_RATE;
        if (level == SkillLevel.Skilled) return SKILLED_RATE;
        if (level == SkillLevel.Expert) return EXPERT_RATE;
        return MANAGEMENT_RATE;
    }
    
    /**
     * @dev Get total hours worked by a worker
     * @param worker Address to query
     * @return Total hours worked
     */
    function getHoursWorked(address worker) external view returns (uint256) {
        return hoursWorked[worker];
    }
}