import { WEEKLY_CAPACITY, WEEKLY_STATUS } from "@hermes/shared/ranked";
import { hermesRankedAbi as abi } from "@hermes/shared/ranked-abi";
import { createConfig, MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { sepolia as zamaSepolia } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { ViemProvider } from "@zama-fhe/sdk/viem";
import {
  createPublicClient,
  createWalletClient,
  decodeAbiParameters,
  encodeAbiParameters,
  getAddress,
  http,
  isAddress,
  keccak256,
  parseAbi,
  stringToHex,
  zeroAddress,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

// Sepolia executor from the pinned ZamaEthereumConfig in @fhevm/solidity.
const executor = "0x92C920834Ec8941d2C77D188936E1f7A6f49c127";
const hcuAbi = parseAbi([
  "function getHCULimitAddress() view returns (address)",
  "function getVersion() view returns (string)",
  "function getMaxHCUPerTx() view returns (uint48)",
  "function getMaxHCUDepthPerTx() view returns (uint48)",
  "function getGlobalHCUCapPerBlock() view returns (uint48)",
]);
const implementationSlot =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const contextTag = keccak256(stringToHex("hermes/weekly-strategy/v1"));
const proofTypes = [
  { type: "uint8" },
  { type: "uint8" },
  { type: "uint8" },
  { type: "uint256" },
] as const;

class CheckFailure extends Error {}

function report(data: Record<string, unknown>) {
  console.log(
    JSON.stringify(data, (_, value) =>
      typeof value === "bigint" ? value.toString() : value,
    ),
  );
}

async function main() {
  const [id, mode, extra] = process.argv.slice(2);
  if (
    !id ||
    !/^[1-9]\d{0,77}$/.test(id) ||
    BigInt(id) >= 2n ** 256n ||
    extra ||
    (mode && mode !== "--settle")
  )
    throw new CheckFailure("Usage: check:weekly WEEK_ID [--settle].");
  const week = BigInt(id);
  const rpc = process.env.RANKED_SEPOLIA_RPC_URL;
  const address = process.env.RANKED_CONTRACT_ADDRESS;
  if (!rpc || !address || !isAddress(address))
    throw new CheckFailure("Set the ranked Sepolia RPC and contract address.");
  const transport = http(rpc, { timeout: 12_000, retryCount: 2 });
  const client = createPublicClient({
    chain: sepolia,
    transport,
    cacheTime: 0,
  });
  if ((await client.getChainId()) !== sepolia.id)
    throw new CheckFailure("Expected a Sepolia RPC.");
  const contract = { address, abi } as const;
  const read = (blockNumber?: bigint) =>
    client.readContract({
      ...contract,
      functionName: "getWeek",
      args: [week],
      blockNumber,
    });

  async function reportLimits(blockNumber: bigint) {
    const limit = await client.readContract({
      address: executor,
      abi: hcuAbi,
      functionName: "getHCULimitAddress",
      blockNumber,
    });
    const readLimit = (
      functionName:
        | "getVersion"
        | "getMaxHCUPerTx"
        | "getMaxHCUDepthPerTx"
        | "getGlobalHCUCapPerBlock",
    ) =>
      client.readContract({
        address: limit,
        abi: hcuAbi,
        functionName,
        blockNumber,
      });
    const [
      version,
      perTransaction,
      depthPerTransaction,
      perBlock,
      implementation,
    ] = await Promise.all([
      readLimit("getVersion"),
      readLimit("getMaxHCUPerTx"),
      readLimit("getMaxHCUDepthPerTx"),
      readLimit("getGlobalHCUCapPerBlock"),
      client.getStorageAt({
        address: limit,
        slot: implementationSlot,
        blockNumber,
      }),
    ]);
    report({
      kind: "hcu-limits",
      blockNumber,
      limiter: limit,
      version,
      implementation: implementation
        ? getAddress(`0x${implementation.slice(-40)}`)
        : null,
      perTransaction,
      depthPerTransaction,
      perBlock,
    });
  }

  const head = await client.getBlock({ blockTag: "latest" });
  let board = await read(head.number);
  if (board.status === WEEKLY_STATUS.unknown)
    throw new CheckFailure(
      "That week is unknown on the configured deployment.",
    );
  report({
    kind: "board",
    contract: address,
    week,
    blockNumber: head.number,
    ...board,
  });
  await reportLimits(head.number);
  if (!mode) return;

  if (head.timestamp < board.submissionDeadline)
    throw new CheckFailure("Weekly score grace is still open on Sepolia.");
  if (
    board.participants !== WEEKLY_CAPACITY ||
    board.scored !== WEEKLY_CAPACITY
  )
    throw new CheckFailure(
      "This acceptance requires eight distinct scored pilots.",
    );
  if (board.status === WEEKLY_STATUS.finalized) return;
  const key = process.env.RANKED_WEEKLY_SETTLEMENT_KEY;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key))
    throw new CheckFailure(
      "Set an explicit funded Sepolia RANKED_WEEKLY_SETTLEMENT_KEY.",
    );
  const account = privateKeyToAccount(key as Hex);
  const wallet = createWalletClient({ account, chain: sepolia, transport });

  async function confirm(hash: Hex, kind: string, cursor: number) {
    const receipt = await client.waitForTransactionReceipt({
      hash,
      confirmations: 2,
      timeout: 105_000,
    });
    report({
      kind,
      cursor,
      hash: receipt.transactionHash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed,
      status: receipt.status,
    });
    if (receipt.status !== "success")
      throw new CheckFailure(
        "The settlement transaction reverted. Check the current cursor before retrying.",
      );
    await reportLimits(receipt.blockNumber);
    return read(receipt.blockNumber);
  }

  while (board.status === WEEKLY_STATUS.ranking) {
    const hash = await wallet.writeContract({
      ...contract,
      functionName: "advanceWeek",
      args: [week, board.cursor],
    });
    board = await confirm(hash, "ranking-step", board.cursor + 1);
  }
  if (
    board.status !== WEEKLY_STATUS.awaitingProof ||
    board.cursor !== WEEKLY_CAPACITY
  )
    throw new CheckFailure("The full weekly roster is not awaiting its proof.");

  const sdk = new ZamaSDK(
    createConfig({
      chains: [{ ...zamaSepolia, network: rpc }],
      provider: new ViemProvider({ publicClient: client }),
      relayers: { [sepolia.id]: node({ timeout: 45_000 }) },
      storage: new MemoryStorage(),
      permitStorage: new MemoryStorage(),
      telemetry: false,
    }),
  );
  try {
    const handles = await client.readContract({
      ...contract,
      functionName: "weeklyProofHandles",
      args: [week],
    });
    if (handles.length !== 4)
      throw new CheckFailure(
        "Expected three podium handles and one context handle.",
      );
    const proof = await sdk.decryption.decryptPublicValues([...handles]);
    const [first, second, third, context] = decodeAbiParameters(
      proofTypes,
      proof.abiEncodedClearValues,
    );
    const expectedContext = BigInt(
      keccak256(
        encodeAbiParameters(
          [
            { type: "uint256" },
            { type: "address" },
            { type: "bytes32" },
            { type: "uint256" },
          ],
          [BigInt(sepolia.id), address, contextTag, week],
        ),
      ),
    );
    const places = [first, second, third];
    if (
      context !== expectedContext ||
      new Set(places).size !== 3 ||
      places.some((place) => place < 1 || place > WEEKLY_CAPACITY)
    )
      throw new CheckFailure(
        "The ordered public proof did not describe three distinct positions in this week.",
      );
    const { request } = await client.simulateContract({
      ...contract,
      account,
      functionName: "finalizeWeek",
      args: [week, proof.abiEncodedClearValues, proof.decryptionProof],
    });
    board = await confirm(
      await wallet.writeContract(request),
      "podium-finalized",
      board.cursor,
    );
    if (
      board.status !== WEEKLY_STATUS.finalized ||
      new Set(board.podium).size !== 3 ||
      board.podium.includes(zeroAddress)
    )
      throw new CheckFailure(
        "Sepolia did not return three verified podium addresses.",
      );
    report({ kind: "podium", week, podium: board.podium });
  } finally {
    sdk.dispose();
  }
}

await main().catch((error: unknown) => {
  console.error(
    error instanceof CheckFailure
      ? error.message
      : "Weekly check failed. Check the configured Sepolia RPC, worker deployment, and Zama service.",
  );
  process.exitCode = 1;
});
await Promise.all([
  new Promise<void>((resolve) => process.stdout.write("", () => resolve())),
  new Promise<void>((resolve) => process.stderr.write("", () => resolve())),
]);
process.exit(process.exitCode ?? 0);
