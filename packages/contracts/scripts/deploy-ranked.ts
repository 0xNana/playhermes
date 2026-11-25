import { writeFile } from "node:fs/promises";
import { ethers, network } from "hardhat";

async function main() {
  const rpc = process.env.RANKED_SEPOLIA_RPC_URL;
  const privateKey = process.env.RANKED_DEPLOYER_PRIVATE_KEY;
  const relayer = process.env.RANKED_RELAYER_ADDRESS;
  const submitter = process.env.RANKED_SCORE_SUBMITTER_ADDRESS;
  const staked = process.env.RANKED_DEPLOY_STAKES === "true";
  if (
    network.name !== "sepolia" ||
    !rpc ||
    !privateKey ||
    !relayer ||
    !submitter ||
    !ethers.isAddress(relayer) ||
    !ethers.isAddress(submitter)
  ) {
    throw new Error("Explicit ranked deployment configuration is required");
  }
  const provider = new ethers.JsonRpcProvider(rpc);
  if ((await provider.getNetwork()).chainId !== 11155111n)
    throw new Error("Wrong deployment network");
  const signer = new ethers.Wallet(privateKey, provider);
  const token = "0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639";
  const game = staked
    ? await (
        await ethers.getContractFactory("HermesStakedRanked", signer)
      ).deploy(relayer, submitter, token)
    : await (
        await ethers.getContractFactory("HermesRanked", signer)
      ).deploy(relayer, submitter);
  const receipt = await game.deploymentTransaction()!.wait(2);
  if (receipt?.status !== 1) throw new Error("Deployment did not confirm");
  const address = await game.getAddress();
  const duelStakes = staked
    ? await (
        await ethers.getContractAt("HermesStakedRanked", address, signer)
      ).duelStakes()
    : undefined;
  const deployment = {
    chainId: 11155111,
    address,
    blockNumber: receipt.blockNumber,
    transactionHash: receipt.hash,
    relayer: await game.relayer(),
    scoreSubmitter: await game.scoreSubmitter(),
    ...(duelStakes ? { duelStakes, stakeToken: token } : {}),
  };
  const json = JSON.stringify(deployment, null, 2) + "\n";
  await writeFile(
    staked
      ? "deployment.staked-ranked.sepolia.json"
      : "deployment.ranked.sepolia.json",
    json,
  );
  console.log(json);
}

void main().catch(() => {
  console.error(
    "Ranked deployment failed. Check explicit network, signer, roles, and funds.",
  );
  process.exitCode = 1;
});
