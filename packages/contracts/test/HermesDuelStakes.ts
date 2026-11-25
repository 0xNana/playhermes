import { expect } from "chai";
import { FhevmType } from "@fhevm/hardhat-plugin";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { ethers, fhevm } from "hardhat";

const price = 3_750_001n;
const initial = 20_000_000n;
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

async function setup() {
  const [host, guest, relayer, submitter, outsider] = await ethers.getSigners();
  const token = await (
    await ethers.getContractFactory("DuelStakeTokenFixture")
  ).deploy();
  const tokenAddress = await token.getAddress();
  const game = await (
    await ethers.getContractFactory("HermesStakedRanked")
  ).deploy(relayer.address, submitter.address, tokenAddress);
  const gameAddress = await game.getAddress();
  const escrowAddress = await game.duelStakes();
  const escrow = await ethers.getContractAt("HermesDuelStakes", escrowAddress);
  for (const pilot of [host, guest, outsider])
    await token.mint(pilot.address, initial);
  await game.connect(host).createStakedChallenge(guest.address, price);

  async function deposit(
    pilot: HardhatEthersSigner,
    amount = price,
    duelId = 1n,
  ) {
    const { handles, inputProof } = await fhevm
      .createEncryptedInput(tokenAddress, pilot.address)
      .add64(amount)
      .encrypt();
    return token
      .connect(pilot)
      .confidentialTransferAndCall(
        escrowAddress,
        handles[0],
        inputProof,
        ethers.AbiCoder.defaultAbiCoder().encode(["uint256"], [duelId]),
      );
  }

  async function verifyDeposit(pilot: HardhatEthersSigner, duelId = 1n) {
    const { fundingProof } = await escrow.getDeposit(duelId, pilot.address);
    const proof = await fhevm.publicDecrypt([fundingProof]);
    await escrow.verifyDeposit(
      duelId,
      pilot.address,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    );
    return proof;
  }

  async function verifyPayout(pilot: HardhatEthersSigner, duelId = 1n) {
    const { payoutProof } = await escrow.getDeposit(duelId, pilot.address);
    const proof = await fhevm.publicDecrypt([payoutProof]);
    await escrow.verifyPayout(
      duelId,
      pilot.address,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    );
    return proof;
  }

  async function fundBoth() {
    for (const pilot of [host, guest]) {
      await deposit(pilot);
      await verifyDeposit(pilot);
    }
  }

  async function flight(pilot: HardhatEthersSigner, duelId = 1n) {
    const permit = {
      pilot: pilot.address,
      relayer: relayer.address,
      ruleset: await game.RULESET(),
      nonce: ethers.id(`pilot ${duelId}`),
      expiresAt: (await time.latest()) + 180,
      maxAttempts: 1,
    };
    const signature = await pilot.signTypedData(
      {
        name: "Hermes Ranked",
        version: "1",
        chainId: 31337,
        verifyingContract: gameAddress,
      },
      types,
      permit,
    );
    return game
      .connect(relayer)
      .startRun(
        duelId,
        ethers.id(`request ${pilot.address} ${duelId}`),
        permit,
        signature,
      );
  }

  async function recordBoth(hostScore: number, guestScore: number) {
    for (const [pilot, score] of [
      [host, hostScore],
      [guest, guestScore],
    ] as const) {
      await flight(pilot);
      const input = await fhevm
        .createEncryptedInput(gameAddress, submitter.address)
        .add16(score)
        .encrypt();
      const run = await game.runByChallenge(1n, pilot.address);
      await game
        .connect(submitter)
        .recordScore(run, input.handles[0], input.inputProof);
    }
  }

  async function finalize() {
    const [result] = await game.getChallengeResult(1n);
    const proof = await fhevm.publicDecrypt([
      result.outcomeHandle,
      result.contextHandle,
    ]);
    await game.finalizeChallenge(
      1n,
      proof.abiEncodedClearValues,
      proof.decryptionProof,
    );
  }

  async function balance(pilot: HardhatEthersSigner) {
    return fhevm.userDecryptEuint(
      FhevmType.euint64,
      await token.balances(pilot.address),
      tokenAddress,
      pilot,
    );
  }

  return {
    host,
    guest,
    outsider,
    token,
    escrow,
    game,
    deposit,
    verifyDeposit,
    verifyPayout,
    fundBoth,
    flight,
    recordBoth,
    finalize,
    balance,
  };
}

describe("Hermes optional cUSDC duels", () => {
  it("keeps free duels open and requires two exact, verified stakes for a staked duel", async () => {
    const {
      host,
      guest,
      outsider,
      game,
      escrow,
      deposit,
      verifyDeposit,
      flight,
    } = await setup();
    await game.connect(host).createChallenge(guest.address);
    await expect(flight(host, 2n)).to.emit(game, "RunCommitted");
    await expect(
      game.connect(host).createStakedChallenge(guest.address, 1n << 63n),
    ).to.be.revertedWithCustomError(escrow, "InvalidStake");
    await expect(flight(host)).to.be.revertedWithCustomError(
      game,
      "DuelFundingPending",
    );
    await expect(deposit(outsider)).to.be.revertedWithCustomError(
      escrow,
      "InvalidDeposit",
    );
    await deposit(host);
    await expect(deposit(host)).to.be.revertedWithCustomError(
      escrow,
      "InvalidDeposit",
    );
    const proof = await verifyDeposit(host);
    await expect(
      escrow.verifyDeposit(
        1n,
        guest.address,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ),
    ).to.be.revertedWithCustomError(escrow, "InvalidDeposit");
    await deposit(guest);
    await expect(
      escrow.verifyDeposit(
        1n,
        guest.address,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ),
    ).to.be.reverted;
    await expect(flight(guest)).to.be.revertedWithCustomError(
      game,
      "DuelFundingPending",
    );
    await verifyDeposit(guest);
    expect(await escrow.isFunded(1n)).to.equal(true);
    await expect(flight(host)).to.emit(game, "RunCommitted");
  });

  it("rejects insufficient funds and returns the actual short deposit before accepting a retry", async () => {
    const { host, escrow, deposit, verifyDeposit, verifyPayout, balance } =
      await setup();
    await deposit(host, initial + 1n);
    await verifyDeposit(host);
    expect((await escrow.getDeposit(1n, host.address)).funding).to.equal(0);
    await deposit(host, price - 1n);
    await verifyDeposit(host);
    expect((await escrow.getDeposit(1n, host.address)).funding).to.equal(3);
    await escrow.connect(host).claim(1n);
    await verifyPayout(host);
    expect(await balance(host)).to.equal(initial);
    await deposit(host);
    await verifyDeposit(host);
    expect((await escrow.getDeposit(1n, host.address)).funding).to.equal(2);
  });

  it("pays the proof-verified winner once and retries an encrypted zero transfer", async () => {
    const {
      host,
      guest,
      outsider,
      token,
      escrow,
      fundBoth,
      recordBoth,
      finalize,
      verifyPayout,
      balance,
    } = await setup();
    await fundBoth();
    await recordBoth(700, 500);
    await expect(escrow.connect(host).claim(1n)).to.be.revertedWithCustomError(
      escrow,
      "NoClaim",
    );
    await finalize();
    for (const wallet of [guest, outsider]) {
      await expect(
        escrow.connect(wallet).claim(1n),
      ).to.be.revertedWithCustomError(escrow, "NoClaim");
    }
    await token.setFailTransfers(true);
    await escrow.connect(host).claim(1n);
    await expect(escrow.connect(host).claim(1n)).to.be.revertedWithCustomError(
      escrow,
      "NoClaim",
    );
    await verifyPayout(host);
    expect(await balance(host)).to.equal(initial - price);
    await token.setFailTransfers(false);
    await escrow.connect(host).claim(1n);
    const proof = await verifyPayout(host);
    expect(await balance(host)).to.equal(initial + price);
    expect(await balance(guest)).to.equal(initial - price);
    await expect(
      escrow.verifyPayout(
        1n,
        host.address,
        proof.abiEncodedClearValues,
        proof.decryptionProof,
      ),
    ).to.be.revertedWithCustomError(escrow, "InvalidProof");
    await expect(escrow.connect(host).claim(1n)).to.be.revertedWithCustomError(
      escrow,
      "NoClaim",
    );
  });

  it("refunds each pilot after a verified draw", async () => {
    const {
      host,
      guest,
      escrow,
      fundBoth,
      recordBoth,
      finalize,
      verifyPayout,
      balance,
    } = await setup();
    await fundBoth();
    await recordBoth(500, 500);
    await finalize();
    for (const pilot of [host, guest]) {
      await escrow.connect(pilot).claim(1n);
      await verifyPayout(pilot);
      expect(await balance(pilot)).to.equal(initial);
    }
  });

  it("refunds an unverified deposit at the entry cutoff", async () => {
    const { host, escrow, game, deposit, verifyPayout, balance } =
      await setup();
    await deposit(host);
    const { entryDeadline } = await game.getChallenge(1n);
    await time.setNextBlockTimestamp(entryDeadline);
    await escrow.connect(host).claim(1n);
    await verifyPayout(host);
    expect(await balance(host)).to.equal(initial);
  });

  it("returns both stakes when a score is missing at the submission cutoff", async () => {
    const { host, guest, escrow, game, fundBoth, verifyPayout, balance } =
      await setup();
    await fundBoth();
    const { submissionDeadline } = await game.getChallenge(1n);
    await time.setNextBlockTimestamp(submissionDeadline);
    for (const pilot of [host, guest]) {
      await escrow.connect(pilot).claim(1n);
      await verifyPayout(pilot);
      expect(await balance(pilot)).to.equal(initial);
    }
  });

  it("uses the proof cutoff even when a late game result is eventually published", async () => {
    const {
      host,
      guest,
      game,
      escrow,
      fundBoth,
      recordBoth,
      finalize,
      verifyPayout,
      balance,
    } = await setup();
    await fundBoth();
    await recordBoth(300, 700);
    const { submissionDeadline } = await game.getChallenge(1n);
    await time.increaseTo(submissionDeadline);
    await expect(escrow.connect(host).claim(1n)).to.be.revertedWithCustomError(
      escrow,
      "NoClaim",
    );
    await time.setNextBlockTimestamp(
      submissionDeadline + (await escrow.PROOF_GRACE()),
    );
    await finalize();
    for (const pilot of [host, guest]) {
      await escrow.connect(pilot).claim(1n);
      await verifyPayout(pilot);
      expect(await balance(pilot)).to.equal(initial);
    }
  });
});
