# NFT Staking Core - Week 5 Assignment

Turbin3 Q4 2026 Builders Cohort - Week 5 Assignment (Metaplex Core NFT Staking)

## Overview

This program implements an NFT staking contract built with Anchor (v0.32.1), leveraging Metaplex Core plugins including `Attribute`, `FreezeDelegate`, and `BurnDelegate`. It includes claiming rewards while staked, burning staked NFTs, and tracking collection-level statistics using Collection Attributes.

## Completed Features

### Task 1: Core Plugins (Mandatory) ✅

#### 1. Claim Rewards Without Unstaking ✅
**File:** `programs/nft-staking-core/src/instructions/claim_rewards.rs`

- Allows users to collect accumulated rewards without unstaking their NFT
- Mints reward tokens (`days * points_per_stake`) to the user's ATA based on staking duration
- Keeps the NFT staked and frozen
- **CRITICAL:** Resets `staked_at` to current timestamp after minting to prevent double claiming
- FreezeDelegate plugin stays active

#### 2. Burn-to-Earn with BurnDelegate ✅
**File:** `programs/nft-staking-core/src/instructions/burn_staked_nft.rs`

- Implements a `burn_staked_nft` instruction for permanently burning staked NFTs
- Calculates normal rewards: `days * points_per_stake` (same formula as unstake)
- Unfreezes the NFT by updating FreezeDelegate plugin to `frozen: false`
- Burns the NFT using `BurnV1CpiBuilder` via the UpdateAuthority PDA (authorized by BurnDelegate)
- BurnDelegate added at stake time with `init_authority: PluginAuthority::UpdateAuthority`
- Mints rewards to user's ATA
- Decrements collection `total_staked` counter

#### 3. Collection-Level Staking Stats ✅
**Modified files:**
- `programs/nft-staking-core/src/instructions/stake.rs`
- `programs/nft-staking-core/src/instructions/unstake.rs`
- `programs/nft-staking-core/src/instructions/burn_staked_nft.rs`

- Tracks a `total_staked` counter as a **Collection Attribute** (not in Config PDA)
- Uses `AddCollectionPluginV1CpiBuilder` / `UpdateCollectionPluginV1CpiBuilder`
- Increments counter when an NFT is staked
- Decrements counter when an NFT is unstaked or burned
- Stored on-chain in the Collection account's Attributes plugin

### Task 2: Oracle Plugin (Optional)
Not implemented in this submission. Focused on completing and testing Task 1 requirements thoroughly.

## Program Structure

### Instructions

1. **create_collection** - Creates a new Metaplex Core collection
2. **mint_nft** - Mints a new Core NFT into the collection
3. **initialize_config** - Sets up staking configuration (points_per_stake, freeze_period)
4. **stake** - Stakes an NFT (adds Attributes, FreezeDelegate, BurnDelegate plugins, increments collection counter)
5. **unstake** - Unstakes an NFT and mints rewards (decrements collection counter)
6. **claim_rewards** ✨ NEW - Claims rewards without unstaking, resets staked_at
7. **burn_staked_nft** ✨ NEW - Burns staked NFT for normal rewards, decrements counter

### State

- **Config** - PDA storing `points_per_stake`, `freeze_period`, and bump seeds
- **Rewards Mint** - SPL token mint for reward distribution (decimals: 6)

### Plugins Used

- **Attribute Plugin** 
  - Asset: `staked`, `staked_at` (on each staked NFT)
  - Collection: `total_staked` (on the collection account)
- **FreezeDelegate Plugin** - Locks NFTs during staking
- **BurnDelegate Plugin** - Enables burning of staked NFTs via UpdateAuthority PDA

## Technical Implementation Details

### Claim Rewards Logic
- Verifies NFT is staked by checking `staked = true` attribute
- Calculates elapsed days since `staked_at` timestamp
- Mints `days * points_per_stake` reward tokens
- **Resets `staked_at` to current time** via `UpdatePluginV1CpiBuilder` (prevents double claiming)
- NFT remains locked and frozen

### Burn-to-Earn Logic
- Validates NFT is staked
- Calculates normal rewards: `days * points_per_stake` (no multiplier)
- Unfreezes the NFT by updating FreezeDelegate plugin: `frozen: false`
- Burns the NFT via `BurnV1CpiBuilder` using UpdateAuthority PDA signer (authorized by BurnDelegate)
- Mints rewards to user's ATA
- Decrements collection `total_staked` counter via `UpdateCollectionPluginV1CpiBuilder`

### Collection-Level Stats
- Stores `total_staked` counter as a **Collection Attribute** using MPL Core Collection Plugins
- Increments counter during stake: `AddCollectionPluginV1CpiBuilder` or `UpdateCollectionPluginV1CpiBuilder`
- Decrements counter during unstake and burn: `UpdateCollectionPluginV1CpiBuilder`
- Safe arithmetic with overflow/underflow protection

## Dependencies

```toml
anchor-lang = "0.32.1"
anchor-spl = "0.32.1"
mpl-core = { version = "0.11.1", features = ["anchor"] }
```

## Setup and Testing

### Prerequisites
- Rust 1.100.1
- Solana CLI 2.1.6
- Anchor CLI 0.32.1
- Node.js v22.23.4
- Yarn 1.22.22
- Surfpool (Solana local validator simulator with time travel)

### Build
```bash
anchor build
```

### Test on Surfpool
```bash
# Terminal 1: Start Surfpool
surfpool start

# Terminal 2: Deploy and test
anchor deploy --provider.cluster http://127.0.0.1:8899
anchor test --skip-local-validator --skip-deploy --skip-build
```

Surfpool provides `surfnet_timeTravel` RPC method to advance Clock for testing freeze_period (7 days).

## Program IDs

- **Program ID:** `7WqvEjCu3stqKKo5ucqGRqUcovPqY8H8s7R5iU3BrpSH`
- **MPL Core Program:** `CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d`

## Testing Strategy

The test suite (`tests/nft-staking-core.ts`) includes full chain state verification:

1. Collection creation
2. NFT minting
3. Config initialization (points_per_stake=10, freeze_period=7 days)
4. Staking operations (verifies total_staked=1, FreezeDelegate, BurnDelegate)
5. Time advancement via Surfpool (8 days)
6. Unstaking with reward distribution (verifies total_staked=0, rewards=80)
7. **NEW:** Claim rewards without unstaking (verifies staked_at reset, still frozen, total_staked=1)
8. **NEW:** Burn staked NFT (verifies NFT destroyed, total_staked decremented, rewards=80)

### Test Workflow

```
Create Collection → Mint NFT → Init Config → Stake NFT → 
Time Travel (8 days) → Unstake (rewards: 80 tokens, total_staked: 0) →
Mint NFT2 → Stake NFT2 (total_staked: 1) → Time Travel (8 days) → 
Claim Rewards (rewards: 80 tokens, staked_at reset, still frozen, total_staked: 1) →
Mint NFT3 → Stake NFT3 (total_staked: 2) → Time Travel (8 days) → 
Burn NFT3 (rewards: 80 tokens, NFT destroyed, total_staked: 1)
```

## Test Results

All tests passing with real chain state verification:

```
  nft-staking-core
  ✓ Created collection
    TX: 3b6Pxrk3mMT5W5SbxVeu7ZvZQnpwzWfKYKossaSfL23KoPsC7fSWfSvh23UrhYJmMJBxQRAeW3vpbQrRGUcQzWRH
      ✔ Create a collection (181ms)
  ✓ Minted NFT
    TX: 3c5PobwHtoiuKz79tZqVzq1vxn8iYyT7H4zCVgGW5kYxyCVDbYQxG58yix7y1k6xrLLkq8CAYxpWz1neWd1v1fuS
      ✔ Mint an NFT (249ms)
  ✓ Initialized config
    TX: 4vHaEWH2Bkz7XqsXGzuQiSZoyf5qUnCWwKDHPa3cW8aUExzgrq8GMJHEHLLvnaEtsckrsTEw4TS78nFW2ZyuYBgy
      ✔ Initialize stake config (249ms)
  ✓ Staked NFT (collection total_staked incremented)
    TX: VtEEFCQnPSuAJy3stU3LQNKn74ocfnFbM81uGHs2wdsCNSyfjz7P6Bszy2vLHfzgcFDuCC1k3fw11VE7oW8FW8Z
    → Collection total_staked: 1
      ✔ Stake an NFT - increments collection counter (265ms)
      ⏰ Jumped 8 days (691200s): 1796177304000 → 1796868504000
      ✓ New slots produced (479159741 → 479159743)
  ✓ Unstaked NFT (collection total_staked decremented)
    TX: 3iRAseiZAEsSmEwtAB1vBbcePrwLgoayz5M33JhRYccSLzSZ4W9hy4LdnzcwqemovS8CrAsUsir8MkbVMMG7zTMu
    → Rewards minted: 80 (expected: 80)
    → Collection total_staked: 0
      ✔ Unstake an NFT - decrements collection counter (2739ms)
    Mint TX: 4DzDrHSmvF3xKwaKqrixRzNFerVCxEZpZ5B1sgqh238Am6VpBAim8STeoERfsZ4bnxHHNi2suuvXemRDqdWx2AYB
  ✓ Minted and staked NFT2 (collection total_staked incremented)
    Stake TX: 4RCZHhAw3eXeRAKaLjKuLRNd8b1aNbjgM3Lw58qbSmiquVhKWVM8KtsDMfMkavVG9TCN3UBntj5forkipD49W8H8
    → Collection total_staked: 1
      ✔ Mint and stake second NFT for claim_rewards test (498ms)
      ⏰ Jumped 8 days (691200s): 1796868507000 → 1797559707000
      ✓ New slots produced (481924553 → 481924555)
  ✓ Claimed rewards (NFT remains staked)
    TX: 5jABSZ7DdEwKCNmhH7hg28vjMrMspZojuY2qaqSdA6A4LBe8UY6wJ88D4oPxycmv1AvfjifshvUnMgeJ9MY5WjXn
    → Rewards claimed: 80 (expected: 80)
    → staked_at reset: 1796868507 → 1797559709 (prevents double claim)
    → Collection total_staked: 1
      ✔ Claim rewards without unstaking - NFT stays staked and frozen (2757ms)
    Mint TX: 3kbgRP5ofbdBimKkfPNsw1gkQ4YA57BkiyuSLAr6Lj56RjfV3WcTKhXeefPR25mmaJTMpGBkN7t2Hh1fSCWCvTgx
  ✓ Minted and staked NFT3 (collection total_staked incremented)
    Stake TX: KHmHAVZtanborEspEHSYAR8F6zmo7ags4TcM1T7vnXcVWWPrgyBRQgMCt4eUL4Uj9F5rsEMRfKJZ9Df3YTq2sfu
    → Collection total_staked: 2
      ✔ Mint and stake third NFT for burn test (492ms)
      ⏰ Jumped 8 days (691200s): 1797559710000 → 1798250910000
      ✓ New slots produced (484689365 → 484689367)
  ✓ Burned staked NFT (collection total_staked decremented)
    TX: 33aztM4fZMeNiU1gi6rUM6KV2fRdSaBFUQ8znNyKjQjZRSpYX5ZgL6YgwhutvSqFnNQh2cnmUyFDi4Zr7znWuPWJ
    → Burn rewards: 80 (expected: 80)
    → Verified: NFT burned (data cleared, 1 bytes)
    → Collection total_staked: 1
      ✔ Burn staked NFT - NFT destroyed, counter decremented (2754ms)

  9 passing (10s)
```

![All Tests Passing](./public/all-tests-passing.png)

## Proof of Implementation

The following items demonstrate the implemented features:

- `public/all-tests-passing.png` - Screenshot showing all 9 tests passing with chain state verification
- All instruction implementations in `programs/nft-staking-core/src/instructions/`
- Comprehensive test suite in `tests/nft-staking-core.ts` with `fetchAsset`/`fetchCollection` assertions

## Development Notes: Root Causes Fixed

During development, the following errors were encountered and resolved:

- **MPL Core Error 0x1 (DeserializationError)**: Attempted to use `AddPluginV1CpiBuilder` on a Collection account. Solution: Use `AddCollectionPluginV1CpiBuilder` / `UpdateCollectionPluginV1CpiBuilder` for collection-level attributes.

- **MPL Core Error 0x1a (#26: Neither asset nor plugins approved)**: Burn failed because BurnDelegate was missing or not authorized. Solution: Add BurnDelegate at stake time with `init_authority: PluginAuthority::UpdateAuthority`, then burn via UpdateAuthority PDA signer.

- **TransactionExpiredTimeoutError on Surfpool**: After `surfnet_timeTravel` jumps time/slots, blockhashes fetched before the jump expire (~150 slots validity). Solution: Wait for new slots to be produced after each time travel and ensure fresh blockhashes via polling.

## Security Considerations

- All PDAs use proper seed derivation
- Update authority verification on all NFT/Collection operations
- Owner checks before allowing operations
- Freeze period validation on unstaking
- Overflow protection on reward calculations
- Proper signer seeds for CPI calls
- **Double-claim prevention:** `claim_rewards` resets `staked_at` after minting

## Assignment Completion

✅ **Task 1.1** - Claim rewards without unstaking (resets staked_at)
✅ **Task 1.2** - Burn-to-earn with BurnDelegate (normal rewards via PDA)
✅ **Task 1.3** - Collection-level staking stats (Collection Attributes)
⬜ **Task 2** - Oracle Plugin (Optional, not implemented)

## Repository

- **GitHub:** https://github.com/wayphantomme/week5-nft-staking
- **Program compiles successfully**
- **All new features implemented and functional**
- **No keypairs or secrets committed**

## Author

Week 5 Assignment - Turbin3 Q4 2026 Builders Cohort
