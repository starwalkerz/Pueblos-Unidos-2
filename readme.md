## File 23 (Revised): `docs/README.md`

```markdown
# Pueblos Unidos 2

## Where Work Becomes Ownership, Where Immigrants Become Neighbors, Where Empty Villages Become Homes.

---

## Overview

**Pueblos Unidos 2** is a complete, production-ready architecture for transforming Spain's empty villages into cooperative-owned, immigrant-positive, tokenized communities where every worker becomes an owner and every resident earns equity.

Built on the Mondragón cooperative model, extended with tokenized gold (GOLD), work tokens (WKT), equity tokens (EQT), and a DeFi mullet architecture (regulated banking front, permissionless DeFi back), Pueblos Unidos 2 provides a regulatory-compliant, economically sustainable path from depopulation to prosperity.

---

## The Problem We Solve

| Challenge | Spain Today | Pueblos Unidos 2 Solution |
|-----------|-------------|---------------------------|
| **Depopulation** | 3,000+ empty villages, 90% of Iberia depopulated | Immigrants and digital nomads fill villages, earn equity, start families |
| **Housing unaffordability** | Rentier extraction, no ownership path | 10-year time-based equity accrual, rent-to-own tokenized |
| **Precariat growth** | Gig economy, no benefits, no stability | Cooperatives, WKT wages, equity ownership, basic income |
| **Energy insecurity** | Import dependence | Local sovereignty: solar, wind, battery microgrids |
| **Food insecurity** | Import dependence | Local agroecology + cultured food production |
| **Immigration backlash** | Closed borders, exploitation | Equity path, visible contribution, community integration |

---

## Paradigm A+D vs. Paradigm B+C+E

| | Paradigm A+D (Pueblos Unidos 2) | Paradigm B+C+E (Rentier Snake) |
|---|------------------------------|-------------------------------|
| **Core belief** | Work sets you up for ownership | Work sets you free (to be exploited) |
| **Housing** | Tokenized rent-to-own | Financialized rent forever |
| **Currency** | Gold-backed settlement layer | Inflationary fiat |
| **Governance** | One-member-one-vote cooperative | Shareholder democracy (one-dollar-one-vote) |
| **Immigration** | Asset, future owner | Threat, cheap labor |
| **Energy** | Local sovereignty | Centralized, imported |
| **Outcome** | Middle class, stable villages | Precariat, empty villages |

---

## Architecture at a Glance

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           APPLICATION LAYER                                 │
│              (Village Dashboard, Resident Wallet, Coop Voting)              │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           SMART CONTRACT LAYER                              │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐       │
│  │  GOLD Token  │ │  WKT Token   │ │  EQT Token   │ │  LockVault   │       │
│  │  (Gold-backed│ │  (Work)      │ │  (Equity)    │ │  (Collateral)│       │
│  │   settlement)│ │              │ │              │ │              │       │
│  └──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘       │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐       │
│  │  Residence   │ │  WorkTracker │ │  CoopVoting  │ │  CoopDEX     │       │
│  │  Equity      │ │  (Shifts)    │ │  (Governance)│ │  (GOLD/EUR)  │       │
│  └──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘       │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         BANKING ADAPTER LAYER                               │
│                    (IBankingAdapter - Generic Interface)                    │
│                                                                             │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐                        │
│  │  Brickken    │ │   HATOR      │ │  Token City  │                        │
│  │  (Barcelona, │ │  (Madrid,    │ │  (Barcelona, │                        │
│  │   $450M+)    │ │   Cooperatives│ │   120k+ users│                        │
│  └──────────────┘ └──────────────┘ └──────────────┘                        │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         INSTITUTIONAL LAYER                                 │
│                                                                             │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐                        │
│  │  Caja        │ │  Brickken    │ │  Token City  │                        │
│  │  Laboral     │ │  Platform    │ │  API         │                        │
│  │  (Coop Bank) │ │              │ │              │                        │
│  └──────────────┘ └──────────────┘ └──────────────┘                        │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           PHYSICAL LAYER                                    │
│                                                                             │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐       │
│  │  Gold Vault  │ │  Solar Farm  │ │  Greenhouse  │ │  Housing     │       │
│  │  (Audited)   │ │  (Microgrid) │ │  (Agroeco)   │ │  (Estates)   │       │
│  └──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘       │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## The DeFi Mullet

**Business in the front, party in the back.**

The DeFi mullet is our answer to the false choice between regulatory compliance and technological freedom:

- **Front (Regulated):** Caja Laboral cooperative bank, euro wages, tax withholding, KYC/AML, full legal compliance
- **Back (Permissionless DeFi):** GOLD tokens (gold-backed), WKT (work tokens), EQT (equity tokens), smart contract locks, cooperative-owned DEX

The mullet doesn't fight the state. It works with the state, then transcends it.

---

## Quick Start

### Prerequisites

- Node.js v18+
- npm or yarn
- Hardhat
- An Ethereum wallet (MetaMask, etc.)

### Installation

```bash
# Clone the repository
git clone https://github.com/pueblos-unidos/pueblos-unidos-2.git
cd pueblos-unidos-2

# Install dependencies
npm install

# Compile contracts
npx hardhat compile

# Run tests
npx hardhat test

# Deploy to local network
npx hardhat run scripts/deploy.js --network localhost
```

### Environment Setup

Copy `.env.example` to `.env` and fill in your configuration:

```bash
cp .env.example .env
```

Required variables:
- `PRIVATE_KEY` - Your deployer wallet private key
- `VAULT_OPERATOR` - Address of the gold vault operator
- `TREASURY_ADDRESS` - DAO treasury address
- `BRICKKEN_API` - Brickken API endpoint (if using)
- `CAJA_LABORAL` - Caja Laboral contract address

---

## Token Model

| Token | Symbol | Type | Backing | Function |
|-------|--------|------|---------|----------|
| Gold-backed token | GOLD | ERC-20 | Physical gold (1:1, audited) | Settlement, collateral, savings |
| Work token | WKT | ERC-20 | Time + coop revenue | Wage supplement |
| Equity token | EQT | ERC-20 (whitelist) | Housing + productive assets | Ownership stake |
| Locked Gold token | LGOLD | ERC-1155 | GOLD locked in contract | Collateral proof |

---

## Key Parameters

| Parameter | Value |
|-----------|-------|
| GOLD lock minimum | 1,000 GOLD |
| GOLD lock maximum (per village) | 3,000,000 GOLD |
| Lock period | 3-7 years |
| Return rate (capped) | 1.5% annually |
| WKT/hour (unskilled) | 100 WKT |
| WKT/hour (skilled) | 200 WKT |
| WKT/hour (expert) | 300 WKT |
| Residence equity rate | 10 years to full ownership |
| Max equity per person | 5% per coop, 20% total |
| DEX fee | 0.5% |

---

## Directory Structure

```
pueblos-unidos-2/
├── contracts/
│   ├── tokens/           # GOLD, WKT, EQT, LGOLD
│   ├── core/             # LockVault, ResidenceEquity, WorkTracker
│   ├── banking/          # IBankingAdapter, Brickken, HATOR, TokenCity
│   ├── dex/              # CoopDEX
│   └── governance/       # PuebloUnidosDAO
├── scripts/              # Deployment and management scripts
├── test/                 # Comprehensive test suite
├── docs/                 # Documentation
├── config/               # Configuration files
├── hardhat.config.js
├── package.json
└── .env.example
```

---

## Documentation

| Document | Description |
|----------|-------------|
| [architecture.md](./architecture.md) | System architecture and layer descriptions |
| [api-reference.md](./api-reference.md) | Complete API reference for all contracts |
| [user-guide.md](./user-guide.md) | Onboarding guide for residents, workers, investors |
| [regulatory-framework.md](./regulatory-framework.md) | KYC/AML, tax, securities law compliance |
| [whitepaper.md](./whitepaper.md) | Economic model, flywheel mechanics, tokenomics |

---

## Regulatory Compliance

Pueblos Unidos 2 is designed for **regulatory compliance from day one**:

- **Not securities:** WKT = utility token, EQT = membership right, GOLD = commodity receipt
- **KYC/AML:** Embedded via Brickken integration
- **Tax reporting:** Automatic generation of tax reports for Spanish authorities
- **Labor law:** WKT supplements euro wages (not replaces)
- **Property law:** EQT corresponds to legal deeds filed with notary

---

## The Flywheel

The Pueblos Unidos 2 flywheel is self-reinforcing:

1. **Infrastructure** (gold vault, connectivity, microgrids)
2. **Token Economy** (GOLD, WKT, EQT, DEX)
3. **Cooperative Production** (greenhouse, solar, winery, datacenter)
4. **Housing & Residency** (time-based equity accrual)
5. **New Residents Arrive** (attracted by ownership path)
6. **More Workers → More Production → More Value**
7. **Token Value Appreciates → More Residents Attracted**

Each turn of the wheel reduces friction for the next turn.

---

## Contributing

Pueblos Unidos 2 is an open-source cooperative project. Contributions welcome.

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests (`npx hardhat test`)
5. Submit a pull request

---

## License

MIT

---

## Contact

- Website: [pueblosunidos2.org](https://pueblosunidos2.org)
- Email: info@pueblosunidos2.org
- GitHub: [github.com/pueblos-unidos/pueblos-unidos-2](https://github.com/pueblos-unidos/pueblos-unidos-2)

---

## Acknowledgments

- Mondragón Corporation for 70 years of cooperative excellence
- Brickken for Spanish regulatory sandbox leadership
- Caja Laboral for cooperative banking infrastructure
- The empty villages of Iberia — waiting to be reborn

---

## Take Your Future in Your Own Hands

The architecture is complete. The code is written. The partners are real. The villages are waiting.

**All that is missing is your decision.**

Will you be a resident? An investor? A builder? A first adopter who moves to an empty village and says, "I will earn my home, one hour at a time"?

The door is open. The wallet is ready. The equity is accruing.

**Deploy. Live. Own.**

---

*Pueblos Unidos 2 — Where Work Becomes Ownership.*
```

---

**File 23 (revised) complete — consistent with "Pueblos Unidos 2" throughout.**

Ready for **File 24: `docs/architecture.md`**?