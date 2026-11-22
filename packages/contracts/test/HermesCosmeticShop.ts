import { expect } from "chai";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { ethers, fhevm } from "hardhat";
import type {
  DemoUSDCTest,
  HermesCosmeticShop,
  HermesRankedEscrow,
} from "../types";

const price = 1_000_007n;
const contribution = price / 2n;
const types = {
  RankedSession: [
    { name: "pilot", type: "address" },
    { name: "relayer", type: "address" },
    { name: "ruleset", type: "bytes32" },
    { name: "nonce", type: "bytes32" },
    { name: "expiresAt", type: "uint64" },
    { name: "maxAttempts", type: "uint8" },
  ],
};

describe("Hermes cosmetic shop and weekly prizes", () => {
  let game: HermesRankedEscrow;
  let shop: HermesCosmeticShop;
  let token: DemoUSDCTest;
  let relayer: HardhatEthersSigner;
  let submitter: HardhatEthersSigner;
  let buyer: HardhatEthersSigner;
  let treasury: HardhatEthersSigner;
  let pilots: HardhatEthersSigner[];
  let week: bigint;
  let gameAddress: string;
  let shopAddress: string;

  beforeEach(async () => {
    [relayer, submitter, buyer, treasury, ...pilots] =
      await ethers.getSigners();
    const period = 7 * 86_400;
    await time.increaseTo(
      (Math.floor((await time.latest()) / period) + 1) * period + 60,
    );
    token = await (await ethers.getContractFactory("DemoUSDCTest")).deploy(6);
    game = await (
      await ethers.getContractFactory("HermesRankedEscrow")
    ).deploy(relayer.address, submitter.address, await token.getAddress());
    gameAddress = await game.getAddress();
    shop = await (
      await ethers.getContractFactory("HermesCosmeticShop")
    ).deploy(gameAddress, await token.getAddress(), treasury.address, price);
    shopAddress = await shop.getAddress();
    week = await game.currentWeek();
    await token.mint(buyer.address, price * 12n);
    await token.connect(buyer).approve(shopAddress, price * 10n);
  });

  it("can fund the active ranked board independently of the reveal escrow deployment", async () => {
    const ranked = await (
      await ethers.getContractFactory("HermesRanked")
    ).deploy(relayer.address, submitter.address);
    const rankedAddress = await ranked.getAddress();
    const standalone = await (
      await ethers.getContractFactory("HermesCosmeticShop")
    ).deploy(rankedAddress, await token.getAddress(), treasury.address, price);
    await token.connect(buyer).approve(await standalone.getAddress(), price);
    await standalone.connect(buyer).buyCosmetic(1);
    expect(await standalone.ranked()).to.equal(rankedAddress);
    expect((await standalone.getPool(week)).funded).to.equal(contribution);
    expect(await token.balanceOf(gameAddress)).to.equal(0n);
  });

  async function score(pilot: HardhatEthersSigner, scoreValue: number) {
    const key = ethers.id(pilot.address);
    const permit = {
      pilot: pilot.address,
      relayer: relayer.address,
      ruleset: await game.RULESET(),
      nonce: key,
      expiresAt: (await time.latest()) + 75,
      maxAttempts: 1,
    };
    const signature = await pilot.signTypedData(
      {
        name: "Hermes Ranked",
        version: "1",
        chainId: (await ethers.provider.getNetwork()).chainId,
        verifyingContract: gameAddress,
      },
      types,
      permit,
    );
    await game.connect(relayer).startWeeklyRun(week, key, permit, signature);
    const snapshot = await game.runByRequest(pilot.address, key);
    const input = await fhevm
      .createEncryptedInput(gameAddress, submitter.address)
      .add16(scoreValue)
      .encrypt();
    await game
      .connect(submitter)
      .recordScore(snapshot, input.handles[0], input.inputProof);
    return snapshot;
  }

  async function finalize(id = week) {
    const board = await game.getWeek(id);
    if (BigInt(await time.latest()) < board.submissionDeadline)
      await time.increaseTo(board.submissionDeadline);
    for (
      let cursor = 0;
      cursor < Math.max(Number(board.participants), 1);
      cursor++
    )
      await game.advanceWeek(id, cursor);
    const proof = await fhevm.publicDecrypt(
      Array.from(await game.weeklyProofHandles(id)),
    );
    await game.finalizeWeek(
      id,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    );
  }

  it("sells ten separate liveries and rounds the pool share down on each exact purchase", async () => {
    expect(await shop.COSMETIC_COUNT()).to.equal(10);
    for (let id = 1; id <= 10; id++) {
      await expect(shop.connect(buyer).buyCosmetic(id))
        .to.emit(shop, "CosmeticPurchased")
        .withArgs(buyer.address, id, week, price, contribution);
      expect(await shop.ownsCosmetic(buyer.address, id)).to.equal(true);
    }
    expect(await shop.equippedCosmetic(buyer.address)).to.equal(10);
    await shop.connect(buyer).equipCosmetic(1);
    expect(await shop.equippedCosmetic(buyer.address)).to.equal(1);
    await shop.connect(buyer).equipCosmetic(0);
    expect(await shop.equippedCosmetic(buyer.address)).to.equal(0);
    await expect(
      shop.connect(pilots[0]).equipCosmetic(1),
    ).to.be.revertedWithCustomError(shop, "CosmeticNotOwned");
    await expect(
      shop.connect(buyer).buyCosmetic(11),
    ).to.be.revertedWithCustomError(shop, "InvalidCosmetic");
    await expect(
      shop.connect(buyer).buyCosmetic(1),
    ).to.be.revertedWithCustomError(shop, "CosmeticAlreadyOwned");
    expect((await shop.getPool(week)).funded).to.equal(contribution * 10n);
    expect(await token.balanceOf(treasury.address)).to.equal(
      (price - contribution) * 10n,
    );
    expect(await token.balanceOf(shopAddress)).to.equal(
      await shop.unallocatedPoolFunds(),
    );
    expect(await shop.outstandingPrizeFunds()).to.equal(0);
    expect(await game.runCount()).to.equal(0);
  });

  it("credits purchases by execution time and freezes the old period at the exact rollover", async () => {
    const cutoff = (await game.getWeek(week)).entryDeadline;
    await time.setNextBlockTimestamp(cutoff - 1n);
    await shop.connect(buyer).buyCosmetic(1);
    await time.setNextBlockTimestamp(cutoff);
    await expect(shop.connect(buyer).buyCosmetic(2))
      .to.emit(shop, "CosmeticPurchased")
      .withArgs(buyer.address, 2, week + 1n, price, contribution);
    expect((await shop.getPool(week)).funded).to.equal(contribution);
    expect((await shop.getPool(week + 1n)).funded).to.equal(contribution);
    await expect(shop.allocateWeek(week)).to.be.revertedWithCustomError(
      shop,
      "WeekNotFinalized",
    );
    await expect(shop.allocateWeek(week + 1n)).to.be.revertedWithCustomError(
      shop,
      "WeekStillOpen",
    );
  });

  it("reserves floor-rounded shares for the verified podium and isolates claims from reveal escrow", async () => {
    const snapshot = await score(pilots[0], 100);
    await score(pilots[1], 70);
    await score(pilots[2], 30);
    await shop.connect(buyer).buyCosmetic(1);
    await finalize();
    await shop.allocateWeek(week);
    const expected = [50n, 30n, 20n].map(
      (percent) => (contribution * percent) / 100n,
    );
    const reserved = expected.reduce((sum, amount) => sum + amount, 0n);
    const pool = await shop.getPool(week);
    expect(pool.reserved).to.equal(reserved);
    expect(pool.rolledForward).to.equal(contribution - reserved);
    expect(await shop.unallocatedPoolFunds()).to.equal(contribution - reserved);
    expect(await shop.outstandingPrizeFunds()).to.equal(reserved);
    await token.connect(buyer).approve(gameAddress, 1_000_000n);
    await game.connect(buyer).openReveal(snapshot, (await time.latest()) + 60);
    await expect(
      shop.connect(buyer).claimPrize(week),
    ).to.be.revertedWithCustomError(shop, "PrizeUnavailable");
    for (const [index, amount] of expected.entries()) {
      await expect(shop.connect(pilots[index]).claimPrize(week))
        .to.emit(shop, "PrizeClaimed")
        .withArgs(week, pilots[index].address, amount);
      await expect(
        shop.connect(pilots[index]).claimPrize(week),
      ).to.be.revertedWithCustomError(shop, "PrizeUnavailable");
      expect(await token.balanceOf(pilots[index].address)).to.equal(amount);
    }
    expect(await token.balanceOf(gameAddress)).to.equal(1_000_000n);
    expect(await shop.outstandingPrizeFunds()).to.equal(0);
    expect(await token.balanceOf(shopAddress)).to.equal(
      contribution - reserved,
    );
    await game.connect(pilots[0]).acceptReveal(1);
    expect(await token.balanceOf(pilots[0].address)).to.equal(
      expected[0] + 1_000_000n,
    );
    expect(await token.balanceOf(shopAddress)).to.equal(
      contribution - reserved,
    );
    expect((await shop.getPool(week)).claimed).to.equal(reserved);
  });

  it("moves sparse and empty distributions once into the earliest open week even after a delay", async () => {
    await score(pilots[0], 10);
    await shop.connect(buyer).buyCosmetic(1);
    await finalize();
    await shop.connect(buyer).buyCosmetic(2);
    await finalize(week + 1n);
    const current = await game.currentWeek();
    expect(current).to.equal(week + 2n);
    await shop.allocateWeek(week + 1n);
    await shop.allocateWeek(week);
    const firstPrize = (contribution * 50n) / 100n;
    expect((await shop.getPool(week)).rolloverWeek).to.equal(current);
    expect((await shop.getPool(week + 1n)).funded).to.equal(contribution);
    expect((await shop.getPool(week + 1n)).reserved).to.equal(0);
    expect((await shop.getPool(current)).funded).to.equal(
      contribution * 2n - firstPrize,
    );
    await expect(shop.allocateWeek(week)).to.be.revertedWithCustomError(
      shop,
      "WeekAlreadyAllocated",
    );
    await expect(shop.allocateWeek(week + 1n)).to.be.revertedWithCustomError(
      shop,
      "WeekAlreadyAllocated",
    );
    await shop.connect(pilots[0]).claimPrize(week);
    expect(await token.balanceOf(shopAddress)).to.equal(
      await shop.unallocatedPoolFunds(),
    );
    expect(await token.balanceOf(pilots[0].address)).to.equal(firstPrize);
  });

  it("rolls back ownership and accounting if an ERC-20 transfer falls short", async () => {
    await token.setUnderpay(true);
    await expect(
      shop.connect(buyer).buyCosmetic(1),
    ).to.be.revertedWithCustomError(shop, "IncorrectTokenAmount");
    expect(await shop.ownsCosmetic(buyer.address, 1)).to.equal(false);
    expect(await shop.unallocatedPoolFunds()).to.equal(0);
    expect(await token.balanceOf(treasury.address)).to.equal(0);
    await token.setUnderpay(false);
    await shop.connect(buyer).buyCosmetic(1);
    await score(pilots[0], 5);
    await finalize();
    await shop.allocateWeek(week);
    const reserved = await shop.outstandingPrizeFunds();
    await token.setUnderpay(true);
    await expect(
      shop.connect(pilots[0]).claimPrize(week),
    ).to.be.revertedWithCustomError(shop, "IncorrectTokenAmount");
    expect(await shop.outstandingPrizeFunds()).to.equal(reserved);
    expect((await shop.getPrize(week, pilots[0].address)).claimed).to.equal(
      false,
    );
  });
});
