import { rejects } from "node:assert/strict";
import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { ethers, fhevm } from "hardhat";
import type { HermesRanked } from "../types";
import { assertRankedRuntime } from "../scripts/smoke-ranked";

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

const request = (name: string) => ethers.id(name);

describe("HermesRanked", () => {
  let game: HermesRanked;
  let pilot: HardhatEthersSigner;
  let invited: HardhatEthersSigner;
  let relayer: HardhatEthersSigner;
  let submitter: HardhatEthersSigner;
  let stranger: HardhatEthersSigner;
  let domain: {
    name: string;
    version: string;
    chainId: bigint;
    verifyingContract: string;
  };

  beforeEach(async () => {
    [pilot, invited, relayer, submitter, stranger] = await ethers.getSigners();
    game = await (
      await ethers.getContractFactory("HermesRanked")
    ).deploy(relayer.address, submitter.address);
    domain = {
      name: "Hermes Ranked",
      version: "1",
      chainId: (await ethers.provider.getNetwork()).chainId,
      verifyingContract: await game.getAddress(),
    };
    await game.connect(pilot).createChallenge(invited.address);
    await game.connect(pilot).createChallenge(invited.address);
    await game.connect(pilot).createChallenge(invited.address);
  });

  async function authorization(
    wallet = pilot,
    lifetime = 75,
    maxAttempts = 2,
    nonce = request("browser session"),
  ) {
    const permit = {
      pilot: wallet.address,
      relayer: relayer.address,
      ruleset: await game.RULESET(),
      nonce,
      expiresAt: (await time.latest()) + lifetime,
      maxAttempts,
    };
    return {
      permit,
      signature: await wallet.signTypedData(domain, types, permit),
    };
  }

  async function encrypted(
    score: number,
    wallet = submitter,
    target = domain.verifyingContract,
  ) {
    return fhevm
      .createEncryptedInput(target, wallet.address)
      .add16(score)
      .encrypt();
  }

  async function enterBoth(challengeId: number) {
    for (const wallet of [pilot, invited]) {
      const { permit, signature } = await authorization(
        wallet,
        75,
        1,
        request(`settlement-${challengeId}`),
      );
      await game
        .connect(relayer)
        .startRun(
          challengeId,
          request(`entry-${challengeId}`),
          permit,
          signature,
        );
    }
    return Promise.all(
      [pilot, invited].map((wallet) =>
        game.runByChallenge(challengeId, wallet.address),
      ),
    );
  }

  async function record(run: bigint, score: number) {
    const input = await encrypted(score);
    return game
      .connect(submitter)
      .recordScore(run, input.handles[0], input.inputProof);
  }

  it("matches deployment bytecode apart from compiler-declared immutable slots", async () => {
    await assertRankedRuntime(ethers.provider, domain.verifyingContract);
    await rejects(
      assertRankedRuntime(ethers.provider, stranger.address),
      /runtime bytecode/,
    );
  });

  for (const example of [
    { host: 85, guest: 30, guestFirst: true, outcome: 1 },
    { host: 30, guest: 85, guestFirst: false, outcome: 2 },
    { host: 40, guest: 40, guestFirst: true, outcome: 0 },
  ]) {
    it(`freezes and publishes outcome ${example.outcome} without revealing either score`, async () => {
      const [hostRun, guestRun] = await enterBoth(1);
      const first = example.guestFirst
        ? ([guestRun, example.guest] as const)
        : ([hostRun, example.host] as const);
      const second = example.guestFirst
        ? ([hostRun, example.host] as const)
        : ([guestRun, example.guest] as const);
      await record(...first);
      const [open, hostRecorded, guestRecorded] =
        await game.getChallengeResult(1);
      expect(open.status).to.equal(1);
      expect(hostRecorded).to.equal(!example.guestFirst);
      expect(guestRecorded).to.equal(example.guestFirst);
      expect(open.outcomeHandle).to.equal(ethers.ZeroHash);
      await expect(record(...second))
        .to.emit(game, "ChallengeResultReady")
        .withArgs(1);

      const [pending, recordedHost, recordedGuest] =
        await game.getChallengeResult(1);
      expect(pending.status).to.equal(2);
      expect(recordedHost && recordedGuest).to.equal(true);
      for (const runId of [hostRun, guestRun]) {
        const { scoreHandle } = await game.getRun(runId);
        await rejects(fhevm.publicDecrypt([scoreHandle]));
        await rejects(
          fhevm.userDecryptEuint(
            FhevmType.euint16,
            scoreHandle,
            domain.verifyingContract,
            stranger,
          ),
        );
      }
      const proof = await fhevm.publicDecrypt([
        pending.outcomeHandle,
        pending.contextHandle,
      ]);
      expect(
        proof.clearValues[pending.outcomeHandle as `0x${string}`],
      ).to.equal(BigInt(example.outcome));
      const challenge = await game.getChallenge(1);
      await time.increaseTo(challenge.submissionDeadline);
      await expect(
        game
          .connect(stranger)
          .finalizeChallenge(
            1,
            proof.abiEncodedClearValues,
            proof.decryptionProof,
          ),
      )
        .to.emit(game, "ChallengeFinalized")
        .withArgs(1, example.outcome);
      const [published] = await game.getChallengeResult(1);
      expect(published.status).to.equal(3);
      expect(published.outcome).to.equal(example.outcome);
      await expect(
        game.finalizeChallenge(
          1,
          proof.abiEncodedClearValues,
          proof.decryptionProof,
        ),
      ).to.be.revertedWithCustomError(game, "ResultNotPending");
    });
  }

  it("rejects forged, reordered and cross-challenge proofs for pending outcomes", async () => {
    for (const challengeId of [1, 2]) {
      const [hostRun, guestRun] = await enterBoth(challengeId);
      await record(hostRun, 70);
      await record(guestRun, 20);
    }
    const [first] = await game.getChallengeResult(1);
    const ordered = await fhevm.publicDecrypt([
      first.outcomeHandle,
      first.contextHandle,
    ]);
    const reversed = await fhevm.publicDecrypt([
      first.contextHandle,
      first.outcomeHandle,
    ]);
    await expect(
      game.finalizeChallenge(1, ordered.abiEncodedClearValues, "0x1234"),
    ).to.be.reverted;
    await expect(
      game.finalizeChallenge(
        1,
        ordered.abiEncodedClearValues,
        reversed.decryptionProof,
      ),
    ).to.be.reverted;
    await expect(
      game.finalizeChallenge(
        2,
        ordered.abiEncodedClearValues,
        ordered.decryptionProof,
      ),
    ).to.be.revertedWithCustomError(game, "InvalidChallengeResult");
    expect((await game.getChallengeResult(1))[0].status).to.equal(2);
  });

  it("expires an incomplete challenge without a winner and enforces the run deadline", async () => {
    const [hostRun, guestRun] = await enterBoth(1);
    const host = await game.getRun(hostRun);
    const guest = await game.getRun(guestRun);
    await time.setNextBlockTimestamp(host.deadline - 1n);
    await record(hostRun, 80);
    const input = await encrypted(90);
    await time.setNextBlockTimestamp(guest.deadline);
    await expect(
      game
        .connect(submitter)
        .recordScore(guestRun, input.handles[0], input.inputProof),
    ).to.be.revertedWithCustomError(game, "RunExpired");
    await time.increaseTo((await game.getChallenge(1)).submissionDeadline);
    const [result, hostRecorded, guestRecorded] =
      await game.getChallengeResult(1);
    expect(result.status).to.equal(4);
    expect(result.outcomeHandle).to.equal(ethers.ZeroHash);
    expect(hostRecorded).to.equal(true);
    expect(guestRecorded).to.equal(false);
    await expect(
      game.finalizeChallenge(1, "0x", "0x"),
    ).to.be.revertedWithCustomError(game, "ResultNotPending");
  });

  it("uses one authorization for two confirmed runs and consumes each attempt once", async () => {
    const { permit, signature } = await authorization();
    const runA = game
      .connect(relayer)
      .startRun(1, request("first"), permit, signature);
    await expect(runA).to.emit(game, "RunCommitted");
    await expect(
      game.connect(relayer).startRun(2, request("first"), permit, signature),
    ).to.be.revertedWithCustomError(game, "DuplicateRequest");
    await expect(
      game.connect(relayer).startRun(1, request("other"), permit, signature),
    ).to.be.revertedWithCustomError(game, "AlreadyEntered");
    await game
      .connect(relayer)
      .startRun(2, request("second"), permit, signature);
    await expect(
      game.connect(relayer).startRun(3, request("third"), permit, signature),
    ).to.be.revertedWithCustomError(game, "AttemptsExhausted");
    const [first, second] = await Promise.all([game.getRun(1), game.getRun(2)]);
    expect(first.pilot).to.equal(pilot.address);
    expect(first.seed).to.equal((await game.getChallenge(1)).seed);
    expect(second.challengeId).to.equal(2n);
    expect(await game.runByRequest(pilot.address, request("second"))).to.equal(
      2n,
    );
  });

  it("rejects altered fields, the wrong domain, and other wallets", async () => {
    const { permit, signature } = await authorization();
    const start = game.connect(relayer).startRun;
    await expect(
      game.connect(stranger).startRun(1, request("r"), permit, signature),
    ).to.be.revertedWithCustomError(game, "InvalidAuthorization");
    await expect(
      start(1, request("r"), { ...permit, pilot: invited.address }, signature),
    ).to.be.revertedWithCustomError(game, "InvalidAuthorization");
    await expect(
      start(
        1,
        request("r"),
        { ...permit, ruleset: request("different") },
        signature,
      ),
    ).to.be.revertedWithCustomError(game, "InvalidAuthorization");
    const wrongChain = await pilot.signTypedData(
      { ...domain, chainId: domain.chainId + 1n },
      types,
      permit,
    );
    await expect(
      start(1, request("r"), permit, wrongChain),
    ).to.be.revertedWithCustomError(game, "InvalidAuthorization");
    const wrongContract = await pilot.signTypedData(
      { ...domain, verifyingContract: stranger.address },
      types,
      permit,
    );
    await expect(
      start(1, request("r"), permit, wrongContract),
    ).to.be.revertedWithCustomError(game, "InvalidAuthorization");
    const other = await authorization(stranger);
    await expect(
      start(1, request("r"), other.permit, other.signature),
    ).to.be.revertedWithCustomError(game, "NotAPilot");
    await start(1, request("r"), permit, signature);
    const altered = { ...permit, maxAttempts: 3 };
    const alteredSig = await pilot.signTypedData(domain, types, altered);
    await expect(
      start(2, request("r2"), altered, alteredSig),
    ).to.be.revertedWithCustomError(game, "NonceAlreadyBound");
  });

  it("records a run after session expiry and grants only its pilot private access", async () => {
    const { permit, signature } = await authorization();
    await game.connect(relayer).startRun(1, request("host"), permit, signature);
    const guest = await authorization(invited);
    await game
      .connect(relayer)
      .startRun(1, request("guest"), guest.permit, guest.signature);
    expect((await game.getRun(2)).seed).to.equal((await game.getRun(1)).seed);
    await time.increaseTo(guest.permit.expiresAt);
    await expect(
      game.connect(relayer).startRun(2, request("late"), permit, signature),
    ).to.be.revertedWithCustomError(game, "InvalidAuthorization");
    const score = await encrypted(9_612);
    await expect(
      game
        .connect(submitter)
        .recordScore(1, score.handles[0], score.inputProof),
    )
      .to.emit(game, "ScoreRecorded")
      .withArgs(1, 1, pilot.address);
    const { scoreHandle } = await game.getRun(1);
    expect(
      await fhevm.userDecryptEuint(
        FhevmType.euint16,
        scoreHandle,
        domain.verifyingContract,
        pilot,
      ),
    ).to.equal(9_612n);
    await rejects(
      fhevm.userDecryptEuint(
        FhevmType.euint16,
        scoreHandle,
        domain.verifyingContract,
        invited,
      ),
    );
    await rejects(
      fhevm.userDecryptEuint(
        FhevmType.euint16,
        scoreHandle,
        domain.verifyingContract,
        stranger,
      ),
    );
    await rejects(fhevm.publicDecrypt([scoreHandle]));
    await expect(
      game
        .connect(submitter)
        .recordScore(1, score.handles[0], score.inputProof),
    ).to.be.revertedWithCustomError(game, "AlreadyScored");
    await expect(
      game
        .connect(submitter)
        .recordScore(2, score.handles[0], score.inputProof),
    ).to.be.revertedWithCustomError(game, "InvalidScoreInput");
  });

  it("requires the restricted submitter and a fresh proof bound to the deployed contract", async () => {
    const { permit, signature } = await authorization();
    await game
      .connect(relayer)
      .startRun(1, request("first"), permit, signature);
    const proof = await encrypted(45);
    await expect(
      game.connect(relayer).recordScore(1, proof.handles[0], proof.inputProof),
    ).to.be.revertedWithCustomError(game, "UnauthorizedSubmitter");
    await expect(
      game.connect(submitter).recordScore(1, proof.handles[0], "0x"),
    ).to.be.revertedWithCustomError(game, "InvalidScoreInput");
    const wrongSigner = await encrypted(45, pilot);
    await expect(
      game
        .connect(submitter)
        .recordScore(1, wrongSigner.handles[0], wrongSigner.inputProof),
    ).to.be.reverted;
    const wrongContract = await encrypted(45, submitter, stranger.address);
    await expect(
      game
        .connect(submitter)
        .recordScore(1, wrongContract.handles[0], wrongContract.inputProof),
    ).to.be.reverted;
    const deadline = (await game.getRun(1)).deadline;
    await time.setNextBlockTimestamp(deadline);
    await expect(
      game
        .connect(submitter)
        .recordScore(1, proof.handles[0], proof.inputProof),
    ).to.be.revertedWithCustomError(game, "RunExpired");
    expect((await game.getRun(1)).scoreHandle).to.equal(ethers.ZeroHash);
  });

  it("refuses new commitments at the challenge cutoff", async () => {
    const challenge = await game.getChallenge(1);
    await time.increaseTo(challenge.entryDeadline - 3n);
    const { permit, signature } = await authorization();
    await time.setNextBlockTimestamp(challenge.entryDeadline);
    await expect(
      game
        .connect(relayer)
        .startRun(1, request("at cutoff"), permit, signature),
    ).to.be.revertedWithCustomError(game, "EntriesClosed");
  });
});
