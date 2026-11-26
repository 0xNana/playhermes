import { expect } from "chai";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { ethers, fhevm } from "hardhat";

const price = 1_000_007n;
const share = price / 2n;

async function setup() {
  const [buyer, treasury, relayer, submitter, outsider] =
    await ethers.getSigners();
  const period = 7 * 86_400;
  await time.increaseTo(
    (Math.floor((await time.latest()) / period) + 1) * period + 60,
  );
  const usdc = await (
    await ethers.getContractFactory("DemoUSDCTest")
  ).deploy(6);
  const token = await (
    await ethers.getContractFactory("DuelStakeTokenFixture")
  ).deploy();
  const game = await (
    await ethers.getContractFactory("HermesRanked")
  ).deploy(relayer.address, submitter.address);
  const legacy = await (
    await ethers.getContractFactory("HermesCosmeticShop")
  ).deploy(
    await game.getAddress(),
    await usdc.getAddress(),
    treasury.address,
    Array<bigint>(10).fill(price),
  );
  const shop = await (
    await ethers.getContractFactory("HermesConfidentialShop")
  ).deploy(
    await legacy.getAddress(),
    await token.getAddress(),
    treasury.address,
  );
  const week = await game.currentWeek();

  async function deposit(ids: number[], amount: bigint) {
    const input = await fhevm
      .createEncryptedInput(await token.getAddress(), buyer.address)
      .add64(amount)
      .encrypt();
    return token
      .connect(buyer)
      .confidentialTransferAndCall(
        await shop.getAddress(),
        input.handles[0],
        input.inputProof,
        ethers.AbiCoder.defaultAbiCoder().encode(["uint8[]"], [ids]),
      );
  }

  async function checkout() {
    const { paymentProof } = await shop.getCheckout(buyer.address);
    const proof = await fhevm.publicDecrypt([paymentProof]);
    return shop
      .connect(outsider)
      .verifyCheckout(
        buyer.address,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      );
  }

  async function legacyBuy(id: number) {
    await usdc.mint(buyer.address, price);
    await usdc.connect(buyer).approve(await legacy.getAddress(), price);
    await legacy.connect(buyer).buyCosmetic(id);
  }

  return {
    buyer,
    treasury,
    relayer,
    submitter,
    outsider,
    token,
    game,
    shop,
    legacy,
    week,
    deposit,
    checkout,
    legacyBuy,
  };
}

describe("Hermes confidential cosmetic shop", () => {
  it("preserves legacy ownership and only grants a cart after an exact verified payment", async () => {
    const { buyer, token, shop, legacy, week, checkout, deposit, legacyBuy } =
      await setup();
    await legacyBuy(5);
    expect(await shop.getAircraftBuild(buyer.address)).to.deep.equal([
      5n,
      0n,
      0n,
      0n,
    ]);
    await shop.connect(buyer).resetCosmeticSlot(0);
    await token.mint(buyer.address, price * 3n);
    await expect(deposit([5], price)).to.be.revertedWithCustomError(
      shop,
      "InvalidCart",
    );
    await expect(deposit([6, 7], price * 2n)).to.be.revertedWithCustomError(
      shop,
      "InvalidCart",
    );
    await expect(deposit([6, 10], price * 2n)).to.emit(shop, "CheckoutPending");
    expect(await shop.ownedCosmetics(buyer.address)).to.equal(16n);
    expect((await shop.getPool(week)).funded).to.equal(0n);
    await expect(deposit([8], price)).to.be.revertedWithCustomError(
      shop,
      "CheckoutUnavailable",
    );
    const { paymentProof } = await shop.getCheckout(buyer.address);
    const proof = await fhevm.publicDecrypt([paymentProof]);
    await expect(checkout())
      .to.emit(shop, "CosmeticPurchased")
      .withArgs(buyer.address, 6, week);
    expect(await shop.getAircraftBuild(buyer.address)).to.deep.equal([
      0n,
      6n,
      0n,
      10n,
    ]);
    expect(await shop.ownedCosmetics(buyer.address)).to.equal(560n);
    expect((await shop.getPool(week)).funded).to.equal(share * 2n);
    expect((await legacy.getPool(week)).funded).to.equal(share);
    expect(await shop.treasuryCredit()).to.equal((price - share) * 2n);
    await expect(
      shop.verifyCheckout(
        buyer.address,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ),
    ).to.be.revertedWithCustomError(shop, "InvalidProof");
  });

  it("refunds only the received amount and recovers a zero payment with no credit", async () => {
    const { buyer, outsider, token, shop, week, deposit, checkout } =
      await setup();
    await token.mint(buyer.address, price);
    await deposit([1], price * 2n);
    await expect(checkout())
      .to.emit(shop, "CheckoutChecked")
      .withArgs(buyer.address, 0);
    expect((await shop.getCheckout(buyer.address)).total).to.equal(0n);

    await deposit([1], price - 1n);
    await expect(checkout())
      .to.emit(shop, "CheckoutChecked")
      .withArgs(buyer.address, 2);
    await expect(
      shop.connect(outsider).claimRefund(),
    ).to.be.revertedWithCustomError(shop, "PayoutUnavailable");
    await token.setFailTransfers(true);
    await shop.connect(buyer).claimRefund();
    const first = await fhevm.publicDecrypt([
      (await shop.getCheckout(buyer.address)).refundProof,
    ]);
    await expect(
      shop.connect(buyer).claimRefund(),
    ).to.be.revertedWithCustomError(shop, "PayoutUnavailable");
    await shop.verifyRefund(
      buyer.address,
      first.abiEncodedClearValues,
      first.decryptionProof,
    );
    expect((await shop.getCheckout(buyer.address)).total).to.equal(price);

    await token.setFailTransfers(false);
    await shop.connect(buyer).claimRefund();
    const second = await fhevm.publicDecrypt([
      (await shop.getCheckout(buyer.address)).refundProof,
    ]);
    await shop.verifyRefund(
      buyer.address,
      second.abiEncodedClearValues,
      second.decryptionProof,
    );
    expect((await shop.getCheckout(buyer.address)).total).to.equal(0n);
    expect(await shop.ownedCosmetics(buyer.address)).to.equal(0n);
    expect((await shop.getPool(week)).funded).to.equal(0n);
  });

  it("settles against the open week and pays proof-verified podium and treasury credits", async () => {
    const {
      buyer,
      treasury,
      relayer,
      submitter,
      outsider,
      token,
      shop,
      game,
      week,
      deposit,
      checkout,
    } = await setup();
    await token.mint(buyer.address, price * 2n);
    await deposit([1], price);
    await checkout();

    const gameAddress = await game.getAddress();
    const permit = {
      pilot: buyer.address,
      relayer: relayer.address,
      ruleset: await game.RULESET(),
      nonce: ethers.id("shop prize permit"),
      expiresAt: (await time.latest()) + 180,
      maxAttempts: 1,
    };
    const signature = await buyer.signTypedData(
      {
        name: "Hermes Ranked",
        version: "1",
        chainId: 31337,
        verifyingContract: gameAddress,
      },
      {
        RankedSession: [
          { name: "pilot", type: "address" },
          { name: "relayer", type: "address" },
          { name: "ruleset", type: "bytes32" },
          { name: "nonce", type: "bytes32" },
          { name: "expiresAt", type: "uint64" },
          { name: "maxAttempts", type: "uint8" },
        ],
      },
      permit,
    );
    const request = ethers.id("shop prize run");
    await game
      .connect(relayer)
      .startWeeklyRun(week, request, permit, signature);
    const run = await game.runByRequest(buyer.address, request);
    const score = await fhevm
      .createEncryptedInput(gameAddress, submitter.address)
      .add16(910)
      .encrypt();
    await game
      .connect(submitter)
      .recordScore(run, score.handles[0], score.inputProof);

    await deposit([6], price);
    await time.increaseTo((await game.getWeek(week)).submissionDeadline);
    await checkout();
    expect((await shop.getPool(week)).funded).to.equal(share);
    expect((await shop.getPool(week + 1n)).funded).to.equal(share);
    await game.advanceWeek(week, 0);
    const ranking = await fhevm.publicDecrypt(
      Array.from(await game.weeklyProofHandles(week)),
    );
    await game.finalizeWeek(
      week,
      ranking.abiEncodedClearValues,
      ranking.decryptionProof,
    );
    await shop.allocateWeek(week);
    const reserved = share / 2n;
    expect((await shop.getPrize(week, buyer.address)).amount).to.equal(
      reserved,
    );
    expect((await shop.getPool(week + 1n)).funded).to.equal(
      share * 2n - reserved,
    );
    await expect(shop.allocateWeek(week)).to.be.revertedWithCustomError(
      shop,
      "InvalidWeek",
    );

    await expect(
      shop.connect(outsider).claimPrize(week),
    ).to.be.revertedWithCustomError(shop, "PayoutUnavailable");
    await shop.connect(buyer).claimPrize(week);
    const prize = await fhevm.publicDecrypt([
      await shop.getPrizeProof(week, buyer.address),
    ]);
    expect((await shop.getPrize(week, buyer.address)).claimed).to.equal(false);
    await shop.verifyPrize(
      week,
      buyer.address,
      prize.abiEncodedClearValues,
      prize.decryptionProof,
    );
    expect((await shop.getPool(week)).claimed).to.equal(reserved);
    expect(await shop.outstandingPrizeFunds()).to.equal(0n);
    await expect(
      shop.connect(buyer).claimPrize(week),
    ).to.be.revertedWithCustomError(shop, "PayoutUnavailable");

    await shop.connect(treasury).claimTreasury();
    const payout = await fhevm.publicDecrypt([await shop.getTreasuryProof()]);
    await shop.verifyTreasury(
      payout.abiEncodedClearValues,
      payout.decryptionProof,
    );
    expect(await shop.treasuryCredit()).to.equal(0n);
    expect(await shop.pendingTreasuryAmount()).to.equal(0n);
  });
});
