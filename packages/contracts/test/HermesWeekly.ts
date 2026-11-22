import { rejects } from "node:assert/strict";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { ethers, fhevm } from "hardhat";
import type { HermesRanked } from "../types";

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

describe("Hermes weekly leaderboard", () => {
  let game: HermesRanked;
  let address: string;
  let relayer: HardhatEthersSigner;
  let submitter: HardhatEthersSigner;
  let pilots: HardhatEthersSigner[];
  let week: bigint;

  beforeEach(async () => {
    [relayer, submitter, ...pilots] = await ethers.getSigners();
    const period = 7 * 86_400;
    await time.increaseTo(
      (Math.floor((await time.latest()) / period) + 1) * period + 60,
    );
    game = await (
      await ethers.getContractFactory("HermesRanked")
    ).deploy(relayer.address, submitter.address);
    address = await game.getAddress();
    week = await game.currentWeek();
  });

  async function start(
    wallet: HardhatEthersSigner,
    name: string,
    weekId = week,
  ) {
    const key = ethers.id(name);
    const permit = {
      pilot: wallet.address,
      relayer: relayer.address,
      ruleset: await game.RULESET(),
      nonce: key,
      expiresAt: (await time.latest()) + 85,
      maxAttempts: 1,
    };
    const signature = await wallet.signTypedData(
      {
        name: "Hermes Ranked",
        version: "1",
        verifyingContract: address,
        chainId: (await ethers.provider.getNetwork()).chainId,
      },
      types,
      permit,
    );
    await game.connect(relayer).startWeeklyRun(weekId, key, permit, signature);
    return game.runByRequest(wallet.address, key);
  }

  async function score(run: bigint, value: number) {
    const input = await fhevm
      .createEncryptedInput(address, submitter.address)
      .add16(value)
      .encrypt();
    return game
      .connect(submitter)
      .recordScore(run, input.handles[0], input.inputProof);
  }

  async function prove(weekId = week) {
    const handles = Array.from(await game.weeklyProofHandles(weekId));
    return fhevm.publicDecrypt(handles);
  }

  it("keeps personal bests private and uses the earliest scored commitment on ties", async () => {
    const early = await start(pilots[0], "first early");
    const later = await start(pilots[1], "first late");
    const repeat = await start(pilots[0], "repeat");
    const zero = await start(pilots[2], "zero");
    await score(later, 600);
    await score(repeat, 600);
    const oldBest = await game.getWeeklyBest(week, pilots[0].address);
    await score(early, 50);
    await score(zero, 0);
    const best = await game.getWeeklyBest(week, pilots[0].address);
    expect(best.handle).not.to.equal(oldBest.handle);
    expect(
      await fhevm.userDecryptEuint(
        FhevmType.euint16,
        best.handle,
        address,
        pilots[0],
      ),
    ).to.equal(600n);
    await rejects(
      fhevm.userDecryptEuint(
        FhevmType.euint16,
        best.handle,
        address,
        pilots[1],
      ),
    );
    await rejects(fhevm.publicDecrypt([best.handle]));
    expect(
      (await game.getWeeklyBest(week, pilots[2].address)).handle,
    ).not.to.equal(ethers.ZeroHash);
    expect((await game.getWeek(week)).participants).to.equal(3);
    await expect(game.weeklyProofHandles(week)).to.be.revertedWithCustomError(
      game,
      "WeeklyProofNotReady",
    );
    await time.increaseTo((await game.getWeek(week)).submissionDeadline);
    for (const position of [0, 1, 2]) await game.advanceWeek(week, position);
    const proof = await prove();
    await game
      .connect(pilots[6])
      .finalizeWeek(week, proof.abiEncodedClearValues, proof.decryptionProof);
    expect((await game.getWeek(week)).podium).to.deep.equal([
      pilots[0].address,
      pilots[1].address,
      pilots[2].address,
    ]);
  });

  it("ranks the full bounded roster in resumable steps and rejects stale and reordered proofs", async () => {
    const values = [45, 75, 75, 32, 120, 65, 78, 120];
    for (const [index, value] of values.entries()) {
      await score(await start(pilots[index], `entrant ${index}`), value);
    }
    expect((await game.getWeek(week)).scored).to.equal(8);
    await expect(start(pilots[8], "overflow")).to.be.revertedWithCustomError(
      game,
      "WeeklyCapacity",
    );
    await expect(game.advanceWeek(week, 0)).to.be.revertedWithCustomError(
      game,
      "WeeklyStillOpen",
    );
    await time.increaseTo((await game.getWeek(week)).submissionDeadline);
    let peakGas = 0n;
    let peakHcu = 0;
    let peakDepth = 0;
    for (let cursor = 0; cursor < 8; cursor++) {
      const receipt = (await (await game.advanceWeek(week, cursor)).wait())!;
      const hcu = fhevm.computeTransactionHCU(receipt);
      expect(receipt.status).to.equal(1);
      if (receipt.gasUsed > peakGas) peakGas = receipt.gasUsed;
      peakHcu = Math.max(peakHcu, hcu.globalHCU);
      peakDepth = Math.max(peakDepth, hcu.maxHCUDepth);
      if (cursor === 0) {
        await expect(game.advanceWeek(week, 0)).to.be.revertedWithCustomError(
          game,
          "WeeklyCursorChanged",
        );
      }
    }
    console.log(
      "WEEKLY_LOCAL_SETTLEMENT",
      JSON.stringify({
        gas: peakGas.toString(),
        globalHCU: peakHcu,
        maxHCUDepth: peakDepth,
      }),
    );
    const proof = await prove();
    const handles = Array.from(await game.weeklyProofHandles(week));
    const wrongOrder = await fhevm.publicDecrypt(handles.reverse());
    await expect(
      game.finalizeWeek(
        week,
        proof.abiEncodedClearValues,
        wrongOrder.decryptionProof,
      ),
    ).to.be.reverted;

    const nextWeek = week + 1n;
    await time.increaseTo((await game.getWeek(nextWeek)).submissionDeadline);
    await game.advanceWeek(nextWeek, 0);
    await expect(
      game.finalizeWeek(
        nextWeek,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ),
    ).to.be.reverted;
    await game.finalizeWeek(
      week,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    );
    expect((await game.getWeek(week)).podium).to.deep.equal([
      pilots[4].address,
      pilots[7].address,
      pilots[6].address,
    ]);
    await expect(
      game.finalizeWeek(
        week,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ),
    ).to.be.revertedWithCustomError(game, "WeeklyProofNotReady");
  });

  it("closes entries at rollover, accepts existing scores during grace, and leaves unused slots empty", async () => {
    const cutoff = (await game.getWeek(week)).entryDeadline;
    await time.increaseTo(cutoff - 6n);
    const valid = await start(pilots[0], "before rollover");
    const invalid = await start(pilots[1], "before rollover 2");
    await time.increaseTo(cutoff);
    await expect(
      start(pilots[2], "closed entry"),
    ).to.be.revertedWithCustomError(game, "WeeklyEntriesClosed");
    await score(valid, 250);
    await time.increaseTo((await game.getRun(invalid)).deadline);
    await expect(score(invalid, 800)).to.be.revertedWithCustomError(
      game,
      "RunExpired",
    );
    await time.increaseTo((await game.getWeek(week)).submissionDeadline);
    await game.advanceWeek(week, 0);
    await game.advanceWeek(week, 1);
    expect(await game.weeklyProofHandles(week)).to.have.length(2);
    const proof = await prove();
    await game.finalizeWeek(
      week,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    );
    expect((await game.getWeek(week)).podium).to.deep.equal([
      pilots[0].address,
      ethers.ZeroAddress,
      ethers.ZeroAddress,
    ]);
  });

  it("uses a context-only proof for an empty week", async () => {
    await time.increaseTo((await game.getWeek(week)).submissionDeadline);
    await game.advanceWeek(week, 0);
    expect(await game.weeklyProofHandles(week)).to.have.length(1);
    const proof = await prove();
    await game.finalizeWeek(
      week,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    );
    expect((await game.getWeek(week)).podium).to.deep.equal(
      Array(3).fill(ethers.ZeroAddress),
    );
  });
});
