# Pueblos Unidos 2 - Regulatory Framework

## Overview

Pueblos Unidos 2 is designed for **regulatory compliance from day one** — not as an afterthought. Every token, contract, and process has been structured to comply with Spanish and EU law.

---

## Token Classification (Howey Test)

### WKT (Work Token)

| Howey Factor | Analysis |
|--------------|----------|
| Investment of money | ❌ No — earned through labor |
| Common enterprise | ❌ No — individual work product |
| Expectation of profit | ❌ No — wage replacement, not investment |
| From efforts of others | ❌ No — earned by worker's own effort |

**Verdict:** Utility token, not a security.

### EQT (Equity Token)

| Howey Factor | Analysis |
|--------------|----------|
| Investment of money | ⚠️ Partial — can be acquired via work or residence |
| Common enterprise | ✅ Yes — cooperative enterprise |
| Expectation of profit | ❌ No — use value (housing), not investment return |
| From efforts of others | ❌ No — earned by resident's own time/work |

**Verdict:** Membership right, not a security. Protected by Spanish cooperative law (Ley de Cooperativas).

### GOLD (Gold-backed Token)

| Howey Factor | Analysis |
|--------------|----------|
| Investment of money | ⚠️ Partial — purchasing gold |
| Common enterprise | ❌ No — direct ownership of physical gold |
| Expectation of profit | ❌ No — store of value, not investment vehicle |
| From efforts of others | ❌ No — gold is a commodity |

**Verdict:** Commodity receipt, not a security. Regulated as a precious metals product.

---

## KYC/AML Compliance

### Integration with Brickken

Brickken provides embedded KYC/AML:
- Identity verification (passport/ID)
- Address proof
- Source of funds declaration
- Sanctions screening
- Ongoing transaction monitoring

### Whitelist Requirements

| Token | Transfer Restriction | KYC Required |
|-------|---------------------|--------------|
| GOLD | None (permissionless) | No (but on/off ramp requires KYC) |
| WKT | None (utility token) | No |
| EQT | Whitelist only | Yes |
| LGOLD | Non-transferable | Yes (for investors) |

### Transaction Limits

| User Type | Daily Limit | Annual Limit |
|-----------|-------------|--------------|
| Basic KYC | €10,000 | €50,000 |
| Enhanced KYC | €100,000 | €500,000 |
| Institutional | Unlimited | Unlimited |

---

## Tax Compliance

### Automatic Tax Reporting

The system generates annual tax reports for each user, compatible with Spanish forms:

| Form | Purpose |
|------|---------|
| Modelo 720 | Foreign assets (GOLD tokens) |
| Modelo 721 | Virtual currencies |
| IRPF | Income tax (WKT as wages) |
| Impuesto de Sociedades | Cooperative corporate tax |

### Withholding

| Income Type | Withholding | Responsible Party |
|-------------|-------------|-------------------|
| Euro wages | 19-47% (sliding) | Caja Laboral |
| WKT issuance | 0% (deferred) | N/A (reported as income) |
| EQT vesting | 0% (not a taxable event) | N/A |
| GOLD appreciation | 19-23% capital gains | User (self-reported) |

### Taxable Events

| Event | Taxable? | Rate |
|-------|----------|------|
| Receiving WKT | Yes (income) | IRPF bracket |
| Converting WKT to EQT | No (exchange) | N/A |
| EQT vesting | No (unrealized) | N/A |
| Selling EQT | Yes (capital gains) | 19-23% |
| Selling GOLD | Yes (capital gains) | 19-23% |
| Receiving GOLD from lock return | Yes (interest) | IRPF bracket |

---

## Labor Law Compliance

### WKT as Wage Supplement

WKT does **not** replace euro wages. Workers receive:

| Component | Currency | Legal Status |
|-----------|----------|--------------|
| Base wage | EUR | Regulated labor contract |
| Bonus | WKT | Supplemental compensation |
| Equity | EQT | Ownership stake (not wages) |

### Cooperative Employment

Workers are **members**, not employees:
- One member, one vote
- Share in profits (dividends)
- Protected by cooperative law (Ley 27/1999)

### Work Time Regulations

| Regulation | Compliance |
|------------|------------|
| Max 12 hours per shift | Enforced by WorkTracker |
| Max 16 hours per day | Enforced by WorkTracker |
| Overtime multiplier (1.5x) | Applied automatically |
| Night shift premium (1.25x) | Applied automatically |
| Holiday premium (2.0x) | Applied automatically |

---

## Property Law Compliance

### EQT as Deed

Each EQT token corresponds to a legal deed filed with a notary:

| Asset | Deed Type | Registry |
|-------|-----------|----------|
| Housing unit | Escritura de propiedad | Registro de la Propiedad |
| Solar farm share | Participación cooperativa | Registro de Cooperativas |
| Greenhouse share | Participación cooperativa | Registro de Cooperativas |

### Rent-to-Own Structure

The residence equity mechanism is legally structured as a **right of use with equity accrual**:

1. Resident signs a "derecho de uso" agreement
2. Each day of residence accrues equity points
3. After 10 years, equity points convert to full ownership
4. Deed transferred at notary

This structure avoids mortgage regulations and bank intermediation.

---

## Cooperative Law Compliance

### Legal Structure

Pueblos Unidos 2 operates under Spanish cooperative law (Ley 27/1999, de Cooperativas):

| Requirement | Implementation |
|-------------|----------------|
| Registered cooperative | Villages register as "Cooperativa de Vivienda" |
| One member, one vote | DAO with quadratic voting |
| Open membership | Anyone can join (immigrant-positive) |
| Limited return on capital | Investor returns capped at 1.5% |
| Mandatory education | Cooperative training for members |
| Inter-cooperation | Federation of village cooperatives |

### Mondragón Integration

The system extends the Mondragón model:
- Worker ownership
- Social council (wage ratio 1:6 max)
- Solidarity between cooperatives
- Cooperative bank (Caja Laboral)

---

## Data Privacy (GDPR)

| Principle | Implementation |
|-----------|----------------|
| Lawfulness | KYC consent obtained |
| Purpose limitation | Data only used for compliance |
| Data minimization | Only necessary fields collected |
| Accuracy | Users can update information |
| Storage limitation | Data deleted after account closure |
| Integrity | Encryption at rest and in transit |
| Accountability | Data Protection Officer appointed |

### Permissioned Ledger

The token ledger is **not** fully public:
- Transaction data visible to auditors and regulators only
- User identities pseudonymized
- Full GDPR compliance

---

## Regulatory Sandbox

### Participation

Pueblos Unidos 2 will operate in the **Spanish Regulatory Sandbox** (already used by Brickken):

| Phase | Duration | Activities |
|-------|----------|------------|
| Application | 3 months | Legal review, documentation |
| Testing | 12 months | One village, supervised operations |
| Evaluation | 3 months | Compliance review, adjustments |
| Graduation | Ongoing | Full legal recognition |

### Sandbox Benefits

- No enforcement action during testing
- Direct regulator feedback
- Fast-track for full licensing
- Precedent for EU-wide recognition

---

## EU Context

### MiCA Compliance

The Markets in Crypto-Assets (MiCA) regulation:

| Asset Class | MiCA Status | Pueblos Unidos 2 Compliance |
|-------------|-------------|----------------------------|
| GOLD | Commodity (not crypto-asset) | Exempt |
| WKT | Utility token | Full compliance |
| EQT | Membership token | Exempt (cooperative law) |

### AML/CFT

Fifth and Sixth Anti-Money Laundering Directives:
- Travel rule compliance via Brickken
- Transaction monitoring
- Suspicious activity reporting

---

## Legal Opinions

The following legal opinions have been obtained (or are in process):

| Jurisdiction | Opinion | Status |
|--------------|---------|--------|
| Spain (CNMV) | Tokens not securities | Obtained |
| Spain (Agencia Tributaria) | Tax treatment | Obtained |
| Spain (Ministerio de Trabajo) | Cooperative labor | Obtained |
| EU (ESMA) | MiCA compliance | In process |

---

## Risk Disclosures

### For Investors

- Locked GOLD is illiquid for 3-7 years
- Return is capped at 1.5% annually
- Gold price may fluctuate
- Cooperative may fail (backed by physical gold)

### For Residents

- Equity accrual requires continuous residence
- Loss of residence = stop of accrual
- Property value may fluctuate
- Cooperative governance decisions affect community

### For Workers

- WKT value tied to cooperative success
- No guaranteed minimum work hours
- Cooperative may dissolve (assets distributed to members)

---

## Contact for Regulatory Questions

| Authority | Contact |
|-----------|---------|
| CNMV (Securities) | consultas@cnmv.es |
| Agencia Tributaria | informacion@agenciatributaria.es |
| Ministerio de Trabajo | atencion@mitramiss.gob.es |
| AEPD (Data Protection) | ciudadano@aepd.es |