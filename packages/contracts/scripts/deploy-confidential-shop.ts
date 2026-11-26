import { writeFile } from "node:fs/promises";
import { artifacts, ethers, network } from "hardhat";
import legacy from "../deployment.cosmetic-shop.ranked.sepolia.json";
import stake from "../deployment.staked-ranked.sepolia.json";

async function main() {
  const rpc = process.env.RANKED_SEPOLIA_RPC_URL;
  const key = process.env.RANKED_DEPLOYER_PRIVATE_KEY;
  const treasury = process.env.SHOP_TREASURY_ADDRESS;
  const predecessor = process.env.SHOP_LEGACY_CONTRACT_ADDRESS;
  if (
    network.name !== "sepolia" ||
    !rpc ||
    !key ||
    !treasury ||
    !ethers.isAddress(treasury) ||
    treasury === ethers.ZeroAddress ||
    !predecessor ||
    ethers.getAddress(predecessor) !== ethers.getAddress(legacy.address)
  ) {
    throw new Error(
      "Explicit Sepolia confidential shop configuration is required",
    );
  }
  const provider = new ethers.JsonRpcProvider(rpc);
  if ((await provider.getNetwork()).chainId !== 11155111n)
    throw new Error("Wrong deployment network");
  const signer = new ethers.Wallet(key, provider);
  const previous = await ethers.getContractAt(
    "HermesCosmeticShop",
    predecessor,
    signer,
  );
  if (
    ethers.getAddress(await previous.ranked()) !==
    ethers.getAddress(legacy.ranked)
  )
    throw new Error("Legacy shop is attached to the wrong leaderboard");
  const factory = await ethers.getContractFactory(
    "HermesConfidentialShop",
    signer,
  );
  const shop = await factory.deploy(predecessor, stake.stakeToken, treasury);
  const tx = shop.deploymentTransaction()!;
  // Report the submitted hash before waiting for confirmation.
  const recordPath = "deployment.confidential-shop.sepolia.json";
  console.log("Confidential shop deployment submitted", tx.hash);
  const receipt = await tx.wait(2);
  if (receipt?.status !== 1) throw new Error("Deployment did not confirm");
  const address = await shop.getAddress();
  const artifact = await artifacts.readArtifact("HermesConfidentialShop");
  const build = await artifacts.getBuildInfo(
    `${artifact.sourceName}:${artifact.contractName}`,
  );
  const output =
    build?.output.contracts[artifact.sourceName]?.[artifact.contractName]?.evm
      .deployedBytecode;
  if (!output) throw new Error("Compiler build metadata missing");
  const references = Object.values(output.immutableReferences ?? {}).flat();
  function mask(code: string) {
    const bytes = ethers.getBytes(code);
    for (const { start, length } of references)
      bytes.fill(0, start, start + length);
    return ethers.hexlify(bytes);
  }
  if (
    receipt.contractAddress !== address ||
    tx.data !==
      (
        await factory.getDeployTransaction(
          predecessor,
          stake.stakeToken,
          treasury,
        )
      ).data ||
    mask(await provider.getCode(address, receipt.blockNumber)) !==
      mask(artifact.deployedBytecode) ||
    ethers.getAddress(await shop.token()) !==
      ethers.getAddress(stake.stakeToken) ||
    ethers.getAddress(await shop.legacyShop()) !==
      ethers.getAddress(predecessor) ||
    ethers.getAddress(await shop.ranked()) !==
      ethers.getAddress(legacy.ranked) ||
    ethers.getAddress(await shop.treasury()) !== ethers.getAddress(treasury)
  ) {
    throw new Error("Confidential shop deployment verification failed");
  }
  const record = {
    chainId: 11155111,
    address,
    blockNumber: receipt.blockNumber,
    transactionHash: receipt.hash,
    deploymentGas: receipt.gasUsed.toString(),
    ranked: await shop.ranked(),
    treasury: await shop.treasury(),
    legacyShop: await shop.legacyShop(),
    token: await shop.token(),
    tokenDecimals: 6,
    firstShopWeek: String(await shop.firstShopWeek()),
    cosmeticPrices: (await shop.getCosmeticPrices()).map(String),
  };
  await writeFile(recordPath, JSON.stringify(record, null, 2) + "\n");
  console.log(JSON.stringify(record, null, 2));
}

void main().catch(() => {
  console.error(
    "Confidential shop deployment did not complete. Check configuration and any submitted hash before retrying.",
  );
  process.exitCode = 1;
});
