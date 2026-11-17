import { artifacts, ethers } from "hardhat";
async function main() {
  const address = process.env.GAME_ADDRESS;
  if (!address || !ethers.isAddress(address))
    throw new Error("Set GAME_ADDRESS");
  if ((await ethers.provider.getNetwork()).chainId !== 11155111n)
    throw new Error("Expected Sepolia");
  const code = await ethers.provider.getCode(address);
  if (code === "0x") throw new Error("No deployed code");
  const expected = (await artifacts.readArtifact("CipherSkiesGame"))
    .deployedBytecode;
  if (code.toLowerCase() !== expected.toLowerCase())
    throw new Error("Deployed bytecode does not match local artifact");
  const game = await ethers.getContractAt("CipherSkiesGame", address);
  if ((await game.BUDGET()) !== 24n)
    throw new Error("Unexpected game configuration");
  if ((await game.TURN_SECONDS()) !== 180n)
    throw new Error("Unexpected turn deadline");
  console.log(
    "Read-only deployment smoke passed:",
    address,
    "bytecode: matched",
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
