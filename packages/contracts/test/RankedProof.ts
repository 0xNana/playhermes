import { expect } from "chai";
import { ethers, fhevm } from "hardhat";

describe("Ranked public proof integration", () => {
  it("verifies the exact uint8 outcome and uint256 context bytes in handle order", async () => {
    const fixture = await (
      await ethers.getContractFactory("RankedProofFixture")
    ).deploy();
    const context = BigInt(
      ethers.id("Hermes ranked proof fixture, snapshot 1"),
    );
    const outcome = 2n;
    await fixture.prepare(outcome, context);
    const handles = Array.from(await fixture.handles());

    const publicResult = await fhevm.publicDecrypt(handles);
    const abi = ethers.AbiCoder.defaultAbiCoder();
    expect(publicResult.clearValues[handles[0] as `0x${string}`]).to.equal(
      outcome,
    );
    expect(publicResult.clearValues[handles[1] as `0x${string}`]).to.equal(
      context,
    );
    expect(publicResult.abiEncodedClearValues).to.equal(
      abi.encode(["uint8", "uint256"], [outcome, context]),
    );
    await expect(fixture.check(outcome, context, publicResult.decryptionProof))
      .not.to.be.reverted;

    const reversed = await fhevm.publicDecrypt([...handles].reverse());
    expect(reversed.abiEncodedClearValues).to.equal(
      abi.encode(["uint256", "uint8"], [context, outcome]),
    );
    await expect(fixture.check(outcome, context, reversed.decryptionProof)).to
      .be.reverted;
    await expect(fixture.check(1, context, publicResult.decryptionProof)).to.be
      .reverted;
    await expect(
      fixture.check(outcome, context + 1n, publicResult.decryptionProof),
    ).to.be.reverted;

    await fixture.prepare(outcome, context + 1n);
    await expect(fixture.check(outcome, context, publicResult.decryptionProof))
      .to.be.reverted;
  });
});
