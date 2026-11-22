import type { Provider } from "ethers";
import { artifacts, ethers } from "hardhat";

const contractName = "contracts/HermesRanked.sol:HermesRanked";

export async function assertRankedRuntime(provider: Provider, address: string) {
  const artifact = await artifacts.readArtifact(contractName);
  const build = await artifacts.getBuildInfo(contractName);
  const compiled =
    build?.output.contracts[artifact.sourceName][artifact.contractName];
  if (!compiled) throw new Error("Ranked build information is missing");

  const expected = ethers.getBytes(artifact.deployedBytecode);
  const actual = ethers.getBytes(await provider.getCode(address));
  if (actual.length === 0 || actual.length !== expected.length) {
    throw new Error(
      "Ranked runtime bytecode length differs from its compiled artifact",
    );
  }
  // Solidity patches these compiler-declared byte ranges during deployment.
  // The smoke command checks the public constructor roles separately.
  for (const { start, length } of Object.values(
    compiled.evm.deployedBytecode.immutableReferences ?? {},
  ).flat()) {
    actual.fill(0, start, start + length);
    expected.fill(0, start, start + length);
  }
  if (ethers.hexlify(actual) !== ethers.hexlify(expected)) {
    throw new Error(
      "Ranked runtime bytecode differs from its compiled artifact",
    );
  }
}

async function main() {
  const rpc = process.env.RANKED_SEPOLIA_RPC_URL;
  const address = process.env.RANKED_CONTRACT_ADDRESS;
  const relayer = process.env.RANKED_RELAYER_ADDRESS;
  const submitter = process.env.RANKED_SCORE_SUBMITTER_ADDRESS;
  if (
    !rpc ||
    !address ||
    !relayer ||
    !submitter ||
    ![address, relayer, submitter].every(ethers.isAddress)
  ) {
    throw new Error(
      "Ranked Sepolia RPC, contract and both public role addresses are required",
    );
  }
  const provider = new ethers.JsonRpcProvider(rpc);
  try {
    const { chainId } = await provider.getNetwork();
    if (chainId !== 11155111n) throw new Error("Expected Sepolia");
    await assertRankedRuntime(provider, address);
    const artifact = await artifacts.readArtifact(contractName);
    const ranked = new ethers.Contract(address, artifact.abi, provider);
    const [actualRelayer, actualSubmitter, ruleset, capacity, domain, week] =
      await Promise.all([
        ranked.relayer(),
        ranked.scoreSubmitter(),
        ranked.RULESET(),
        ranked.WEEKLY_CAPACITY(),
        ranked.eip712Domain(),
        ranked.currentWeek(),
      ]);
    if (
      actualRelayer !== ethers.getAddress(relayer) ||
      actualSubmitter !== ethers.getAddress(submitter) ||
      ruleset !== ethers.id("hermes/strait-run/v1") ||
      capacity !== 8n ||
      domain.name !== "Hermes Ranked" ||
      domain.version !== "1" ||
      domain.chainId !== chainId ||
      domain.verifyingContract !== ethers.getAddress(address)
    )
      throw new Error(
        "Ranked roles, version, or typed-data domain do not match",
      );
    console.log(
      `Verified HermesRanked on Sepolia at ${ethers.getAddress(address)}. Current week ${week}.`,
    );
  } finally {
    provider.destroy();
  }
}

if (require.main === module) {
  void main().catch(() => {
    console.error(
      "Ranked Sepolia verification failed. Check the RPC, public addresses and Sepolia compile profile.",
    );
    process.exitCode = 1;
  });
}
