import { ZamaSDK, MemoryStorage } from "@zama-fhe/sdk";
import { sepolia as fheSepolia } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import {
  createPublicClient,
  createWalletClient,
  http,
  isAddress,
  isAddressEqual,
  parseEther,
  parseGwei,
  TransactionReceiptNotFoundError,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { hermesGameAbi as abi } from "@hermes/shared/abi";

export function connectBot(env) {
  const { HERMES_BOT_PRIVATE_KEY: key, GAME_ADDRESS: contract } = env;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key || ""))
    throw new Error("Set HERMES_BOT_PRIVATE_KEY to a dedicated Sepolia key.");
  if (
    !contract ||
    !isAddress(contract) ||
    isAddressEqual(contract, zeroAddress)
  )
    throw new Error("Set GAME_ADDRESS to the deployed Hermes contract.");
  const rpc =
    env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
  const fromBlock = BigInt(env.HERMES_BOT_FROM_BLOCK || "0");
  if (fromBlock < 1n)
    throw new Error("Set HERMES_BOT_FROM_BLOCK to the deployment block.");
  const maxFeePerGas = parseGwei(env.HERMES_BOT_MAX_FEE_GWEI || "5");
  const reserve = parseEther(env.HERMES_BOT_RESERVE_ETH || "0.005");
  if (maxFeePerGas <= 0n || reserve < 0n)
    throw new Error("Invalid bot fee budget.");
  const bot = privateKeyToAccount(key);
  const transport = http(rpc, { timeout: 8_000, retryCount: 1 });
  const publicClient = createPublicClient({ chain: sepolia, transport });
  const walletClient = createWalletClient({
    chain: sepolia,
    account: bot,
    transport,
  });
  const sdk = new ZamaSDK(
    createConfig({
      chains: [
        {
          ...fheSepolia,
          network: rpc,
          ...(env.HERMES_BOT_RELAYER_URL
            ? { relayerUrl: env.HERMES_BOT_RELAYER_URL }
            : {}),
        },
      ],
      publicClient,
      walletClient,
      relayers: { [sepolia.id]: node({ timeout: 20_000 }) },
      storage: new MemoryStorage(),
      permitStorage: new MemoryStorage(),
      telemetry: false,
    }),
  );
  const read = (functionName, args = [], blockNumber) =>
    publicClient.readContract({
      address: contract,
      abi,
      functionName,
      args,
      blockNumber,
    });
  let pendingHash;
  let lastMinedBlock = 0n;
  async function budget() {
    const [balance, fees] = await Promise.all([
      publicClient.getBalance({ address: bot.address }),
      publicClient.estimateFeesPerGas(),
    ]);
    const fee = fees.maxFeePerGas;
    if (
      fee === undefined ||
      fees.maxPriorityFeePerGas === undefined ||
      fee > maxFeePerGas ||
      balance < reserve + 8_000_000n * fee
    )
      return;
    return {
      maxFeePerGas: fee,
      maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
    };
  }
  async function ready(observedBlock) {
    if (pendingHash) {
      try {
        const receipt = await publicClient.getTransactionReceipt({
          hash: pendingHash,
        });
        console.log("bot transaction", receipt.status, pendingHash);
        lastMinedBlock = receipt.blockNumber;
        pendingHash = undefined;
      } catch (error) {
        if (error instanceof TransactionReceiptNotFoundError) return false;
        throw error;
      }
    }
    if (observedBlock !== undefined && observedBlock < lastMinedBlock)
      return false;
    const [latestNonce, pendingNonce] = await Promise.all([
      publicClient.getTransactionCount({
        address: bot.address,
        blockTag: "latest",
      }),
      publicClient.getTransactionCount({
        address: bot.address,
        blockTag: "pending",
      }),
    ]);
    return latestNonce === pendingNonce;
  }
  async function write(functionName, args) {
    const fees = await budget();
    if (!fees || !(await ready())) return;
    const action = { address: contract, abi, account: bot, functionName, args };
    const usesFhe = ["submitLoadout", "move", "scan", "engage"].includes(
      functionName,
    );
    if (!usesFhe) await publicClient.simulateContract(action);
    pendingHash = await walletClient.writeContract({
      ...action,
      ...fees,
      ...(usesFhe ? { gas: 8_000_000n } : {}),
    });
    console.log("transaction submitted", functionName, pendingHash);
    return pendingHash;
  }
  async function encrypt(loadout) {
    const encrypted = await sdk.encrypt({
      values: loadout.map((value) => ({
        type: "euint8",
        value: BigInt(value),
      })),
      contractAddress: contract,
      userAddress: bot.address,
    });
    if (encrypted.encryptedValues.length !== 6 || !encrypted.inputProof)
      throw new Error("Incomplete loadout proof");
    return [encrypted.encryptedValues, encrypted.inputProof];
  }
  async function intel(id) {
    const state = await read("getPrivateState", [id, 1]);
    const handles = [state.primaryAmmo, state.secondaryAmmo, state.scanQuality];
    const clear = await sdk.decryption.decryptValues(
      handles.map((encryptedValue) => ({
        encryptedValue,
        contractAddress: contract,
      })),
    );
    const [primary, secondary, scan] = handles.map((handle) =>
      Number(clear[handle]),
    );
    if (![primary, secondary, scan].every(Number.isInteger))
      throw new Error("Incomplete bot intelligence");
    return { primary, secondary, scan };
  }
  async function settle(id, match) {
    const proof = await sdk.decryption.decryptPublicValues([match.result]);
    const result = Number(proof.clearValues[match.result]);
    if (result !== 0 && result !== match.activePilot + 1)
      throw new Error("Invalid result");
    await write("claimWin", [
      id,
      match.pendingTurn,
      result,
      proof.decryptionProof,
    ]);
  }
  return {
    bot,
    contract,
    fromBlock,
    publicClient,
    read,
    write,
    budget,
    ready,
    encrypt,
    intel,
    settle,
    close: () => sdk.terminate(),
  };
}
