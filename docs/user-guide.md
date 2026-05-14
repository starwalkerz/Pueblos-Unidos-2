# Pueblos Unidos 2 - User Guide

## For Residents

To become a resident, you first complete KYC through Brickken, which takes about twenty minutes and requires a government ID and proof of address. Once approved, you receive a wallet address and are whitelisted for EQT tokens. A village administrator then checks you into your assigned housing unit. Your equity clock starts ticking immediately from that moment.

Equity accrues automatically based on time spent in the village. After one year, you earn approximately ten percent ownership of your housing unit. After five years, you reach approximately fifty percent ownership. After ten years, you achieve one hundred percent ownership. No payments are required, no mortgage is needed, and no bank is involved. Your residence itself builds your equity.

To check your progress, use the Resident Dashboard. You can view your current ownership percentage, the time remaining to full ownership, your EQT token balance, and your voting power in cooperative decisions.

When you leave the village permanently, you check out through the administrator. Your final equity is calculated, the EQT tokens remain in your wallet as a record of your ownership, and your housing unit becomes available for the next resident. You can keep the tokens, sell them on the secondary market once it exists, or transfer them to a family member.

## For Workers

To become a worker, you complete KYC and get whitelisted for EQT tokens, then join one of the village cooperatives such as the greenhouse, solar farm, winery, datacenter, or cultured food farmacy.

A work shift follows a simple pattern: you clock in using the Resident Dashboard, perform your work, clock out when finished, wait for an administrator to verify your hours, and then receive WKT tokens. The hourly rates vary by skill level. Unskilled labor earns one hundred WKT per hour. Skilled labor earns two hundred WKT per hour. Expert labor earns three hundred WKT per hour. Management roles earn two hundred fifty WKT per hour.

You can convert your WKT tokens to EQT equity tokens at a rate of fifty WKT for one EQT. Converted EQT is allocated to housing equity by default, though future versions will allow allocation to other asset types like solar farm shares or greenhouse ownership. The EQT tokens vest over five to ten years depending on the asset type. Housing equity vests over ten years. Productive asset equity like solar farms and greenhouses vests over five years.

After the vesting period completes, your equity becomes transferable. You can withdraw the tokens to your own wallet, hold them as a long-term investment, or transfer them to another whitelisted address such as a family member.

## For Investors in Phase One

Phase one investors lock GOLD tokens as collateral for community infrastructure loans. The minimum lock is one thousand GOLD. The maximum lock per village is three million GOLD. The lock period ranges from three to seven years. The return is capped at one point five percent annually, paid in GOLD upon unlock.

To participate, you first acquire GOLD tokens through the Brickken on-ramp using euros or by transferring existing GOLD to your wallet. You then navigate to the Investor Portal, select your lock amount and period, and confirm the transaction. The locked GOLD is transferred to the LockVault contract, and you receive a non-transferable LGOLD proof token representing your lock.

Your locked gold serves as collateral for the community. The village uses it to secure loans from Caja Laboral for infrastructure projects like solar farms and housing renovations. It also enables internal credit issuance and cross-village settlement. Your gold remains locked and untouched, serving only as a guarantee.

After your lock period ends, you return to the Investor Portal and initiate unlock. You receive your principal plus the capped annual return, all in GOLD tokens. You can then hold, sell, or re-lock for another term. Early withdrawal is available in emergencies but incurs a ten percent fee.

## For Digital Nomads

Digital nomads have a unique path from temporary visitor to permanent resident with full home ownership. In years one and two, you work remotely for external clients while also working part-time in village cooperatives. This dual income lets you earn WKT tokens while maintaining your existing lifestyle. In years two and three, you convert your accumulated WKT to EQT, beginning your housing equity accrual. In years three to five, you increase your residence time, spending more months per year in the village, which accelerates your time-based equity. In years five to ten, you transition to full residency and full-time cooperative work, maximizing both work-based and time-based equity. At year ten, you achieve full home ownership with no mortgage and no debt.

The benefits of this path include no requirement for immediate full residency, the ability to convert remote income into local equity, a clear path to settling down when you are ready, and community support for the transition from nomad to neighbor.

## For Cooperative Members

Voting follows a one-member-one-vote principle with quadratic voting based on EQT holdings. Quadratic voting means your voting power is the square root of your EQT balance, capped at one hundred votes per person. This prevents large holders from dominating while still rewarding long-term commitment. You can vote on budgets, new member admissions, infrastructure projects, and parameter changes.

To create a proposal, navigate to the Governance tab and click New Proposal. Enter a title, a short description, an IPFS or HTTPS link to the full proposal document, and the contract actions to execute. You must hold a minimum threshold of EQT to submit, though this threshold is deliberately low to encourage broad participation.

Proposal types determine the execution delay. Standard proposals for general decisions have a two-day delay. Treasury proposals for fund transfers also have a two-day delay. Parameter changes for adjusting contract settings have a two-day delay. Constitutional proposals for changing core cooperative rules have a four-day delay.

Voting lasts for seven days. Quorum is set at four percent of total EQT supply, meaning that at least four percent of all EQT tokens must vote for the result to be valid. You can vote For, Against, or Abstain. After the voting period ends and if the proposal passes and quorum is reached, the execution delay begins. After the delay, anyone can execute the proposal, which triggers the specified contract actions.

## For Administrators

Administrators manage residents through several key actions. To check in a resident, call the checkIn function with the resident's address and housing unit address. To check out a resident, call the checkOut function with the resident's address. To create a new housing unit, call the createHousingUnit function with the unit address and metadata URI.

Work verification follows a similar pattern. To verify a single shift, call verifyShift with the shift ID. To batch verify multiple shifts, call batchVerifyShifts with an array of shift IDs. To pay a verified shift and issue WKT tokens, call payShift with the shift ID.

Emergency procedures include pausing a contract via the pause function if a bug is discovered, manually updating the price feed via updatePrice if the oracle fails, and pausing GOLD minting and initiating an audit if the gold vault is compromised.

## Frequently Asked Questions

How do I get a wallet? If you are crypto-native, use MetaMask or WalletConnect with your own non-custodial wallet. If you are not familiar with crypto, Token City creates a custodial wallet for you automatically upon KYC completion.

What happens if I leave before ten years? You keep all the equity you have earned up to that point. Your housing unit becomes available for a new resident. You can retain your EQT tokens, sell them, or transfer them.

Can I transfer my equity to someone else? Yes, after the vesting period completes, you can transfer your EQT tokens to any other whitelisted address, such as a family member or a buyer on the secondary market.

Is my gold-backed GOLD token really backed? Yes. The physical gold is stored in a regulated vault with daily independent audits. The audit results are hashed on-chain for public verification. The vault is insured against theft and fire.

How do I pay taxes? The system automatically generates tax reports compatible with Spanish forms Modelo 720 for foreign assets, Modelo 721 for virtual currencies, and the annual IRPF income tax return. Your euro wages are withheld at source via Caja Laboral. Token gains are reported annually through the generated reports.

What if I lose access to my wallet? If you use a custodial wallet through Token City, contact support for account recovery. If you use a non-custodial wallet like MetaMask, recovery is possible only through your seed phrase. No one else can access or recover your funds.

Can I live in the city and still participate? Yes. Virtual membership is available for remote participants. You can earn WKT through remote cooperative work, convert to EQT, and accrue equity without full residency, though time-based equity requires physical presence in the village.