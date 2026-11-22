import { rejects } from "node:assert/strict";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { ethers, fhevm } from "hardhat";
import type { DemoUSDCTest, HermesRankedEscrow } from "../types";

const price = 1_000_000n;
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

describe("Hermes ranked snapshot escrow", () => {
  let game: HermesRankedEscrow;
  let token: DemoUSDCTest;
  let address: string;
  let owner: HardhatEthersSigner;
  let guest: HardhatEthersSigner;
  let buyer: HardhatEthersSigner;
  let stranger: HardhatEthersSigner;
  let relayer: HardhatEthersSigner;
  let submitter: HardhatEthersSigner;

  beforeEach(async () => {
    [owner, guest, buyer, stranger, relayer, submitter] =
      await ethers.getSigners();
    token = await (await ethers.getContractFactory("DemoUSDCTest")).deploy(6);
    game = await (
      await ethers.getContractFactory("HermesRankedEscrow")
    ).deploy(relayer.address, submitter.address, await token.getAddress());
    address = await game.getAddress();
    await token.mint(buyer.address, price * 4n);
    await token.connect(buyer).approve(address, price * 4n);
  });

  async function enter(
    pilot: HardhatEthersSigner,
    competition: bigint,
    weekly: boolean,
  ) {
    const key = ethers.id(`${weekly}/${competition}/${pilot.address}`);
    const permit = {
      pilot: pilot.address,
      relayer: relayer.address,
      ruleset: await game.RULESET(),
      nonce: key,
      expiresAt: (await time.latest()) + 85,
      maxAttempts: 1,
    };
    const signature = await pilot.signTypedData(
      {
        name: "Hermes Ranked",
        version: "1",
        chainId: (await ethers.provider.getNetwork()).chainId,
        verifyingContract: address,
      },
      types,
      permit,
    );
    const entry = game.connect(relayer);
    if (weekly) await entry.startWeeklyRun(competition, key, permit, signature);
    else await entry.startRun(competition, key, permit, signature);
    return game.runByRequest(pilot.address, key);
  }

  async function record(run: bigint, value: number) {
    const input = await fhevm
      .createEncryptedInput(address, submitter.address)
      .add16(value)
      .encrypt();
    await game
      .connect(submitter)
      .recordScore(run, input.handles[0], input.inputProof);
  }

  async function preparedChallenge(value = 71) {
    await game.connect(owner).createChallenge(guest.address);
    const id = await game.challengeCount();
    const snapshot = await enter(owner, id, false);
    await record(snapshot, value);
    await record(await enter(guest, id, false), 32);
    const [result] = await game.getChallengeResult(id);
    const proof = await fhevm.publicDecrypt([
      result.outcomeHandle,
      result.contextHandle,
    ]);
    return {
      id,
      snapshot,
      cutoff: (await game.getChallenge(id)).submissionDeadline,
      proof,
    };
  }

  async function finalize(
    challenge: Awaited<ReturnType<typeof preparedChallenge>>,
  ) {
    await game.finalizeChallenge(
      challenge.id,
      challenge.proof.abiEncodedClearValues,
      challenge.proof.decryptionProof,
    );
  }

  async function eligibleSnapshot() {
    const challenge = await preparedChallenge();
    await finalize(challenge);
    await time.increaseTo(challenge.cutoff);
    return challenge.snapshot;
  }

  const decrypt = (handle: string, pilot: HardhatEthersSigner) =>
    fhevm.userDecryptEuint(FhevmType.euint16, handle, address, pilot);
  const expiry = async () => (await time.latest()) + 60;

  it("configures one six-decimal demo token and rejects invalid token configuration", async () => {
    expect(await game.demoToken()).to.equal(await token.getAddress());
    expect(await game.DEMO_TOKEN_DECIMALS()).to.equal(6);
    expect(await game.REVEAL_PRICE()).to.equal(price);
    const wrongDecimals = await (
      await ethers.getContractFactory("DemoUSDCTest")
    ).deploy(18);
    const factory = await ethers.getContractFactory("HermesRankedEscrow");
    for (const wrongToken of [
      stranger.address,
      await wrongDecimals.getAddress(),
    ]) {
      await expect(
        factory.deploy(relayer.address, submitter.address, wrongToken),
      ).to.be.revertedWithCustomError(game, "InvalidDemoToken");
    }
  });

  it("requires a scored snapshot and both the challenge cutoff and proof finalization", async () => {
    await expect(
      game.connect(buyer).openReveal(1, await expiry()),
    ).to.be.revertedWithCustomError(game, "SnapshotUnavailable");
    const early = await preparedChallenge();
    const late = await preparedChallenge();
    await finalize(early);
    await expect(
      game.connect(buyer).openReveal(early.snapshot, await expiry()),
    ).to.be.revertedWithCustomError(game, "CompetitionNotSettled");
    await time.increaseTo(late.cutoff);
    await expect(
      game.connect(buyer).openReveal(late.snapshot, await expiry()),
    ).to.be.revertedWithCustomError(game, "CompetitionNotSettled");
    await finalize(late);
    await expect(
      game.connect(buyer).openReveal(late.snapshot, await time.latest()),
    ).to.be.revertedWithCustomError(game, "InvalidRevealExpiry");
    await expect(
      game.connect(owner).openReveal(late.snapshot, await expiry()),
    ).to.be.revertedWithCustomError(game, "OwnerCannotBuy");
    await expect(
      game.connect(buyer).openReveal(late.snapshot, await expiry()),
    ).to.emit(game, "RevealOpened");
  });

  it("escrows one unit and grants only the buyer access to the selected snapshot on owner acceptance", async () => {
    const first = await preparedChallenge(71);
    const second = await preparedChallenge(89);
    await finalize(first);
    await finalize(second);
    await time.increaseTo(second.cutoff);
    const { scoreHandle } = await game.getRun(first.snapshot);
    const otherHandle = (await game.getRun(second.snapshot)).scoreHandle;
    const expiresAt = await expiry();
    await expect(game.connect(buyer).openReveal(first.snapshot, expiresAt))
      .to.emit(game, "RevealOpened")
      .withArgs(
        1,
        first.snapshot,
        buyer.address,
        owner.address,
        price,
        expiresAt,
      );
    const request = await game.getRevealRequest(1);
    expect(request.snapshotId).to.equal(first.snapshot);
    expect(request.scoreHandle).to.equal(scoreHandle);
    expect(request.buyer).to.equal(buyer.address);
    expect(request.owner).to.equal(owner.address);
    expect(request.price).to.equal(price);
    expect(request.expiresAt).to.equal(expiresAt);
    expect(request.status).to.equal(1);
    expect(await token.balanceOf(address)).to.equal(price);
    expect(await token.balanceOf(buyer.address)).to.equal(price * 3n);
    await rejects(decrypt(scoreHandle, buyer));
    await expect(
      game.connect(stranger).acceptReveal(1),
    ).to.be.revertedWithCustomError(game, "NotRevealOwner");
    await expect(
      game.connect(buyer).declineReveal(1),
    ).to.be.revertedWithCustomError(game, "NotRevealOwner");
    await expect(
      game.connect(buyer).refundReveal(1),
    ).to.be.revertedWithCustomError(game, "RevealNotRefundable");
    await time.setNextBlockTimestamp(expiresAt - 1);
    await expect(game.connect(owner).acceptReveal(1))
      .to.emit(game, "RevealAccepted")
      .withArgs(1);
    await time.setNextBlockTimestamp(expiresAt);
    await expect(
      game.connect(buyer).refundReveal(1),
    ).to.be.revertedWithCustomError(game, "RevealNotRefundable");
    expect((await game.getRevealRequest(1)).status).to.equal(2);
    expect(await token.balanceOf(owner.address)).to.equal(price);
    expect(await token.balanceOf(address)).to.equal(0);
    expect(await decrypt(scoreHandle, buyer)).to.equal(71n);
    expect(await decrypt(scoreHandle, owner)).to.equal(71n);
    await rejects(decrypt(otherHandle, buyer));
    await rejects(decrypt(scoreHandle, stranger));
    await rejects(fhevm.publicDecrypt([scoreHandle]));
    await expect(
      game.connect(owner).acceptReveal(1),
    ).to.be.revertedWithCustomError(game, "RevealNotPending");
  });

  it("only refunds the buyer after decline or at the exact expiry boundary", async () => {
    const snapshot = await eligibleSnapshot();
    const expiresAt = await expiry();
    await game.connect(buyer).openReveal(snapshot, expiresAt);
    await game.connect(buyer).openReveal(snapshot, expiresAt);
    await expect(game.connect(owner).declineReveal(1))
      .to.emit(game, "RevealDeclined")
      .withArgs(1);
    await expect(
      game.connect(owner).acceptReveal(1),
    ).to.be.revertedWithCustomError(game, "RevealNotPending");
    await expect(
      game.connect(stranger).refundReveal(1),
    ).to.be.revertedWithCustomError(game, "NotRevealBuyer");
    await expect(game.connect(buyer).refundReveal(1))
      .to.emit(game, "RevealRefunded")
      .withArgs(1);
    expect(await token.balanceOf(address)).to.equal(price);
    await time.setNextBlockTimestamp(expiresAt);
    await expect(
      game.connect(owner).acceptReveal(2),
    ).to.be.revertedWithCustomError(game, "RevealExpired");
    await expect(
      game.connect(owner).declineReveal(2),
    ).to.be.revertedWithCustomError(game, "RevealExpired");
    await expect(game.connect(buyer).refundReveal(2))
      .to.emit(game, "RevealRefunded")
      .withArgs(2);
    await expect(
      game.connect(buyer).refundReveal(2),
    ).to.be.revertedWithCustomError(game, "RevealNotRefundable");
    expect((await game.getRevealRequest(2)).status).to.equal(4);
    expect(await token.balanceOf(buyer.address)).to.equal(price * 4n);
    expect(await token.balanceOf(address)).to.equal(0);
    expect(await token.balanceOf(owner.address)).to.equal(0);
    await rejects(decrypt((await game.getRun(snapshot)).scoreHandle, buyer));
  });

  it("rejects a short deposit and rolls back the ACL grant when the token underpays the owner", async () => {
    const snapshot = await eligibleSnapshot();
    await token.connect(buyer).approve(address, price - 1n);
    await expect(
      game.connect(buyer).openReveal(snapshot, await expiry()),
    ).to.be.revertedWithCustomError(token, "ERC20InsufficientAllowance");
    await token.connect(buyer).approve(address, price);
    await token.setUnderpay(true);
    await expect(
      game.connect(buyer).openReveal(snapshot, await expiry()),
    ).to.be.revertedWithCustomError(game, "IncorrectTokenAmount");
    expect(await game.revealCount()).to.equal(0);
    expect(await token.balanceOf(buyer.address)).to.equal(price * 4n);
    await token.setUnderpay(false);
    await game.connect(buyer).openReveal(snapshot, await expiry());
    await token.setUnderpay(true);
    await expect(
      game.connect(owner).acceptReveal(1),
    ).to.be.revertedWithCustomError(game, "IncorrectTokenAmount");
    expect((await game.getRevealRequest(1)).status).to.equal(1);
    expect(await token.balanceOf(address)).to.equal(price);
    expect(await token.balanceOf(owner.address)).to.equal(0);
    await rejects(decrypt((await game.getRun(snapshot)).scoreHandle, buyer));
    await token.setUnderpay(false);
    await expect(game.connect(owner).acceptReveal(1)).to.emit(
      game,
      "RevealAccepted",
    );
  });

  it("accepts a weekly run only after grace and proof verification, without revealing the weekly best", async () => {
    const week = await game.currentWeek();
    const snapshot = await enter(owner, week, true);
    await record(snapshot, 59);
    await expect(
      game.connect(buyer).openReveal(snapshot, await expiry()),
    ).to.be.revertedWithCustomError(game, "CompetitionNotSettled");
    const { submissionDeadline } = await game.getWeek(week);
    await time.increaseTo(submissionDeadline);
    await game.advanceWeek(week, 0);
    await expect(
      game.connect(buyer).openReveal(snapshot, await expiry()),
    ).to.be.revertedWithCustomError(game, "CompetitionNotSettled");
    const proof = await fhevm.publicDecrypt(
      Array.from(await game.weeklyProofHandles(week)),
    );
    await game.finalizeWeek(
      week,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    );
    const settledBoard = await game.getWeek(week);
    const weeklyBest = await game.getWeeklyBest(week, owner.address);
    await game.connect(buyer).openReveal(snapshot, await expiry());
    await game.connect(owner).acceptReveal(1);
    expect(
      await decrypt((await game.getRun(snapshot)).scoreHandle, buyer),
    ).to.equal(59n);
    await rejects(decrypt(weeklyBest.handle, buyer));
    expect(await game.getWeek(week)).to.deep.equal(settledBoard);
    expect(await game.getWeeklyBest(week, owner.address)).to.deep.equal(
      weeklyBest,
    );
    expect(await token.balanceOf(owner.address)).to.equal(price);
    expect(await token.balanceOf(address)).to.equal(0);
  });
});
