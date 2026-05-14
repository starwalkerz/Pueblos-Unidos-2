// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/Pausable.sol";

/**
 * @title GOLDToken
 * @notice 1:1 backed by physical gold in audited vault
 * @dev Mint/burn only by vault operator (audited institution)
 * 
 * Pueblos Unidos 2 - Paradigm A+D
 * Gold-backed settlement layer for cooperative villages
 */
contract GOLDToken is ERC20, Ownable, Pausable {
    
    address public vaultOperator;
    address public goldVault; // Physical vault address (off-chain represented)
    
    uint256 public totalGoldOunces; // Total ounces backing tokens
    
    event TokensMinted(address indexed to, uint256 amount, uint256 goldOuncesAdded);
    event TokensBurned(address indexed from, uint256 amount, uint256 goldOuncesRemoved);
    event VaultAudited(uint256 timestamp, uint256 ouncesVerified, string auditReportURI);
    event VaultOperatorChanged(address indexed oldOperator, address indexed newOperator);
    
    modifier onlyVaultOperator() {
        require(msg.sender == vaultOperator, "GOLDToken: Only vault operator");
        _;
    }
    
    constructor(address _vaultOperator) ERC20("Pueblos Unidos Gold", "GOLD") {
        require(_vaultOperator != address(0), "GOLDToken: Vault operator cannot be zero");
        vaultOperator = _vaultOperator;
    }
    
    /**
     * @dev Mint new GOLD tokens backed by physical gold
     * @param to Recipient address
     * @param amount Amount of GOLD tokens to mint (18 decimals)
     * @param goldOunces Equivalent ounces of physical gold added to vault
     */
    function mint(address to, uint256 amount, uint256 goldOunces) external onlyVaultOperator whenNotPaused {
        require(amount > 0, "GOLDToken: Amount must be > 0");
        require(goldOunces > 0, "GOLDToken: Gold ounces must be > 0");
        require(to != address(0), "GOLDToken: Cannot mint to zero address");
        
        _mint(to, amount);
        totalGoldOunces += goldOunces;
        
        emit TokensMinted(to, amount, goldOunces);
    }
    
    /**
     * @dev Burn GOLD tokens when physical gold is withdrawn from vault
     * @param from Address burning tokens
     * @param amount Amount of GOLD tokens to burn
     * @param goldOunces Equivalent ounces of physical gold removed from vault
     */
    function burn(address from, uint256 amount, uint256 goldOunces) external onlyVaultOperator {
        require(amount > 0, "GOLDToken: Amount must be > 0");
        require(goldOunces > 0, "GOLDToken: Gold ounces must be > 0");
        require(balanceOf(from) >= amount, "GOLDToken: Insufficient balance");
        
        _burn(from, amount);
        totalGoldOunces -= goldOunces;
        
        emit TokensBurned(from, amount, goldOunces);
    }
    
    /**
     * @dev Record a vault audit (off-chain verification, hash on-chain)
     * @param auditReportURI IPFS or HTTPS link to the audit report
     * @param ouncesVerified Total ounces verified by auditor
     */
    function auditVault(string calldata auditReportURI, uint256 ouncesVerified) external onlyVaultOperator {
        require(ouncesVerified == totalGoldOunces, "GOLDToken: Ounces mismatch with total");
        require(bytes(auditReportURI).length > 0, "GOLDToken: Report URI required");
        emit VaultAudited(block.timestamp, ouncesVerified, auditReportURI);
    }
    
    /**
     * @dev Pause all token transfers (emergency use only)
     */
    function pause() external onlyOwner {
        _pause();
    }
    
    /**
     * @dev Unpause token transfers
     */
    function unpause() external onlyOwner {
        _unpause();
    }
    
    /**
     * @dev Change the vault operator address
     * @param newOperator New vault operator address
     */
    function setVaultOperator(address newOperator) external onlyOwner {
        require(newOperator != address(0), "GOLDToken: Operator cannot be zero");
        address oldOperator = vaultOperator;
        vaultOperator = newOperator;
        emit VaultOperatorChanged(oldOperator, newOperator);
    }
    
    /**
     * @dev Set the physical gold vault address (for reference)
     * @param _goldVault Vault contract or physical location identifier
     */
    function setGoldVault(address _goldVault) external onlyOwner {
        goldVault = _goldVault;
    }
    
    /**
     * @dev Get the current gold backing ratio (ounces per GOLD)
     */
    function getBackingRatio() external view returns (uint256) {
        uint256 totalSupply = totalSupply();
        if (totalSupply == 0) return 0;
        return (totalGoldOunces * 1e18) / totalSupply;
    }
    
    function _beforeTokenTransfer(address from, address to, uint256 amount) internal override {
        super._beforeTokenTransfer(from, to, amount);
        require(!paused(), "GOLDToken: Token transfers paused");
    }
}