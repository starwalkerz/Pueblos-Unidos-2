# Pueblos Unidos 2 - API Reference

## GOLDToken

### `mint(address to, uint256 amount, uint256 goldOunces)`
*Only vault operator*

Mints new GOLD tokens backed by physical gold.

| Parameter | Type | Description |
|-----------|------|-------------|
| to | address | Recipient address |
| amount | uint256 | Amount of GOLD tokens (18 decimals) |
| goldOunces | uint256 | Equivalent ounces of gold added to vault |

### `burn(address from, uint256 amount, uint256 goldOunces)`
*Only vault operator*

Burns GOLD tokens when gold is withdrawn.

| Parameter | Type | Description |
|-----------|------|-------------|
| from | address | Address burning tokens |
| amount | uint256 | Amount of GOLD tokens |
| goldOunces | uint256 | Equivalent ounces removed from vault |

### `auditVault(string auditReportURI, uint256 ouncesVerified)`
*Only vault operator*

Records a vault audit.

| Parameter | Type | Description |
|-----------|------|-------------|
| auditReportURI | string | IPFS/HTTPS link to audit report |
| ouncesVerified | uint256 | Total ounces verified |

### `pause()` / `unpause()`
*Only owner*

Pauses or unpauses all token transfers.

### `getBackingRatio() → uint256`

Returns the gold backing ratio (ounces per GOLD token).

---

## WKToken

### `issueWorkTokens(address worker, uint256 hours, SkillLevel level)`
*Only MINTER_ROLE*

Issues work tokens for completed labor.

| Parameter | Type | Description |
|-----------|------|-------------|
| worker | address | Recipient address |
| hours | uint256 | Number of hours worked (1-24) |
| level | SkillLevel | 0=Unskilled,1=Skilled,2=Expert,3=Management |

### `batchIssueWorkTokens(address[] workers, uint256[] hours, SkillLevel[] levels)`
*Only MINTER_ROLE*

Batch issues work tokens to multiple workers.

### `setSkillLevel(address worker, SkillLevel newLevel)`
*Only SKILL_MANAGER_ROLE*

Updates a worker's skill level.

### `burnForConversion(address from, uint256 amount, string reason)`
*Only BURNER_ROLE*

Burns work tokens (e.g., when converting to equity).

### `getRateForSkill(SkillLevel level) → uint256`

Returns hourly rate for a skill level.

---

## EQToken

### `mintEquity(address to, AssetType asset, uint256 amount, uint256 customVestingPeriod)`
*Only MINTER_ROLE*

Mints equity tokens with vesting schedule.

| Parameter | Type | Description |
|-----------|------|-------------|
| to | address | Recipient address |
| asset | AssetType | 0=Housing,1=SolarFarm,2=Greenhouse,3=Winery,4=Datacenter,5=Farmacy |
| amount | uint256 | Amount of equity tokens |
| customVestingPeriod | uint256 | Custom vesting period (0 = use default) |

### `vestEquity(AssetType asset)`

Marks equity as vested (enables transfer).

### `withdrawVestedEquity(AssetType asset, address to, uint256 amount)`

Transfers vested equity to another whitelisted address.

### `addToWhitelist(address user)` / `removeFromWhitelist(address user)`
*Only WHITELIST_ADMIN*

Adds or removes address from transfer whitelist.

### `batchAddToWhitelist(address[] users)`
*Only WHITELIST_ADMIN*

Batch adds multiple addresses to whitelist.

### `setVestingPeriod(AssetType asset, uint256 period)`
*Only VESTING_MANAGER*

Sets vesting period for an asset type.

### `getVestedAmount(address user, AssetType asset) → uint256`

Returns vested amount available for withdrawal.

### `getEquityHolding(address user, AssetType asset) → EquityHolding`

Returns full equity holding struct.

---

## LockVault

### `lockGold(uint256 amount, uint256 lockPeriodDays) → bytes32 lockHash`

Locks GOLD tokens as collateral.

| Parameter | Type | Description |
|-----------|------|-------------|
| amount | uint256 | Amount of GOLD (min 1,000, max 3,000,000 total) |
| lockPeriodDays | uint256 | Lock period in days (1095-2555) |

### `unlockGold(bytes32 lockHash)`

Unlocks GOLD after lock period ends (includes 1.5% annual return).

### `earlyWithdraw(bytes32 lockHash)`

Early withdrawal with penalty (10% fee).

### `useCollateral(bytes32 lockHash, address borrower, uint256 amount, string purpose)`
*Only COLLATERAL_MANAGER*

Uses locked gold as collateral for community loans.

### `releaseCollateral(bytes32 lockHash)`
*Only COLLATERAL_MANAGER*

Releases collateral after loan repayment.

### `getLockInfo(bytes32 lockHash) → Lock`

Returns lock information.

### `getInvestorLocks(address investor) → bytes32[]`

Returns all lock hashes for an investor.

### `getActiveInvestorLocks(address investor) → bytes32[]`

Returns only active (not withdrawn) locks.

---

## ResidenceEquity

### `createHousingUnit(address housingUnitAddress, string metadataURI) → uint256 unitId`
*Only HOUSING_MANAGER*

Creates a new housing unit.

### `checkIn(address resident, address housingUnitAddress)`
*Only ADMIN_ROLE*

Resident checks into a housing unit.

### `checkOut(address resident)`
*Only ADMIN_ROLE*

Resident checks out, claims final equity.

### `claimEquity(address resident)`
*Only ORACLE_ROLE*

Claims accrued equity for a resident.

### `batchClaimEquity(address[] residents)`
*Only ORACLE_ROLE*

Batch claims equity for multiple residents.

### `getResidentInfo(address resident) → (bool active, uint256 totalSeconds, uint256 currentSession, address housingUnit, uint256 percentOwned)`

Returns resident information.

### `getHousingUnit(uint256 unitId) → HousingUnit`

Returns housing unit information.

### `getTimeToFullOwnership(address resident) → (uint256 secondsRemaining, uint256 yearsRemaining)`

Returns remaining time to full home ownership.

---

## WorkTracker

### `createCooperative(string name, address manager) → uint256 coopId`
*Only COOP_MANAGER*

Creates a new cooperative.

### `startShift(SkillLevel skillLevel, uint256 coopId, string notes) → uint256 shiftId`

Worker starts a shift (clock in).

### `endShift(uint256 shiftId) → uint256 wktAmount`

Worker ends a shift (clock out).

### `verifyShift(uint256 shiftId)`
*Only VERIFIER_ROLE*

Verifies a shift before payment.

### `batchVerifyShifts(uint256[] shiftIds)`
*Only VERIFIER_ROLE*

Batch verifies multiple shifts.

### `payShift(uint256 shiftId)`
*Only ADMIN_ROLE*

Pays a verified shift (issues WKT).

### `batchPayShifts(uint256[] shiftIds)`
*Only ADMIN_ROLE*

Batch pays multiple shifts.

### `getShift(uint256 shiftId) → Shift`

Returns shift information.

### `getWorkerShifts(address worker) → uint256[]`

Returns all shift IDs for a worker.

### `getUnverifiedShifts(address worker) → uint256[]`

Returns unverified shift IDs for a worker.

---

## IBankingAdapter (Interface)

### `fiatToGold(address user, uint256 euroAmount) → uint256 goldAmount`

Converts EUR to GOLD tokens.

### `goldToFiat(address user, uint256 goldAmount) → uint256 euroAmount`

Converts GOLD tokens to EUR.

### `batchFiatToGold(address[] users, uint256[] euroAmounts) → uint256[] goldAmounts`

Batch converts multiple users' EUR to GOLD.

### `isKYCVerified(address user) → bool`

Returns KYC verification status.

### `batchIsKYCVerified(address[] users) → bool[]`

Batch returns KYC statuses.

### `whitelistWallet(address user, string legalName, string documentId)`

Whitelists a wallet after KYC.

### `lockCollateral(address user, uint256 amount, uint256 lockPeriodSeconds) → bytes32 lockId`

Locks GOLD as collateral via institution.

### `generateTaxReport(address user, uint256 startTimestamp, uint256 endTimestamp) → string reportURI`

Generates tax report for Spanish authorities.

### `getExchangeRate() → (uint256 goldPerEuro, uint256 euroPerGold)`

Returns current exchange rate.

### `getFees() → (uint256 onRampFeeBps, uint256 offRampFeeBps)`

Returns current fee structure.

---

## CoopDEX

### `swapGoldForEuro(uint256 goldAmount, uint256 minEuroOut) → uint256 euroOut`

Swaps GOLD for EUR.

| Parameter | Type | Description |
|-----------|------|-------------|
| goldAmount | uint256 | Amount of GOLD to swap |
| minEuroOut | uint256 | Minimum EUR expected (slippage protection) |

### `swapEuroForGold(uint256 euroAmount, uint256 minGoldOut) → uint256 goldOut`

Swaps EUR for GOLD.

### `estimateSwap(bool goldToEuro, uint256 inputAmount) → (uint256 outputAmount, uint256 fee, uint256 exchangeRate)`

Estimates swap output without executing.

### `addLiquidity(uint256 goldAmount, uint256 euroAmount)`
*Only LIQUIDITY_PROVIDER*

Adds liquidity to the pool.

### `removeLiquidity(uint256 shares, uint256 minGoldOut, uint256 minEuroOut)`
*Only LIQUIDITY_PROVIDER*

Removes liquidity from the pool.

### `updatePrice(uint256 newPrice)`
*Only ORACLE_ROLE*

Updates gold price from oracle.

### `getGoldPrice() → uint256`

Returns current gold price (oracle or pool fallback).

### `getExchangeRate(bool goldToEuro) → uint256`

Returns exchange rate with fees included.

### `getReserves() → (uint256 gold, uint256 euro)`

Returns current pool reserves.

### `getPoolStats() → (uint256 gold, uint256 euro, uint256 shares, uint256 fee, uint256 price)`

Returns complete pool statistics.

---

## PuebloUnidosDAO

### `createProposal(string title, string description, string metadataURI, address[] targets, uint256[] values, bytes[] calldatas, uint8 proposalType) → uint256 proposalId`
*Only PROPOSER_ROLE*

Creates a new governance proposal.

| Parameter | Type | Description |
|-----------|------|-------------|
| proposalType | uint8 | 0=standard,1=treasury,2=parameter,3=constitutional |

### `cancelProposal(uint256 proposalId)`

Cancels a proposal (proposer before start, admin anytime).

### `castVote(uint256 proposalId, uint8 choice)`

Casts a vote (0=abstain,1=for,2=against).

### `batchCastVote(uint256[] proposalIds, uint8[] choices)`

Batch casts votes on multiple proposals.

### `executeProposal(uint256 proposalId)`

Executes a passed proposal after delay.

### `treasuryTransfer(address token, address to, uint256 amount)`
*Only TREASURER_ROLE*

Transfers funds from treasury.

### `getVotingPower(address voter) → uint256`

Returns voting power (quadratic: sqrt(EQT balance)).

### `getProposal(uint256 proposalId) → Proposal`

Returns proposal details.

### `getProposalStatus(uint256 proposalId) → (bool isActive, bool isPassed, bool canExecute, bool isQuorumReached)`

Returns proposal status flags.