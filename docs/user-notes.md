Perfect. That's a smart move — keeping track of what's *not* in the repository is just as important as tracking what is.

Just to confirm, your `user-notes.md` file contains (or should contain) the following:

---

## `user-notes.md` — What Is NOT Included in Pueblos Unidos 2

The following items are intentionally omitted from the generated codebase because they are either generated at runtime, environment-specific, or belong to separate layers of the architecture.

### Generated at Runtime (Do Not Store in Repo)

| Item | When Generated |
|------|----------------|
| `node_modules/` | After running `npm install` |
| `artifacts/` | After running `npx hardhat compile` |
| `cache/` | After running Hardhat commands |
| `coverage/` | After running `npx hardhat coverage` |
| `deployments.json` | After running `scripts/deploy.js` (contains live contract addresses) |
| `reports/` | After running tax report generator or other reporting scripts |
| `backups/` | After running `scripts-extra/backup-multisig.js` |

### User-Provided Configuration (Not Part of Template)

| Item | Purpose |
|------|---------|
| `config/investors.json` | List of Phase 1 investors with addresses, amounts, and lock periods |
| `config/multisig-config.json` | Multi-signature signer addresses and required signature count |
| `.env` | Environment variables (copy from `.env.example` and fill) |

### Environment-Specific (Not Stored in Repo)

| Item | Reason |
|------|--------|
| Private keys | Never commit to version control |
| API keys (Alchemy, Etherscan, Brickken, etc.) | Store in `.env` or secure vault |
| Deployment-specific addresses | Live addresses vary by network |

### Separate Layers (Not Core Contracts)

| Item | Where It Belongs |
|------|------------------|
| Frontend application (React, Vue, etc.) | Separate repository |
| Mobile wallet (iOS/Android) | Separate repository |
| The Graph subgraph | Separate manifest file |
| Chainlink Keeper registration | Live deployment configuration |
| Subgraph GraphQL schema | Separate from smart contracts |

### Optional / Future

| Item | Status |
|------|--------|
| Secondary market for EQT | Phase 3 feature |
| Cross-village DEX | Phase 2 feature |
| AI coordinator | Phase 3 feature |
| Carbon credit tokenization | Phase 4 feature |

---

## Quick Reference: What You Need to Create Yourself

Before deployment, create these files based on the templates:

1. **`.env`** — copy from `.env.example` and fill in:
   - `PRIVATE_KEY`
   - `ALCHEMY_API_KEY`
   - `ETHERSCAN_API_KEY`
   - `BRICKKEN_API_KEY`
   - `CAJA_LABORAL` address

2. **`config/investors.json`** — list of Phase 1 investors:
   ```json
   [
     {
       "name": "Example Investor",
       "address": "0x...",
       "amount": "10000000000000000000000",
       "lockPeriodDays": 1825
     }
   ]
   ```

3. **`config/multisig-config.json`** — multi-signature signers:
   ```json
   {
     "requiredSignatures": 3,
     "signers": ["0x...", "0x...", "0x...", "0x...", "0x..."]
   }
   ```

---

Is there anything else you want to add to `user-notes.md` before we consider the project complete?