# Week 5 Assignment - Submission Summary

**Student:** Wayan Phantom Megaditha (wayphantomme)
**Course:** Turbin3 Q4 2026 Builders Cohort
**Assignment:** Week 5 - Metaplex Core NFT Staking

## Repository

**GitHub:** https://github.com/wayphantomme/week5-nft-staking

## Completed Work

### ✅ Task 1.1: Claim Rewards Without Unstaking
**File:** `programs/nft-staking-core/src/instructions/claim_rewards.rs`

- New instruction that allows users to collect accumulated rewards
- NFT remains staked and frozen after claiming
- Mints reward tokens: `days * points_per_stake`
- **CRITICAL:** Resets `staked_at` to current time to prevent double claiming
- Uses `UpdatePluginV1CpiBuilder` via UpdateAuthority PDA to update attributes

### ✅ Task 1.2: Burn-to-Earn with BurnDelegate
**File:** `programs/nft-staking-core/src/instructions/burn_staked_nft.rs`

- New instruction for burning staked NFTs
- Calculates normal rewards: `days * points_per_stake` (same formula as unstake)
- BurnDelegate added at stake time with `init_authority: PluginAuthority::UpdateAuthority`
- Unfreezes NFT by updating FreezeDelegate: `frozen: false`
- Burns NFT using `BurnV1CpiBuilder` via UpdateAuthority PDA signer
- Mints rewards to user's ATA
- Decrements collection `total_staked` counter

### ✅ Task 1.3: Collection-Level Staking Stats
**Modified files:**
- `programs/nft-staking-core/src/instructions/stake.rs`
- `programs/nft-staking-core/src/instructions/unstake.rs`
- `programs/nft-staking-core/src/instructions/burn_staked_nft.rs`

- Tracks `total_staked` counter as a **Collection Attribute** (not in Config PDA)
- Uses `AddCollectionPluginV1CpiBuilder` / `UpdateCollectionPluginV1CpiBuilder`
- Increments on stake, decrements on unstake and burn
- Safe arithmetic (never goes below 0)

### Program Updates
**File:** `programs/nft-staking-core/src/lib.rs`

Added two new handlers:
```rust
pub fn claim_rewards(ctx: Context<ClaimRewards>) -> Result<()>
pub fn burn_staked_nft(ctx: Context<BurnStakedNft>) -> Result<()>
```

### Module Exports
**File:** `programs/nft-staking-core/src/instructions/mod.rs`

Added exports for new instructions.

### Test Suite
**File:** `tests/nft-staking-core.ts`

Extended with comprehensive tests including real chain state verification:
- Claim rewards without unstaking (verifies staked_at reset)
- Burn staked NFT (verifies NFT destroyed)
- Collection counter behavior (verifies total_staked: 1 → 0 → 1 → 2 → 1)
- Asset state verification (FreezeDelegate, BurnDelegate, staked attributes)

## Build Status

✅ **Program compiles successfully**

```
$ anchor build
Compiling nft-staking-core v0.1.0
Finished `release` profile [optimized] target(s)
```

**Program ID:** `7WqvEjCu3stqKKo5ucqGRqUcovPqY8H8s7R5iU3BrpSH`

## Test Results

✅ **9 passing (10s)** on Surfpool with Solana time travel

All tests include real assertions using `fetchAsset` / `fetchCollection`:
- Collection `total_staked` attribute values: 1, 0, 1, 2, 1
- Asset `staked="true"`, `FreezeDelegate frozen=true`, `BurnDelegate` present
- `staked_at` reset after claim (1796868507 → 1797559709)
- NFT burn verification (1-byte stub = Metaplex Core burn marker)
- Rewards = 80 tokens (8 days × 10 points/day) for unstake, claim, and burn

See `public/all-tests-passing.png` for full terminal output.

## Documentation

### Main Documentation
- **README.md** - Comprehensive project documentation with test output and transaction signatures
- **challenge.md** - Original assignment requirements (from starter)
- **SUBMISSION-SUMMARY.md** - This file

## Technical Details

### Dependencies
- anchor-lang: 0.32.1
- anchor-spl: 0.32.1
- mpl-core: 0.11.1 (with anchor features)
- @metaplex-foundation/mpl-core: 1.1.1 (TS)
- @metaplex-foundation/umi-bundle-defaults: 0.9.3 (TS)

### Key Implementation Features
- Proper PDA derivation for all accounts
- CPI calls to Metaplex Core for plugin management
- Overflow protection on all calculations
- Authority verification on all operations
- Signer seeds for cross-program invocations
- Collection-level attributes via MPL Core Collection Plugins

### Security Considerations
- Owner and update authority checks
- Freeze period validation
- Safe arithmetic operations
- Proper error handling
- **Double-claim prevention:** `claim_rewards` resets `staked_at` after minting

### Root Causes Fixed During Development

- **MPL Core Error 0x1**: Attempted `AddPluginV1CpiBuilder` on Collection. Solution: Use `AddCollectionPluginV1CpiBuilder` / `UpdateCollectionPluginV1CpiBuilder`.

- **MPL Core Error 0x1a (#26)**: Burn failed without BurnDelegate. Solution: Add BurnDelegate at stake time with `init_authority: PluginAuthority::UpdateAuthority`.

- **TransactionExpiredTimeoutError**: Blockhashes expired after `surfnet_timeTravel`. Solution: Wait for new slots and fresh blockhashes after time jumps.

## File Structure

```
week5-nft-staking/
├── programs/
│   └── nft-staking-core/
│       └── src/
│           ├── instructions/
│           │   ├── burn_staked_nft.rs (NEW)
│           │   ├── claim_rewards.rs (NEW)
│           │   ├── stake.rs (MODIFIED)
│           │   ├── unstake.rs (MODIFIED)
│           │   ├── mod.rs (UPDATED)
│           │   ├── create_collection.rs
│           │   ├── init_config.rs
│           │   └── mint_nft.rs
│           ├── state/
│           │   ├── config.rs
│           │   └── mod.rs
│           ├── errors.rs
│           └── lib.rs (UPDATED)
├── tests/
│   └── nft-staking-core.ts (UPDATED)
├── public/
│   └── all-tests-passing.png
├── Anchor.toml
├── package.json
├── README.md
├── challenge.md
└── SUBMISSION-SUMMARY.md
```

## Transaction Signatures (Surfpool Test Run)

```
Create: 3b6Pxrk3mMT5W5SbxVeu7ZvZQnpwzWfKYKossaSfL23KoPsC7fSWfSvh23UrhYJmMJBxQRAeW3vpbQrRGUcQzWRH
Mint: 3c5PobwHtoiuKz79tZqVzq1vxn8iYyT7H4zCVgGW5kYxyCVDbYQxG58yix7y1k6xrLLkq8CAYxpWz1neWd1v1fuS
Init: 4vHaEWH2Bkz7XqsXGzuQiSZoyf5qUnCWwKDHPa3cW8aUExzgrq8GMJHEHLLvnaEtsckrsTEw4TS78nFW2ZyuYBgy
Stake: VtEEFCQnPSuAJy3stU3LQNKn74ocfnFbM81uGHs2wdsCNSyfjz7P6Bszy2vLHfzgcFDuCC1k3fw11VE7oW8FW8Z
Unstake: 3iRAseiZAEsSmEwtAB1vBbcePrwLgoayz5M33JhRYccSLzSZ4W9hy4LdnzcwqemovS8CrAsUsir8MkbVMMG7zTMu
Mint2: 4DzDrHSmvF3xKwaKqrixRzNFerVCxEZpZ5B1sgqh238Am6VpBAim8STeoERfsZ4bnxHHNi2suuvXemRDqdWx2AYB
Stake2: 4RCZHhAw3eXeRAKaLjKuLRNd8b1aNbjgM3Lw58qbSmiquVhKWVM8KtsDMfMkavVG9TCN3UBntj5forkipD49W8H8
Claim: 5jABSZ7DdEwKCNmhH7hg28vjMrMspZojuY2qaqSdA6A4LBe8UY6wJ88D4oPxycmv1AvfjifshvUnMgeJ9MY5WjXn
Mint3: 3kbgRP5ofbdBimKkfPNsw1gkQ4YA57BkiyuSLAr6Lj56RjfV3WcTKhXeefPR25mmaJTMpGBkN7t2Hh1fSCWCvTgx
Stake3: KHmHAVZtanborEspEHSYAR8F6zmo7ags4TcM1T7vnXcVWWPrgyBRQgMCt4eUL4Uj9F5rsEMRfKJZ9Df3YTq2sfu
Burn: 33aztM4fZMeNiU1gi6rUM6KV2fRdSaBFUQ8znNyKjQjZRSpYX5ZgL6YgwhutvSqFnNQh2cnmUyFDi4Zr7znWuPWJ
```

## Verification Checklist

- ✅ All Task 1 requirements implemented
- ✅ Code compiles without errors
- ✅ All 9 tests passing with chain state verification
- ✅ Proper Anchor patterns followed
- ✅ CPI calls correctly implemented
- ✅ Authority checks in place
- ✅ Overflow protection added
- ✅ Clear documentation provided
- ✅ No keypairs or secrets committed
- ✅ `.gitignore` updated for security
- ✅ README explains everything
- ✅ Screenshot of passing tests included

## Assignment Status

✅ **COMPLETE**

All mandatory Task 1 requirements have been successfully implemented, tested with real chain state verification, and documented.

---

Week 5 Assignment - Turbin3 Q4 2026 Builders Cohort
