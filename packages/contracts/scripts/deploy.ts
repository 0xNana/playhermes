import { ethers, network } from "hardhat";
import { writeFile } from "node:fs/promises";
async function main() {
  if (network.name === "sepolia" && !process.env.DEPLOYER_PRIVATE_KEY)
    throw new Error("Set DEPLOYER_PRIVATE_KEY in the ignored root .env");
  if (
    (await ethers.provider.getNetwork()).chainId !== 11155111n &&
    network.name === "sepolia"
  )
    throw new Error("Wrong network");
  const game = await (
    await ethers.getContractFactory("HermesTacticalGame")
  ).deploy();
  await game.waitForDeployment();
  const receipt = await game.deploymentTransaction()!.wait(2);
  const address = await game.getAddress();
  if (receipt?.status !== 1) throw new Error("Deployment was not confirmed");
  const runtime = await ethers.provider.getCode(address, receipt.blockNumber);
  if (runtime === "0x") throw new Error("No deployed code");
  const deployment = {
    address,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    blockNumber: receipt.blockNumber,
    transactionHash: receipt.hash,
    runtimeCodeHash: ethers.keccak256(runtime),
  };
  await writeFile(
    `deployment.${network.name}.json`,
    JSON.stringify(deployment, null, 2) + "\n",
  );
  console.log(JSON.stringify(deployment, null, 2));
  console.log(
    `Set VITE_GAME_ADDRESS=${address} and VITE_DEPLOYMENT_BLOCK=${receipt.blockNumber} in apps/web/.env.local`,
  );
}
main().catch(() => {
  console.error(
    "Deployment failed. Check network, configured signer and gas funds. No private key is logged.",
  );
  process.exitCode = 1;
});
