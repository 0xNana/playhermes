import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import type { HermesTacticalGame } from "../types";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("HermesTacticalGame", function () {
  let game: HermesTacticalGame;
  let pilots: HardhatEthersSigner[];
  let address: string;
  const balanced = [4, 4, 4, 4, 4, 4];
  async function load(player: number, values = balanced, id = 1n) {
    const input = fhevm.createEncryptedInput(address, pilots[player].address);
    values.forEach((v) => input.add8(v));
    const encrypted = await input.encrypt();
    return game
      .connect(pilots[player])
      .submitLoadout(
        id,
        encrypted.handles as [
          Uint8Array,
          Uint8Array,
          Uint8Array,
          Uint8Array,
          Uint8Array,
          Uint8Array,
        ],
        encrypted.inputProof,
      );
  }
  async function setup(values0 = balanced, values1 = balanced) {
    await game.connect(pilots[0]).createMatch(0, ethers.ZeroAddress);
    await game.connect(pilots[1]).joinMatch(1, 1);
    await load(0, values0);
    await load(1, values1);
    await game.connect(pilots[0]).startMatch(1);
  }
  async function decrypt(player: number, handle: string) {
    return fhevm.userDecryptEuint(
      FhevmType.euint8,
      handle,
      address,
      pilots[player],
    );
  }
  beforeEach(async function () {
    if (!fhevm.isMock)
      throw new Error(
        "Run local mock suite on Hardhat; use the explicit Sepolia smoke script for live testing.",
      );
    pilots = await ethers.getSigners();
    game = (await (
      await ethers.getContractFactory("HermesTacticalGame")
    ).deploy()) as unknown as HermesTacticalGame;
    address = await game.getAddress();
  });
  it("creates unique IDs, reserves invites, and rejects duplicate/third pilots", async function () {
    await expect(game.createMatch(0, pilots[1].address))
      .to.emit(game, "MatchCreated")
      .withArgs(1, pilots[0].address, pilots[1].address);
    await expect(
      game.connect(pilots[2]).joinMatch(1, 0),
    ).to.be.revertedWithCustomError(game, "NotInvited");
    await expect(game.joinMatch(1, 0)).to.be.revertedWithCustomError(
      game,
      "InvalidPilot",
    );
    await game.connect(pilots[1]).joinMatch(1, 1);
    await expect(
      game.connect(pilots[2]).joinMatch(1, 0),
    ).to.be.revertedWithCustomError(game, "InvalidState");
    await game.createMatch(1, ethers.ZeroAddress);
    expect(await game.matchCount()).eq(2);
  });
  it("requires two committed loadouts and participant-only readiness", async function () {
    await game.createMatch(0, ethers.ZeroAddress);
    await expect(game.startMatch(1)).to.be.revertedWithCustomError(
      game,
      "NotReady",
    );
    await game.connect(pilots[1]).joinMatch(1, 1);
    await expect(load(2)).to.be.revertedWithCustomError(game, "InvalidPilot");
    await load(0);
    await load(1);
    await expect(load(0)).to.be.revertedWithCustomError(game, "AlreadyReady");
    await expect(
      game.connect(pilots[2]).startMatch(1),
    ).to.be.revertedWithCustomError(game, "InvalidPilot");
    await game.startMatch(1);
    expect((await game.getMatch(1)).status).eq(1);
  });
  it("keeps valid capabilities private and denies cross-wallet decryption", async function () {
    await setup();
    const own = await game.getPrivateState(1, 0);
    expect(await decrypt(0, own.power)).eq(4);
    expect(await decrypt(0, own.hp)).eq(24);
    let denied = false;
    try {
      await decrypt(1, own.power);
    } catch {
      denied = true;
    }
    expect(denied, "opponent must not decrypt power").eq(true);
  });
  it("neutralizes overbudget and overflowing values with no public validity branch", async function () {
    await setup([255, 255, 255, 255, 255, 255], [8, 8, 8, 8, 0, 0]);
    for (const i of [0, 1]) {
      const state = await game.getPrivateState(1, i);
      expect(await decrypt(i, state.power)).eq(0);
      expect(await decrypt(i, state.armor)).eq(0);
      expect(await decrypt(i, state.primaryAmmo)).eq(1);
    }
  });
  it("rejects malformed proofs and proofs bound to another wallet/contract", async function () {
    await game.createMatch(0, ethers.ZeroAddress);
    const input = fhevm.createEncryptedInput(address, pilots[1].address);
    balanced.forEach((v) => input.add8(v));
    const enc = await input.encrypt();
    await expect(
      game.submitLoadout(
        1,
        enc.handles as [
          Uint8Array,
          Uint8Array,
          Uint8Array,
          Uint8Array,
          Uint8Array,
          Uint8Array,
        ],
        enc.inputProof,
      ),
    ).to.be.reverted;
    await expect(
      game.submitLoadout(
        1,
        enc.handles as [
          Uint8Array,
          Uint8Array,
          Uint8Array,
          Uint8Array,
          Uint8Array,
          Uint8Array,
        ],
        "0x1234",
      ),
    ).to.be.reverted;
  });
  it("enforces adjacent bounded moves, occupancy, ownership and one action", async function () {
    await setup();
    await expect(
      game.connect(pilots[1]).move(1, 8, 6, 1, 3),
    ).to.be.revertedWithCustomError(game, "NotYourTurn");
    await expect(game.move(1, 12, 5, 1, 1)).to.be.revertedWithCustomError(
      game,
      "IllegalMove",
    );
    await expect(game.move(1, 4, 5, 1, 1)).to.be.revertedWithCustomError(
      game,
      "IllegalMove",
    );
    await game.move(1, 3, 5, 1, 1);
    await expect(game.move(1, 4, 5, 1, 1)).to.be.revertedWithCustomError(
      game,
      "NotYourTurn",
    );
    expect((await game.getMatch(1)).turn).eq(2);
  });
  it("expires turns deterministically and rejects late actions", async function () {
    expect(await game.TURN_SECONDS()).eq(180);
    await setup();
    await expect(game.forfeitTimedOutMatch(1)).to.be.revertedWithCustomError(
      game,
      "TooEarly",
    );
    await time.increaseTo((await game.getMatch(1)).deadline + 1n);
    await expect(game.move(1, 3, 5, 1, 1)).to.be.revertedWithCustomError(
      game,
      "DeadlinePassed",
    );
    await game.connect(pilots[2]).forfeitTimedOutMatch(1);
    expect((await game.getMatch(1)).winner).eq(pilots[1].address);
  });
  async function closeRange() {
    await game.move(1, 3, 5, 1, 1);
    await game.connect(pilots[1]).move(1, 8, 6, 1, 3);
    await game.move(1, 4, 5, 1, 1);
    await game.connect(pilots[1]).move(1, 7, 6, 1, 3);
  }
  async function proof() {
    const m = await game.getMatch(1);
    const decrypted = await fhevm.publicDecrypt([m.result]);
    return {
      turn: m.pendingTurn,
      result: Number(decrypted.clearValues[m.result as `0x${string}`]),
      proof: decrypted.decryptionProof,
    };
  }
  async function settle() {
    const p = await proof();
    await game.connect(pilots[2]).claimWin(1, p.turn, p.result, p.proof);
    return p;
  }
  it("privately scans, rejects enemy scan decryption, and clears locks on movement", async function () {
    await setup(balanced, [0, 0, 0, 8, 8, 8]);
    await game.scan(1);
    const s = await game.getPrivateState(1, 0);
    expect(await decrypt(0, s.scanQuality)).eq(2);
    let denied = false;
    try {
      await decrypt(1, s.scanQuality);
    } catch {
      denied = true;
    }
    expect(denied).eq(true);
    await game.connect(pilots[1]).move(1, 8, 6, 1, 3);
    expect(await decrypt(0, (await game.getPrivateState(1, 0)).scanQuality)).eq(
      0,
    );
  });
  it("enforces weapon range and resolves zero-ammo attempts without underflow", async function () {
    await setup([0, 0, 0, 8, 0, 0], [0, 0, 0, 0, 0, 0]);
    await expect(game.engage(1, false)).to.be.revertedWithCustomError(
      game,
      "OutOfRange",
    );
    await closeRange();
    await game.engage(1, false);
    expect(await decrypt(0, (await game.getPrivateState(1, 0)).primaryAmmo)).eq(
      0,
    );
    expect(await decrypt(1, (await game.getPrivateState(1, 1)).hp)).eq(24);
    const p = await settle();
    expect(p.result).eq(0);
    await expect(
      game.claimWin(1, p.turn, p.result, p.proof),
    ).to.be.revertedWithCustomError(game, "StaleResult");
  });
  it("consumes ammunition, applies armor, and exposes only a private hit bit", async function () {
    await setup([0, 0, 0, 8, 8, 8], [8, 0, 0, 0, 8, 8]);
    await closeRange();
    const receipt = await (await game.engage(1, false)).wait();
    console.log("engage gasUsed:", receipt!.gasUsed.toString());
    const attacker = await game.getPrivateState(1, 0),
      defender = await game.getPrivateState(1, 1);
    expect(await decrypt(0, attacker.primaryAmmo)).eq(7);
    expect(await decrypt(0, attacker.lastHit)).eq(1);
    expect(await decrypt(1, defender.hp)).eq(19);
    for (const handle of [
      defender.hp,
      defender.armor,
      defender.primaryAmmo,
      defender.ecm,
    ]) {
      let denied = false;
      try {
        await decrypt(0, handle);
      } catch {
        denied = true;
      }
      expect(denied).eq(true);
    }
    let denied = false;
    try {
      await decrypt(1, attacker.lastHit);
    } catch {
      denied = true;
    }
    expect(denied).eq(true);
    await settle();
  });
  it("rejects forged and stale victory proofs and completes a real encrypted full match", async function () {
    await setup([0, 0, 0, 8, 8, 8], [0, 0, 0, 0, 0, 0]);
    await closeRange();
    await game.engage(1, false);
    const p = await proof();
    await expect(game.claimWin(1, p.turn, 1, p.proof)).to.be.reverted;
    await expect(game.claimWin(1, p.turn, 0, "0x1234")).to.be.reverted;
    await expect(
      game.claimWin(1, p.turn + 1n, 0, p.proof),
    ).to.be.revertedWithCustomError(game, "StaleResult");
    await game.claimWin(1, p.turn, p.result, p.proof);
    await game.connect(pilots[1]).scan(1);
    await game.engage(1, false);
    await expect(
      game.claimWin(1, (await game.getMatch(1)).pendingTurn, 0, p.proof),
    ).to.be.reverted;
    const won = await settle();
    expect(won.result).eq(1);
    expect((await game.getMatch(1)).winner).eq(pilots[0].address);
    expect(await decrypt(1, (await game.getPrivateState(1, 1)).hp)).eq(0);
    await expect(game.engage(1, false)).to.be.revertedWithCustomError(
      game,
      "InvalidState",
    );
    await expect(
      game.claimWin(1, won.turn, won.result, won.proof),
    ).to.be.revertedWithCustomError(game, "StaleResult");
  });
  it("requires an onchain lock for secondary fire and consumes it", async function () {
    await setup([0, 0, 0, 8, 8, 8], [0, 0, 0, 0, 0, 0]);
    await closeRange();
    await game.engage(1, true);
    await settle();
    expect(await decrypt(1, (await game.getPrivateState(1, 1)).hp)).eq(24);
    await game.connect(pilots[1]).scan(1);
    await game.scan(1);
    await game.connect(pilots[1]).scan(1);
    await game.engage(1, true);
    await settle();
    expect(await decrypt(1, (await game.getPrivateState(1, 1)).hp)).eq(8);
    expect(await decrypt(0, (await game.getPrivateState(1, 0)).scanQuality)).eq(
      0,
    );
  });
  it("cancels stalled KMS settlement without awarding a fabricated winner", async function () {
    await setup();
    await closeRange();
    await game.engage(1, false);
    await time.increaseTo((await game.getMatch(1)).deadline + 1n);
    await game.forfeitTimedOutMatch(1);
    expect((await game.getMatch(1)).status).eq(4);
    expect((await game.getMatch(1)).winner).eq(ethers.ZeroAddress);
    await expect(game.forfeitTimedOutMatch(1)).to.be.revertedWithCustomError(
      game,
      "InvalidState",
    );
  });
  it("isolates match state and cancels abandoned lobbies", async function () {
    await setup();
    const original = await game.getPrivateState(1, 0);
    await game.createMatch(1, ethers.ZeroAddress);
    await load(0, [0, 0, 0, 0, 0, 0], 2n);
    expect((await game.getPrivateState(1, 0)).power).eq(original.power);
    expect(await decrypt(0, (await game.getPrivateState(2, 0)).power)).eq(0);
    await time.increaseTo((await game.getMatch(2)).deadline + 1n);
    await game.forfeitTimedOutMatch(2);
    expect((await game.getMatch(2)).status).eq(4);
  });

  it("records local gas and plugin-estimated HCU for critical actions", async function () {
    const metrics: Record<
      string,
      { gas: string; globalHCU: number; maxHCUDepth: number }
    > = {};
    async function measure(
      name: string,
      tx: Awaited<ReturnType<typeof game.scan>>,
    ) {
      const receipt = (await tx.wait())!;
      const hcu = fhevm.computeTransactionHCU(receipt);
      metrics[name] = {
        gas: receipt.gasUsed.toString(),
        globalHCU: hcu.globalHCU,
        maxHCUDepth: hcu.maxHCUDepth,
      };
    }
    await game.createMatch(0, ethers.ZeroAddress);
    await game.connect(pilots[1]).joinMatch(1, 1);
    await measure("loadout", await load(0));
    await load(1);
    await game.startMatch(1);
    await measure("move", await game.move(1, 3, 5, 1, 1));
    await game.connect(pilots[1]).move(1, 8, 6, 1, 3);
    await game.move(1, 4, 5, 1, 1);
    await game.connect(pilots[1]).move(1, 7, 6, 1, 3);
    await measure("scan", await game.scan(1));
    await game.connect(pilots[1]).scan(1);
    await measure("secondary", await game.engage(1, true));
    await settle();
    await game.connect(pilots[1]).scan(1);
    await measure("primary", await game.engage(1, false));
    await settle();
    console.log("LOCAL_FHE_METRICS", JSON.stringify(metrics));
    const { writeFileSync } = await import("node:fs");
    writeFileSync(
      "../../docs/local-fhe-metrics.json",
      JSON.stringify(metrics, null, 2) + "\n",
    );
  });
  it("rejects out-of-cap allocations even when their sum fits the budget", async () => {
    await game.createMatch(0, ethers.ZeroAddress);
    await load(0, [9, 0, 0, 0, 0, 0]);
    const state = await game.getPrivateState(1, 0);
    expect(await decrypt(0, state.armor)).eq(0);
    expect(await decrypt(0, state.primaryAmmo)).eq(1);
  });
  it("never grants even the scanner direct decryption of the lock capability", async () => {
    await setup();
    await game.scan(1);
    const state = await game.getPrivateState(1, 0);
    for (const pilot of [0, 1]) {
      let denied = false;
      try {
        await fhevm.userDecryptEbool(state.targetLock, address, pilots[pilot]);
      } catch {
        denied = true;
      }
      expect(denied).eq(true);
    }
  });
  it("ends prolonged legal play at the turn cap without inventing a winner", async () => {
    await setup();
    for (let turn = 0; turn < 32; turn++)
      await game.connect(pilots[turn % 2]).scan(1);
    const match = await game.getMatch(1);
    expect(match.status).eq(3);
    expect(match.winner).eq(ethers.ZeroAddress);
  });
});
