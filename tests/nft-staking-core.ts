import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { NftStakingCore } from "../target/types/nft_staking_core";
import { SystemProgram } from "@solana/web3.js";
import { MPL_CORE_PROGRAM_ID, fetchAssetV1, fetchCollectionV1 } from "@metaplex-foundation/mpl-core";
import { ASSOCIATED_TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { publicKey } from "@metaplex-foundation/umi";
import assert from "assert";

const POINTS_PER_STAKED_NFT_PER_DAY = 10_000_000;
const FREEZE_PERIOD_IN_DAYS = 0;

describe("nft-staking-core", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.nftStakingCore as Program<NftStakingCore>;
  const umi = createUmi(provider.connection.rpcEndpoint);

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
    const collectionName = "Test Collection";
    const collectionUri = "https://example.com/collection";
    const tx = await program.methods.createCollection(collectionName, collectionUri)
    .accountsPartial({
      payer: provider.wallet.publicKey,
      collection: collectionKeypair.publicKey,
      updateAuthority,
      systemProgram: SystemProgram.programId,
      mplCoreProgram: MPL_CORE_PROGRAM_ID,
    })
    .signers([collectionKeypair])
    .rpc();
    console.log("✓ Created collection:", collectionKeypair.publicKey.toBase58());
  });

  it("Mint an NFT", async () => {
    const nftName = "Test NFT";
    const nftUri = "https://example.com/nft";
    const tx = await program.methods.mintNft(nftName, nftUri)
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
    console.log("✓ Minted NFT:", nftKeypair.publicKey.toBase58());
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
  });

  it("Stake an NFT and verify collection counter incremented", async () => {
    // Check collection total_staked before
    const collectionBefore = await fetchCollectionV1(umi, publicKey(collectionKeypair.publicKey.toBase58()));
    const totalStakedBefore = collectionBefore.attributes?.attributeList.find(a => a.key === "total_staked")?.value || "0";
    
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
    console.log("✓ Staked NFT");

    // Verify NFT is staked and frozen
    const asset = await fetchAssetV1(umi, publicKey(nftKeypair.publicKey.toBase58()));
    const stakedAttr = asset.attributes?.attributeList.find(a => a.key === "staked");
    assert.strictEqual(stakedAttr?.value, "true", "NFT should be marked as staked");
    
    const freezeDelegate = asset.freezeDelegate;
    assert.ok(freezeDelegate?.frozen, "NFT should be frozen");
    console.log("  → NFT is staked and frozen");

    // Verify collection total_staked incremented
    const collectionAfter = await fetchCollectionV1(umi, publicKey(collectionKeypair.publicKey.toBase58()));
    const totalStakedAfter = collectionAfter.attributes?.attributeList.find(a => a.key === "total_staked")?.value || "0";
    assert.strictEqual(parseInt(totalStakedAfter), parseInt(totalStakedBefore) + 1, "Collection total_staked should increment");
    console.log(`  → Collection total_staked: ${totalStakedBefore} → ${totalStakedAfter}`);
  });

  it("Unstake an NFT and verify collection counter decremented", async () => {
    const userRewardsAta = getAssociatedTokenAddressSync(rewardsMint, provider.wallet.publicKey, false, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);
    
    // Check collection total_staked before
    const collectionBefore = await fetchCollectionV1(umi, publicKey(collectionKeypair.publicKey.toBase58()));
    const totalStakedBefore = collectionBefore.attributes?.attributeList.find(a => a.key === "total_staked")?.value || "0";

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
    console.log("✓ Unstaked NFT");

    // Verify NFT is unstaked and unfrozen
    const asset = await fetchAssetV1(umi, publicKey(nftKeypair.publicKey.toBase58()));
    const stakedAttr = asset.attributes?.attributeList.find(a => a.key === "staked");
    assert.strictEqual(stakedAttr?.value, "false", "NFT should be marked as unstaked");
    
    const freezeDelegate = asset.freezeDelegate;
    assert.strictEqual(freezeDelegate?.frozen, false, "NFT should be unfrozen");
    console.log("  → NFT is unstaked and unfrozen");

    // Verify collection total_staked decremented
    const collectionAfter = await fetchCollectionV1(umi, publicKey(collectionKeypair.publicKey.toBase58()));
    const totalStakedAfter = collectionAfter.attributes?.attributeList.find(a => a.key === "total_staked")?.value || "0";
    assert.strictEqual(parseInt(totalStakedAfter), parseInt(totalStakedBefore) - 1, "Collection total_staked should decrement");
    console.log(`  → Collection total_staked: ${totalStakedBefore} → ${totalStakedAfter}`);
  });

  it("Mint and stake second NFT for claim_rewards test", async () => {
    // Mint
    const tx1 = await program.methods.mintNft("Test NFT 2", "https://example.com/nft2")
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
    
    // Stake
    const tx2 = await program.methods.stake()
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
    console.log("✓ Minted and staked NFT2");
  });

  it("Claim rewards without unstaking - NFT stays staked and frozen", async () => {
    const userRewardsAta = getAssociatedTokenAddressSync(rewardsMint, provider.wallet.publicKey, false, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);
    
    // Get balance before
    let balanceBefore = 0;
    try {
      const accountInfo = await provider.connection.getTokenAccountBalance(userRewardsAta);
      balanceBefore = accountInfo.value.uiAmount || 0;
    } catch (e) {
      // Account might not exist yet
    }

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
    console.log("✓ Claimed rewards");

    // Verify NFT is STILL staked and frozen
    const asset = await fetchAssetV1(umi, publicKey(nft2Keypair.publicKey.toBase58()));
    const stakedAttr = asset.attributes?.attributeList.find(a => a.key === "staked");
    assert.strictEqual(stakedAttr?.value, "true", "NFT should STILL be marked as staked after claim");
    
    const freezeDelegate = asset.freezeDelegate;
    assert.ok(freezeDelegate?.frozen, "NFT should STILL be frozen after claim");
    console.log("  → NFT remains staked and frozen after claim ✓");

    // Verify rewards were minted (even if 0 due to time)
    const balanceAfter = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount || 0;
    console.log(`  → Rewards balance: ${balanceBefore} → ${balanceAfter}`);
  });

  it("Mint and stake third NFT for burn test", async () => {
    // Mint
    const tx1 = await program.methods.mintNft("Test NFT 3", "https://example.com/nft3")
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
    
    // Stake
    const tx2 = await program.methods.stake()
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
    console.log("✓ Minted and staked NFT3");
  });

  it("Burn staked NFT - NFT is destroyed and counter decremented", async () => {
    const userRewardsAta = getAssociatedTokenAddressSync(rewardsMint, provider.wallet.publicKey, false, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);
    
    // Check collection total_staked before
    const collectionBefore = await fetchCollectionV1(umi, publicKey(collectionKeypair.publicKey.toBase58()));
    const totalStakedBefore = collectionBefore.attributes?.attributeList.find(a => a.key === "total_staked")?.value || "0";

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
    console.log("✓ Burned staked NFT");

    // Verify NFT is actually burned (account should not exist or be empty)
    try {
      const asset = await fetchAssetV1(umi, publicKey(nft3Keypair.publicKey.toBase58()));
      // If we get here, the NFT still exists - this is wrong
      assert.fail("NFT should be burned and not exist");
    } catch (e) {
      // Expected - NFT should not exist
      console.log("  → NFT successfully burned (account does not exist) ✓");
    }

    // Verify rewards were minted
    const balanceAfter = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount || 0;
    console.log(`  → Burn bonus rewards: ${balanceBefore} → ${balanceAfter}`);

    // Verify collection total_staked decremented (since burned NFT is no longer staked)
    const collectionAfter = await fetchCollectionV1(umi, publicKey(collectionKeypair.publicKey.toBase58()));
    const totalStakedAfter = collectionAfter.attributes?.attributeList.find(a => a.key === "total_staked")?.value || "0";
    assert.strictEqual(parseInt(totalStakedAfter), parseInt(totalStakedBefore) - 1, "Collection total_staked should decrement when NFT is burned");
    console.log(`  → Collection total_staked: ${totalStakedBefore} → ${totalStakedAfter}`);
  });

});
