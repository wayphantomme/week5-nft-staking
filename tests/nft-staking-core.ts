import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { NftStakingCore } from "../target/types/nft_staking_core";
import { SystemProgram } from "@solana/web3.js";
import { MPL_CORE_PROGRAM_ID, fetchAsset, fetchCollection } from "@metaplex-foundation/mpl-core";
import { ASSOCIATED_TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { publicKey } from "@metaplex-foundation/umi";
import assert from "assert";

const POINTS_PER_STAKED_NFT_PER_DAY = 10_000_000;
const FREEZE_PERIOD_IN_DAYS = 7;

/**
 * Helper function to advance time with surfnet_timeTravel RPC method
 * Reads Surfpool's current clock before jumping, waits for new slots after
 */
async function advanceTime(connection: anchor.web3.Connection, seconds: number): Promise<void> {
  // Get current slot and its blockTime from Surfpool
  const currentSlot = await connection.getSlot("confirmed");
  const currentBlockTime = await connection.getBlockTime(currentSlot);
  
  if (!currentBlockTime) {
    throw new Error("Could not get current block time from Surfpool");
  }
  
  // Convert to milliseconds and advance
  const currentTimeMs = currentBlockTime * 1000;
  const newTimeMs = currentTimeMs + (seconds * 1000);
  
  const rpcResponse = await fetch(connection.rpcEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "surfnet_timeTravel",
      params: [{ absoluteTimestamp: newTimeMs }],
    }),
  });

  const result = await rpcResponse.json() as { error?: any; result?: any };
  if (result.error) {
    throw new Error(`Time travel failed: ${JSON.stringify(result.error)}`);
  }
  
  console.log(`    ⏰ Jumped ${seconds / 86400} days (${seconds}s): ${currentTimeMs} → ${newTimeMs}`);
  
  // Wait for new slots to be produced so blockhashes are fresh
  // After time jump, old blockhashes are expired
  await new Promise((resolve) => setTimeout(resolve, 2000));
  
  // Ensure a new slot has been produced by polling
  const startSlot = await connection.getSlot("confirmed");
  for (let i = 0; i < 10; i++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const newSlot = await connection.getSlot("confirmed");
    if (newSlot > startSlot) {
      console.log(`    ✓ New slots produced (${startSlot} → ${newSlot})`);
      break;
    }
  }
  
  // Get fresh blockhash to ensure it's valid
  await connection.getLatestBlockhash("confirmed");
}

/**
 * Helper to read collection total_staked attribute from chain
 */
async function getCollectionTotalStaked(connection: anchor.web3.Connection, collectionAddr: anchor.web3.PublicKey): Promise<number> {
  const umi = createUmi(connection.rpcEndpoint);
  const collection = await fetchCollection(umi, publicKey(collectionAddr.toBase58()));
  
  const attr = collection.attributes?.attributeList.find(a => a.key === "total_staked");
  return attr ? parseInt(attr.value) : 0;
}

describe("nft-staking-core", () => {
  const provider = anchor.AnchorProvider.env();
  // Set larger timeout for Surfpool after time jumps (blockhash refresh needed)
  provider.opts.skipPreflight = false;
  provider.opts.commitment = "confirmed";
  provider.opts.preflightCommitment = "confirmed";
  anchor.setProvider(provider);

  const program = anchor.workspace.nftStakingCore as Program<NftStakingCore>;

  const collectionKeypair = anchor.web3.Keypair.generate();
  const updateAuthority = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("update_authority"), collectionKeypair.publicKey.toBuffer()],
    program.programId
  )[0];

  const nftKeypair = anchor.web3.Keypair.generate();
  const nft2Keypair = anchor.web3.Keypair.generate();
  const nft3Keypair = anchor.web3.Keypair.generate();

  const config = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("config"), collectionKeypair.publicKey.toBuffer()],
    program.programId
  )[0];

  const rewardsMint = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("rewards"), config.toBuffer()],
    program.programId
  )[0];

  it("Create a collection", async () => {
    const tx = await program.methods.createCollection("Test Collection", "https://example.com/collection")
    .accountsPartial({
      payer: provider.wallet.publicKey,
      collection: collectionKeypair.publicKey,
      updateAuthority,
      systemProgram: SystemProgram.programId,
      mplCoreProgram: MPL_CORE_PROGRAM_ID,
    })
    .signers([collectionKeypair])
    .rpc();
    console.log("✓ Created collection");
    console.log(`  TX: ${tx}`);
  });

  it("Mint an NFT", async () => {
    const tx = await program.methods.mintNft("Test NFT", "https://example.com/nft")
    .accountsPartial({
      user: provider.wallet.publicKey,
      nft: nftKeypair.publicKey,
      collection: collectionKeypair.publicKey,
      updateAuthority,
      systemProgram: SystemProgram.programId,
      mplCoreProgram: MPL_CORE_PROGRAM_ID,
    })
    .signers([nftKeypair])
    .rpc();
    console.log("✓ Minted NFT");
    console.log(`  TX: ${tx}`);
  });

  it("Initialize stake config", async () => {
    const tx = await program.methods.initializeConfig(POINTS_PER_STAKED_NFT_PER_DAY, FREEZE_PERIOD_IN_DAYS)
    .accountsPartial({
      admin: provider.wallet.publicKey,
      collection: collectionKeypair.publicKey,
      updateAuthority,
      config,
      rewardsMint,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();
    console.log("✓ Initialized config");
    console.log(`  TX: ${tx}`);
  });

  it("Stake an NFT - increments collection counter", async () => {
    const tx = await program.methods.stake()
    .accountsPartial({
      user: provider.wallet.publicKey,
      updateAuthority,
      config,
      nft: nftKeypair.publicKey,
      collection: collectionKeypair.publicKey,
      systemProgram: SystemProgram.programId,
      mplCoreProgram: MPL_CORE_PROGRAM_ID,
    })
    .rpc();
    console.log("✓ Staked NFT (collection total_staked incremented)");
    console.log(`  TX: ${tx}`);
    
    // Assert collection total_staked = 1
    const totalStaked = await getCollectionTotalStaked(provider.connection, collectionKeypair.publicKey);
    console.log(`  → Collection total_staked: ${totalStaked}`);
    assert.strictEqual(totalStaked, 1, "Collection total_staked should be 1");
    
    // Assert asset has staked attribute and plugins
    const umi = createUmi(provider.connection.rpcEndpoint);
    const asset = await fetchAsset(umi, publicKey(nftKeypair.publicKey.toBase58()));
    const stakedAttr = asset.attributes?.attributeList.find(a => a.key === "staked");
    assert.strictEqual(stakedAttr?.value, "true", "Asset should have staked=true");
    
    const freezePlugin = asset.freezeDelegate;
    assert.ok(freezePlugin, "Asset should have FreezeDelegate");
    assert.strictEqual(freezePlugin.frozen, true, "FreezeDelegate should be frozen");
    
    const burnPlugin = asset.burnDelegate;
    assert.ok(burnPlugin, "Asset should have BurnDelegate");
  });

  it("Unstake an NFT - decrements collection counter", async () => {
    // Jump 8 days forward
    await advanceTime(provider.connection, 8 * 24 * 60 * 60);
    
    const userRewardsAta = getAssociatedTokenAddressSync(rewardsMint, provider.wallet.publicKey, false, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);

    const tx = await program.methods.unstake()
    .accountsPartial({
      user: provider.wallet.publicKey,
      updateAuthority,
      config,
      rewardsMint,
      userRewardsAta,
      nft: nftKeypair.publicKey,
      collection: collectionKeypair.publicKey,
      mplCoreProgram: MPL_CORE_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    })
    .rpc();
    console.log("✓ Unstaked NFT (collection total_staked decremented)");
    console.log(`  TX: ${tx}`);
    
    const balance = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount;
    const expectedRewards = 8 * (POINTS_PER_STAKED_NFT_PER_DAY / 1_000_000);
    console.log(`  → Rewards minted: ${balance} (expected: ${expectedRewards})`);
    assert.ok(balance && balance > 0, "Rewards should be > 0");
    assert.strictEqual(balance, expectedRewards, "Rewards should equal 8 days * points_per_stake");
    
    // Assert collection total_staked = 0
    const totalStaked = await getCollectionTotalStaked(provider.connection, collectionKeypair.publicKey);
    console.log(`  → Collection total_staked: ${totalStaked}`);
    assert.strictEqual(totalStaked, 0, "Collection total_staked should be 0 after unstake");
  });

  it("Mint and stake second NFT for claim_rewards test", async () => {
    const mintTx = await program.methods.mintNft("Test NFT 2", "https://example.com/nft2")
    .accountsPartial({
      user: provider.wallet.publicKey,
      nft: nft2Keypair.publicKey,
      collection: collectionKeypair.publicKey,
      updateAuthority,
      systemProgram: SystemProgram.programId,
      mplCoreProgram: MPL_CORE_PROGRAM_ID,
    })
    .signers([nft2Keypair])
    .rpc();
    console.log(`  Mint TX: ${mintTx}`);
    
    const stakeTx = await program.methods.stake()
    .accountsPartial({
      user: provider.wallet.publicKey,
      updateAuthority,
      config,
      nft: nft2Keypair.publicKey,
      collection: collectionKeypair.publicKey,
      systemProgram: SystemProgram.programId,
      mplCoreProgram: MPL_CORE_PROGRAM_ID,
    })
    .rpc();
    console.log("✓ Minted and staked NFT2 (collection total_staked incremented)");
    console.log(`  Stake TX: ${stakeTx}`);
    
    // Assert collection total_staked = 1
    const totalStaked = await getCollectionTotalStaked(provider.connection, collectionKeypair.publicKey);
    console.log(`  → Collection total_staked: ${totalStaked}`);
    assert.strictEqual(totalStaked, 1, "Collection total_staked should be 1");
  });

  it("Claim rewards without unstaking - NFT stays staked and frozen", async () => {
    // Get staked_at before claim
    const umi = createUmi(provider.connection.rpcEndpoint);
    const assetBefore = await fetchAsset(umi, publicKey(nft2Keypair.publicKey.toBase58()));
    const stakedAtBefore = assetBefore.attributes?.attributeList.find(a => a.key === "staked_at")?.value;
    
    // Jump 8 days forward
    await advanceTime(provider.connection, 8 * 24 * 60 * 60);
    
    const userRewardsAta = getAssociatedTokenAddressSync(rewardsMint, provider.wallet.publicKey, false, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);
    
    const balanceBefore = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount || 0;

    const tx = await program.methods.claimRewards()
    .accountsPartial({
      user: provider.wallet.publicKey,
      updateAuthority,
      config,
      rewardsMint,
      userRewardsAta,
      nft: nft2Keypair.publicKey,
      collection: collectionKeypair.publicKey,
      mplCoreProgram: MPL_CORE_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    })
    .rpc();
    console.log("✓ Claimed rewards (NFT remains staked)");
    console.log(`  TX: ${tx}`);
    
    const balanceAfter = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount || 0;
    const claimed = balanceAfter - balanceBefore;
    const expectedRewards = 8 * (POINTS_PER_STAKED_NFT_PER_DAY / 1_000_000);
    console.log(`  → Rewards claimed: ${claimed} (expected: ${expectedRewards})`);
    assert.ok(claimed > 0, "Claimed rewards should be > 0");
    assert.strictEqual(claimed, expectedRewards, "Claimed should equal 8 days * points_per_stake");
    
    // Assert NFT stays staked and frozen
    const assetAfter = await fetchAsset(umi, publicKey(nft2Keypair.publicKey.toBase58()));
    const stakedAfter = assetAfter.attributes?.attributeList.find(a => a.key === "staked")?.value;
    const stakedAtAfter = assetAfter.attributes?.attributeList.find(a => a.key === "staked_at")?.value;
    
    assert.strictEqual(stakedAfter, "true", "Asset should still be staked after claim");
    assert.strictEqual(assetAfter.freezeDelegate?.frozen, true, "Asset should still be frozen after claim");
    
    // CRITICAL: staked_at must be reset to prevent double claiming
    assert.ok(stakedAtAfter, "staked_at should exist after claim");
    assert.notStrictEqual(stakedAtAfter, stakedAtBefore, "staked_at must be reset to prevent double claiming");
    console.log(`  → staked_at reset: ${stakedAtBefore} → ${stakedAtAfter} (prevents double claim)`);
    
    // Assert collection total_staked = 1 (NFT2 still staked)
    const totalStaked = await getCollectionTotalStaked(provider.connection, collectionKeypair.publicKey);
    console.log(`  → Collection total_staked: ${totalStaked}`);
    assert.strictEqual(totalStaked, 1, "Collection total_staked should still be 1");
  });

  it("Mint and stake third NFT for burn test", async () => {
    const mintTx = await program.methods.mintNft("Test NFT 3", "https://example.com/nft3")
    .accountsPartial({
      user: provider.wallet.publicKey,
      nft: nft3Keypair.publicKey,
      collection: collectionKeypair.publicKey,
      updateAuthority,
      systemProgram: SystemProgram.programId,
      mplCoreProgram: MPL_CORE_PROGRAM_ID,
    })
    .signers([nft3Keypair])
    .rpc();
    console.log(`  Mint TX: ${mintTx}`);
    
    const stakeTx = await program.methods.stake()
    .accountsPartial({
      user: provider.wallet.publicKey,
      updateAuthority,
      config,
      nft: nft3Keypair.publicKey,
      collection: collectionKeypair.publicKey,
      systemProgram: SystemProgram.programId,
      mplCoreProgram: MPL_CORE_PROGRAM_ID,
    })
    .rpc();
    console.log("✓ Minted and staked NFT3 (collection total_staked incremented)");
    console.log(`  Stake TX: ${stakeTx}`);
    
    // Assert collection total_staked = 2 (NFT2 + NFT3)
    const totalStaked = await getCollectionTotalStaked(provider.connection, collectionKeypair.publicKey);
    console.log(`  → Collection total_staked: ${totalStaked}`);
    assert.strictEqual(totalStaked, 2, "Collection total_staked should be 2");
  });

  it("Burn staked NFT - NFT destroyed, counter decremented", async () => {
    // Jump 8 days forward
    await advanceTime(provider.connection, 8 * 24 * 60 * 60);
    
    const userRewardsAta = getAssociatedTokenAddressSync(rewardsMint, provider.wallet.publicKey, false, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);
    const balanceBefore = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount || 0;

    const tx = await program.methods.burnStakedNft()
    .accountsPartial({
      user: provider.wallet.publicKey,
      updateAuthority,
      config,
      rewardsMint,
      userRewardsAta,
      nft: nft3Keypair.publicKey,
      collection: collectionKeypair.publicKey,
      mplCoreProgram: MPL_CORE_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    })
    .rpc();
    console.log("✓ Burned staked NFT (collection total_staked decremented)");
    console.log(`  TX: ${tx}`);
    
    const balanceAfter = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount || 0;
    const burnRewards = balanceAfter - balanceBefore;
    const expectedRewards = 8 * (POINTS_PER_STAKED_NFT_PER_DAY / 1_000_000);
    console.log(`  → Burn rewards: ${burnRewards} (expected: ${expectedRewards})`);
    assert.ok(burnRewards > 0, "Burn rewards should be > 0");
    assert.strictEqual(burnRewards, expectedRewards, "Burn should equal 8 days * points_per_stake");
    
    // Verify NFT is burned (Metaplex Core leaves a 1-byte stub with discriminator 0x01)
    const accountInfo = await provider.connection.getAccountInfo(nft3Keypair.publicKey);
    assert.ok(accountInfo, "Account should exist as stub");
    assert.ok(accountInfo.data.length <= 1, "NFT data should be minimal after burn (Core burn stub)");
    console.log(`  → Verified: NFT burned (data cleared, ${accountInfo.data.length} bytes)`);
    
    // Assert collection total_staked = 1 (only NFT2 remains staked)
    const totalStaked = await getCollectionTotalStaked(provider.connection, collectionKeypair.publicKey);
    console.log(`  → Collection total_staked: ${totalStaked}`);
    assert.strictEqual(totalStaked, 1, "Collection total_staked should be 1 after burn");
  });
});
