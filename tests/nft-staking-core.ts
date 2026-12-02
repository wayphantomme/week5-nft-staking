import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { NftStakingCore } from "../target/types/nft_staking_core";
import { SystemProgram } from "@solana/web3.js";
import { MPL_CORE_PROGRAM_ID } from "@metaplex-foundation/mpl-core";
import { ASSOCIATED_TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";

const MILLISECONDS_PER_DAY = 86400000;
const POINTS_PER_STAKED_NFT_PER_DAY = 10_000_000;
const FREEZE_PERIOD_IN_DAYS = 7;
const TIME_TRAVEL_IN_DAYS = 8;

describe("nft-staking-core", () => {
  // Configure the client to use the local cluster.
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.nftStakingCore as Program<NftStakingCore>;

  // Generate a keypair for the collection
  const collectionKeypair = anchor.web3.Keypair.generate();

  // Find the update authority for the collection (PDA)
  const updateAuthority = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("update_authority"), collectionKeypair.publicKey.toBuffer()],
    program.programId
  )[0];

  // Generate a keypair for the nft asset
  const nftKeypair = anchor.web3.Keypair.generate();

  // Find the config account (PDA)
  const config = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("config"), collectionKeypair.publicKey.toBuffer()],
    program.programId
  )[0];

  // Find the rewards mint account (PDA)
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
    console.log("\nYour transaction signature", tx);
    console.log("Collection address", collectionKeypair.publicKey.toBase58());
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
    console.log("\nYour transaction signature", tx);
    console.log("NFT address", nftKeypair.publicKey.toBase58());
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
    console.log("\nYour transaction signature", tx);
    console.log("Config address", config.toBase58());
    console.log("Points per staked NFT per day", POINTS_PER_STAKED_NFT_PER_DAY);
    console.log("Freeze period in days", FREEZE_PERIOD_IN_DAYS);
    console.log("Rewards mint address", rewardsMint.toBase58());
  });

  it("Stake an NFT", async () => {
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
    console.log("\nYour transaction signature", tx);
  });

  /**
   * Helper function to advance time by warping slots
   * Each slot is approximately 400ms, so we calculate the number of slots to advance
   */
  async function advanceTime(daysToAdvance: number): Promise<void> {
    const currentSlot = await provider.connection.getSlot();
    // Approximate: 86400 seconds per day, 0.4 seconds per slot = 216000 slots per day
    const slotsPerDay = 216000;
    const slotsToAdvance = daysToAdvance * slotsPerDay;
    
    const rpcResponse = await fetch(provider.connection.rpcEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "warpToSlot",
        params: [currentSlot + slotsToAdvance],
      }),
    });

    const result = await rpcResponse.json() as { error?: any; result?: any };
    if (result.error) {
      throw new Error(`Time warp failed: ${JSON.stringify(result.error)}`);
    }
    
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }

  it("Time travel to the future", async () => {
    await advanceTime(TIME_TRAVEL_IN_DAYS);
    console.log("\nTime traveled in days", TIME_TRAVEL_IN_DAYS)
  });

  it("Unstake an NFT", async () => {
    // Get the user rewards ATA account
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
    console.log("\nYour transaction signature", tx);
    console.log("User rewards balance", (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount);
  });

  // Additional tests for new instructions
  const nft2Keypair = anchor.web3.Keypair.generate();
  const nft3Keypair = anchor.web3.Keypair.generate();

  it("Mint a second NFT for claim_rewards test", async () => {
    const nftName = "Test NFT 2";
    const nftUri = "https://example.com/nft2";
    const tx = await program.methods.mintNft(nftName, nftUri)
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
    console.log("\nYour transaction signature", tx);
    console.log("NFT2 address", nft2Keypair.publicKey.toBase58());
  });

  it("Stake the second NFT", async () => {
    const tx = await program.methods.stake()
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
    console.log("\nYour transaction signature", tx);
  });

  it("Time travel again for claim_rewards", async () => {
    await advanceTime(TIME_TRAVEL_IN_DAYS);
    console.log("\nTime traveled in days", TIME_TRAVEL_IN_DAYS)
  });

  it("Claim rewards without unstaking", async () => {
    const userRewardsAta = getAssociatedTokenAddressSync(rewardsMint, provider.wallet.publicKey, false, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);
    const balanceBefore = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount;
    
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
    console.log("\nYour transaction signature", tx);
    
    const balanceAfter = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount;
    console.log("User rewards balance before claim:", balanceBefore);
    console.log("User rewards balance after claim:", balanceAfter);
    console.log("Rewards claimed:", balanceAfter - balanceBefore);
  });

  it("Mint a third NFT for burn test", async () => {
    const nftName = "Test NFT 3";
    const nftUri = "https://example.com/nft3";
    const tx = await program.methods.mintNft(nftName, nftUri)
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
    console.log("\nYour transaction signature", tx);
    console.log("NFT3 address", nft3Keypair.publicKey.toBase58());
  });

  it("Stake the third NFT", async () => {
    const tx = await program.methods.stake()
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
    console.log("\nYour transaction signature", tx);
  });

  it("Time travel again for burn test", async () => {
    await advanceTime(TIME_TRAVEL_IN_DAYS);
    console.log("\nTime traveled in days", TIME_TRAVEL_IN_DAYS)
  });

  it("Burn staked NFT for bonus rewards", async () => {
    const userRewardsAta = getAssociatedTokenAddressSync(rewardsMint, provider.wallet.publicKey, false, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);
    const balanceBefore = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount;
    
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
    console.log("\nYour transaction signature", tx);
    
    const balanceAfter = (await provider.connection.getTokenAccountBalance(userRewardsAta)).value.uiAmount;
    console.log("User rewards balance before burn:", balanceBefore);
    console.log("User rewards balance after burn:", balanceAfter);
    console.log("Burn bonus rewards:", balanceAfter - balanceBefore);
  });

});
