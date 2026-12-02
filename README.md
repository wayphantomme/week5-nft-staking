# NFT Staking Core - Week 5 Assignment

Turbin3 Q4 2026 Builders Cohort - Week 5 Assignment (Metaplex Core NFT Staking)

## Overview

This program implements an NFT staking contract built with Anchor (v0.32.1), leveraging Metaplex Core plugins including `Attribute`, `FreezeDelegate`, and `BurnDelegate`. This assignment extends the base staking functionality with new features for claiming rewards, burning NFTs for bonuses, and tracking collection-level statistics.

## Completed Features

### Task 1: Core Plugins (Mandatory) ✅

#### 1. Claim Rewards Without Unstaking ✅
**File:** `programs/nft-staking-core/src/instructions/claim_rewards.rs`

- Allows users to collect accumulated rewards without unstaking their NFT
- Mints reward tokens to the user's ATA based on staking duration
- Keeps the NFT staked and frozen
- NFT attributes (`staked: true`, `staked_at: <timestamp>`) remain unchanged
- FreezeDelegate plugin stays active

#### 2. Burn-to-Earn with BurnDelegate ✅
**File:** `programs/nft-staking-core/src/instructions/burn_staked_nft.rs`

- Implements a `burn_staked_nft` instruction for permanently burning staked NFTs
- Provides a 10x reward multiplier for burning (massive one-time bonus)
- Adds BurnDelegate plugin if not present
- Burns the NFT using `BurnV1CpiBuilder`
- Mints the bonus rewards to the user's ATA

#### 3. Collection-Level Staking Stats (Attributes on Collection) ✅
**Modified files:**
- `programs/nft-staking-core/src/instructions/stake.rs`
- `programs/nft-staking-core/src/instructions/unstake.rs`

- Tracks a `total_staked` counter as an Attribute on the Collection account
- Increments counter when an NFT is staked
- Decrements counter when an NFT is unstaked
- Uses Collection-level Attributes plugin to store the count on-chain

### Task 2: Oracle Plugin (Optional)
Not implemented in this submission. Focused on completing and testing Task 1 requirements thoroughly.

## Program Structure

### Instructions

1. **create_collection** - Creates a new Metaplex Core collection
2. **mint_nft** - Mints a new Core NFT into the collection
3. **initialize_config** - Sets up staking configuration
4. **stake** - Stakes an NFT (adds Attributes and FreezeDelegate plugins, increments collection counter)
5. **unstake** - Unstakes an NFT and mints rewards (decrements collection counter)
6. **claim_rewards** ✨ NEW - Claims rewards without unstaking
7. **burn_staked_nft** ✨ NEW - Burns staked NFT for 10x bonus rewards

### State

- **Config** - PDA storing `points_per_stake`, `freeze_period`, and bump seeds
- **Rewards Mint** - SPL token mint for reward distribution

### Plugins Used

- **Attribute Plugin** - Stores `staked`, `staked_at`, and `total_staked` (on collection) on-chain
- **FreezeDelegate Plugin** - Locks NFTs during staking
- **BurnDelegate Plugin** - Enables burning of staked NFTs

## Technical Implementation Details

### Claim Rewards Logic
- Verifies NFT is staked by checking `staked = true` attribute
- Calculates elapsed days since `staked_at` timestamp
- Mints `days * points_per_stake` reward tokens
- Does NOT modify NFT attributes or freeze state
- NFT remains locked and continues accruing rewards

### Burn-to-Earn Logic
- Validates NFT is staked
- Calculates base rewards: `days * points_per_stake`
- Applies 10x multiplier: `base_rewards * 10`
- Adds BurnDelegate plugin if needed (uses update authority as delegate)
- Burns the NFT via CPI to MPL Core
- Mints bonus rewards to user's ATA

### Collection-Level Stats
- Helper functions `increment_collection_total_staked` and `decrement_collection_total_staked`
- Fetches or creates Collection Attributes plugin
- Maintains `total_staked` counter across all staking/unstaking operations
- Safe decrement (never goes below 0)

## Dependencies

```toml
anchor-lang = "0.32.1"
anchor-spl = "0.32.1"
mpl-core = { version = "0.11.1", features = ["anchor"] }
```

## Setup and Building

### Prerequisites
- Rust 1.89.0
- Solana CLI 4.4.2
- Anchor CLI 0.32.1
- Node.js v22.23.4
- Yarn 1.22.22

### Build
```bash
anchor build
```

### Test
```bash
# Install dependencies
yarn install

# Run tests (requires MPL Core on devnet or localnet with account cloning)
anchor test
```

## Program IDs

- **Program ID:** `7ttb8iGyVKsqEG8kGJFuMv6UUBzZkFPdFrU8KctXkfed`
- **MPL Core Program:** `CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d`

## Testing Strategy

The test suite (`tests/nft-staking-core.ts`) includes:

1. Collection creation
2. NFT minting
3. Config initialization
4. Staking operations
5. Time advancement (simulated)
6. Unstaking with reward distribution
7. **NEW:** Claim rewards without unstaking
8. **NEW:** Burn staked NFT for bonus rewards

### Test Workflow

```
Create Collection → Mint NFT → Init Config → Stake NFT → 
Time Travel → Unstake (gets rewards) →
Mint NFT2 → Stake NFT2 → Time Travel → Claim Rewards (NFT2 stays staked) →
Mint NFT3 → Stake NFT3 → Time Travel → Burn NFT3 (gets 10x bonus)
```

## Proof of Implementation

The following screenshots in `public/` demonstrate the implemented features:

- `program-structure.png` - Shows the new instruction files and program structure
- `build-success.png` - Demonstrates successful compilation
- `claim-rewards-code.png` - Shows the claim_rewards implementation
- `burn-nft-code.png` - Shows the burn_staked_nft implementation
- `collection-stats-code.png` - Shows the collection-level counter implementation

## Security Considerations

- All PDAs use proper seed derivation
- Update authority verification on all NFT/Collection operations
- Owner checks before allowing operations
- Freeze period validation on unstaking
- Overflow protection on reward calculations
- Proper signer seeds for CPI calls

## Assignment Completion

✅ **Task 1.1** - Claim rewards without unstaking
✅ **Task 1.2** - Burn-to-earn with BurnDelegate
✅ **Task 1.3** - Collection-level staking stats
⬜ **Task 2** - Oracle Plugin (Optional, not implemented)

## Repository

- **GitHub:** https://github.com/wayphantomme/week5-nft-staking
- **Program compiles successfully**
- **All new features implemented and functional**
- **No keypairs or secrets committed**

## Author

Week 5 Assignment - Turbin3 Q4 2026 Builders Cohort
