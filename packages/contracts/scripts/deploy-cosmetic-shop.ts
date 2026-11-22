import { writeFile } from "node:fs/promises";
import { ethers, network } from "hardhat";

const tokenAddress = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
const price = 1_000_000n;

async function main() {
  const rpc = process.env.RANKED_SEPOLIA_RPC_URL;
  const key = process.env.RANKED_DEPLOYER_PRIVATE_KEY;
  const ranked = process.env.SHOP_RANKED_CONTRACT_ADDRESS;
  const treasury = process.env.SHOP_TREASURY_ADDRESS;
  if (
    network.name !== "sepolia" ||
    !rpc ||
    !key ||
    !ranked ||
    !ethers.isAddress(ranked) ||
    !treasury ||
    !ethers.isAddress(treasury) ||
    treasury === ethers.ZeroAddress
  ) {
    throw new Error("Explicit Sepolia shop configuration is required");
  }
  const provider = new ethers.JsonRpcProvider(rpc);
  if ((await provider.getNetwork()).chainId !== 11155111n)
    throw new Error("Wrong deployment network");
  const signer = new ethers.Wallet(key, provider);
  const shop = await (
    await ethers.getContractFactory("HermesCosmeticShop", signer)
  ).deploy(ranked, tokenAddress, treasury, price);
  const receipt = await shop.deploymentTransaction()!.wait(2);
  if (receipt?.status !== 1) throw new Error("Deployment did not confirm");
  const json =
    JSON.stringify(
      {
        chainId: 11155111,
        address: await shop.getAddress(),
        blockNumber: receipt.blockNumber,
        transactionHash: receipt.hash,
        ranked: await shop.ranked(),
        treasury: await shop.treasury(),
        demoToken: await shop.demoToken(),
        tokenDecimals: Number(await shop.DEMO_TOKEN_DECIMALS()),
        cosmeticPrice: (await shop.cosmeticPrice()).toString(),
        firstShopWeek: (await shop.firstShopWeek()).toString(),
      },
      null,
      2,
    ) + "\n";
  await writeFile("deployment.cosmetic-shop.sepolia.json", json);
  console.log(json);
}

void main().catch(() => {
  console.error(
    "Shop deployment failed. Check the explicit Sepolia configuration and signer funds.",
  );
  process.exitCode = 1;
});
