import { artifacts, ethers } from "hardhat";
import recordedDeployment from "../deployment.sepolia.json";

// solc 0.8.27 appends a CBOR map with an IPFS hash and compiler version.
// Preserve every byte outside the source metadata hash.
const solidityMetadata =
  /(a2646970667358221220)[0-9a-f]{64}(64736f6c6343[0-9a-f]{6}0033)$/;

function withNeutralSourceHash(bytecode: string) {
  const match = solidityMetadata.exec(bytecode);
  if (!match) return undefined;
  const [, prefix, suffix] = match;
  return bytecode.slice(0, match.index) + prefix + "0".repeat(64) + suffix;
}

async function main() {
  const address = process.env.GAME_ADDRESS;
  if (!address || !ethers.isAddress(address))
    throw new Error("Set GAME_ADDRESS");
  if ((await ethers.provider.getNetwork()).chainId !== 11155111n)
    throw new Error("Expected Sepolia");
  const code = (await ethers.provider.getCode(address)).toLowerCase();
  if (code === "0x") throw new Error("No deployed code");
  const artifact = await artifacts.readArtifact("HermesTacticalGame");
  const expected = artifact.deployedBytecode.toLowerCase();
  const exactMatch = code === expected;
  if (!exactMatch) {
    const recordedCode = withNeutralSourceHash(code);
    if (
      ethers.getAddress(address) !==
        ethers.getAddress(recordedDeployment.address) ||
      ethers.keccak256(code) !== recordedDeployment.runtimeCodeHash ||
      !recordedCode ||
      recordedCode !== withNeutralSourceHash(expected)
    ) {
      throw new Error("Deployed bytecode does not match the tactical artifact");
    }
  }
  const game = await ethers.getContractAt("HermesTacticalGame", address);
  if ((await game.BUDGET()) !== 24n)
    throw new Error("Unexpected game configuration");
  if ((await game.TURN_SECONDS()) !== 180n)
    throw new Error("Unexpected turn deadline");
  console.log(
    "Read-only deployment smoke passed:",
    address,
    exactMatch
      ? "bytecode: exact artifact match"
      : "bytecode: recorded hash and executable match",
    "turnSeconds: 180",
    "matches:",
    String(await game.matchCount()),
  );
  console.log(
    "This check does not replace the two-wallet encrypted full-match acceptance test.",
  );
}
main().catch(() => {
  console.error(
    "Smoke failed. Verify GAME_ADDRESS and Sepolia RPC configuration.",
  );
  process.exitCode = 1;
});
