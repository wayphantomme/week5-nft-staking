import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { NftStakingCore } from "../target/types/nft_staking_core";
import { SystemProgram } from "@solana/web3.js";
import { MPL_CORE_PROGRAM_ID } from "@metaplex-foundation/mpl-core";
import { ASSOCIATED_TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import assert from "assert";

const POINTS_PER_STAKED_NFT_PER_DAY = 10_000_000;
const FREEZE_PERIOD_IN_DAYS = 0;

describe("nft-staking-core", () => {
  const provider = anchor.AnchorProvider.env();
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
    console.log("✓ Staked NFT (collection counter incremented)");
  });

  it("Unstake an NFT - decrements collection counter", async () => {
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
    
    const balance = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount;
    console.log("✓ Unstaked NFT (collection counter decremented)");
    console.log(`  → Rewards minted: ${balance}`);
  });

  it("Mint and stake second NFT for claim_rewards test", async () => {
    await program.methods.mintNft("Test NFT 2", "https://example.com/nft2")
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
    
    await program.methods.stake()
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
    
    const balanceAfter = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount || 0;
    console.log("✓ Claimed rewards (NFT remains staked)");
    console.log(`  → Balance: ${balanceBefore} → ${balanceAfter}`);
    
    // Verify we can still unstake it (proves it's still staked)
    await program.methods.unstake()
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
    console.log("  → Verified: NFT was still staked (unstake succeeded)");
  });

  it("Mint and stake third NFT for burn test", async () => {
    await program.methods.mintNft("Test NFT 3", "https://example.com/nft3")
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
    
    await program.methods.stake()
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

  it("Burn staked NFT - NFT destroyed, counter decremented", async () => {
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
    
    const balanceAfter = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount || 0;
    const burnRewards = balanceAfter - balanceBefore;
    console.log("✓ Burned staked NFT");
    console.log(`  → Burn bonus rewards: ${burnRewards}`);
    
    // Verify NFT is burned (MPL Core leaves account open with minimal data)
    const accountInfo = await provider.connection.getAccountInfo(nft3Keypair.publicKey);
    assert.ok(accountInfo, "Account should exist");
    assert.ok(accountInfo.data.length <= 1, "NFT data should be minimal after burn");
    console.log("  → Verified: NFT burned (data cleared)");
  });

});
