# Pueblos Unidos 2 - Architecture Documentation

## System Overview

Pueblos Unidos 2 is a multi-layered, cooperative-owned tokenization platform for repopulating empty villages in Iberia. The architecture separates concerns into five distinct layers: Physical, Institutional, Banking Adapter, Smart Contract, and Application. Each layer has specific responsibilities and communicates through well-defined interfaces, allowing independent upgrades and provider swapping without modifying core contracts.

## Layer 1: Physical Layer

The bottom layer consists of physical assets and infrastructure. A gold vault stores physical gold bullion with daily independent audits, providing one-to-one backing for GOLD tokens. Village-level solar farms combined with wind turbines and battery storage create local energy microgrids. Agroecological greenhouses produce fresh food using permaculture methods. Traditional assets like wineries and olive groves are cooperatively owned with tokenized equity. Local datacenters provide compute power for AI coordination and node operations. Cultured food farmacies produce medical ingredients such as yeast-grown insulin and vaccines. Housing estates contain residential units tokenized on a rent-to-own basis. All physical assets are owned by the cooperative, not by individuals or external investors.

## Layer 2: Institutional Layer

The institutional layer comprises regulated financial and tokenization infrastructure partners. Caja Laboral, the Basque cooperative bank, provides euro accounts, payroll processing, and tax withholding services. Brickken, based in Barcelona, operates a tokenization platform with over four hundred fifty million dollars in tokenized assets and holds approval in the Spanish regulatory sandbox. HATOR, based in Madrid, offers core banking services specifically designed for cooperatives, including custody, stablecoin payments, and on-off ramps. Token City, also in Barcelona, provides API-first tokenization with over one hundred twenty thousand registered users and specializes in automated dividend distribution and wallet management for non-crypto users.

## Layer 3: Banking Adapter Layer

The banking adapter layer provides a generic interface for connecting to any compliant financial institution. The IBankingAdapter interface defines functions for fiat-to-gold conversion, gold-to-fiat conversion, KYC verification, whitelist management, collateral locking and release, tax report generation, and exchange rate queries. Three concrete implementations exist: BrickkenAdapter connects to Brickken's platform with embedded KYC and regulatory sandbox approval. HATORAdapter connects to HATOR's core banking infrastructure with specific support for cooperative banking and Caja Laboral integration. TokenCityAdapter connects to Token City's API-first platform with custodial wallet management and rental income distribution. All adapters implement the same interface, allowing the system to swap providers without modifying any core smart contracts.

## Layer 4: Smart Contract Layer

The smart contract layer contains all on-chain logic organized into four sublayers.

Token contracts include GOLDToken, an ERC-20 token backed one-to-one by physical gold in audited vaults, mintable only by the vault operator and pausable by the owner. WKToken is an ERC-20 work token minted per hour of cooperative labor, with four skill levels ranging from one hundred to three hundred WKT per hour. EQToken is an ERC-20 equity token with whitelist-only transfers, representing ownership stakes in housing and productive assets. LGOLDToken is an ERC-1155 non-transferable proof of locked gold, minted when investors lock GOLD and burned when unlocked.

Core logic contracts include LockVault, which manages investor gold locking for three to seven years with a capped one-point-five percent annual return, using locked gold as collateral for community loans. ResidenceEquity automates time-based equity accrual, granting residents one three-thousand-six-hundred-fiftieth of a housing unit per day, reaching full ownership after ten years with no down payment and no mortgage. WorkTracker manages work shifts, enforcing minimum one-hour and maximum twelve-hour shifts, with overtime and night shift multipliers, requiring verification before payment and issuing WKT tokens.

Banking adapter contracts implement the IBankingAdapter interface for each provider, handling on-off ramps, KYC, collateral management, and tax reporting.

DEX contracts include CoopDEX, a cooperative-owned decentralized exchange for GOLD and EUR conversion using a constant product automated market maker formula with a zero-point-five percent fee and slippage protection.

Governance contracts include PuebloUnidosDAO, which implements one-member-one-vote governance with quadratic voting based on EQT holdings. Proposals require a seven-day voting period and four percent quorum, with execution delayed by two days for standard proposals and four days for constitutional changes. The DAO manages the treasury, parameter changes, and contract upgrades.

## Layer 5: Application Layer

The application layer consists of user-facing interfaces to be built on top of the smart contracts. The Village Dashboard serves administrators and cooperative managers, providing resident management, shift verification, and treasury oversight. The Resident Wallet serves residents and workers, allowing check-in and check-out, equity viewing, voting, and token swapping. The Investor Portal serves investors, allowing GOLD locking, return monitoring, and collateral status checking. The Coop Voting Interface serves all members, allowing proposal creation, vote casting, and execution monitoring.

## Security Model

Access control is managed through role-based permissions. DEFAULT_ADMIN_ROLE has full administrative control across all contracts. ADMIN_ROLE handles parameter changes and pausing. MINTER_ROLE controls token minting for GOLD, WKT, and EQT. WHITELIST_ADMIN manages the EQToken whitelist. COLLATERAL_MANAGER can use locked gold as collateral. ORACLE_ROLE updates price feeds on the DEX. LIQUIDITY_PROVIDER adds and removes DEX liquidity. VERIFIER_ROLE verifies work shifts. PROPOSER_ROLE creates governance proposals.

Emergency procedures are predefined for various scenarios. If a smart contract bug is discovered, the contract can be paused via ADMIN_ROLE, and an upgrade can be proposed through the DAO. If the gold vault is compromised, GOLD minting is paused, an audit is initiated, and physical gold is redeemed before re-minting. If the oracle fails, the DEX falls back to pool price, and manual price updates can be submitted. If multi-sig keys are lost, a recovery plan is executed to replace signers using remaining keys.

## Deployment Architecture

The system is designed for deployment on Ethereum Layer 2 networks including Base, Arbitrum, and Polygon, with localhost and Sepolia testnet used for development and testing. Gas optimization strategies include batch operations for work token issuance and equity claiming, minimal storage reads and writes, events for off-chain indexing, and Layer 2 deployment for reduced gas costs.

## Monitoring and Maintenance

Off-chain components include Chainlink Keepers for automated equity accrual, The Graph for event indexing, Brickken API for KYC and fiat on-off ramp, and Caja Laboral for euro banking integration. Health checks run daily for gold vault audits with on-chain hash anchoring, hourly for oracle price freshness, and continuously for contract pause status monitoring.

## Future Extensions

Phase two will introduce cross-village DEX for swapping GOLD between villages and a mobile wallet for iOS and Android. Phase three will add a secondary market for EQT through a regulated alternative trading system and an AI coordinator for autonomous supply chain matching. Phase four will introduce tokenized carbon credits for sequestration tracking.