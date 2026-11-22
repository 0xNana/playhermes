import { MemoryStorage, NotEntitledError, ZamaSDK } from "@zama-fhe/sdk";
import { sepolia as zamaSepolia } from "@zama-fhe/sdk/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { web } from "@zama-fhe/sdk/web";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";
import { decodeRankedScore } from "@hermes/shared/ranked";
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  isAddress,
  isAddressEqual,
  zeroAddress,
  zeroHash,
  type EIP1193Provider,
} from "viem";
import { sepolia } from "viem/chains";
import { RPC_URL } from "../src/config";

export async function checkRankedScoreAccess(
  runId: bigint,
  role: "owner" | "third",
) {
  const address = import.meta.env.VITE_RANKED_CONTRACT_ADDRESS;
  const ethereum = (window as { ethereum?: EIP1193Provider }).ethereum;
  if (!import.meta.env.DEV || !address || !isAddress(address) || !ethereum)
    throw new Error(
      "Use the local Vite server with a ranked address and an injected wallet.",
    );

  const publicClient = createPublicClient({
    chain: sepolia,
    transport: http(RPC_URL),
  });
  const transport = custom(ethereum);
  const [account] = await createWalletClient({
    chain: sepolia,
    transport,
  }).requestAddresses();
  const walletClient = createWalletClient({
    account,
    chain: sepolia,
    transport,
  });
  async function walletMatches() {
    const [current] = await walletClient.getAddresses();
    return (
      current &&
      isAddressEqual(account, current) &&
      (await walletClient.getChainId()) === sepolia.id
    );
  }
  if (
    !account ||
    !(await walletMatches()) ||
    (await publicClient.getChainId()) !== sepolia.id
  )
    throw new Error("Connect the test wallet to Sepolia.");

  const run = await publicClient.readContract({
    address,
    abi: hermesRankedAbi,
    functionName: "getRun",
    args: [runId],
  });
  if (
    run.challengeId === 0n ||
    run.scoreHandle === zeroHash ||
    run.pilot === zeroAddress
  )
    throw new Error("Choose a challenge run with a confirmed encrypted score.");
  const challenge = await publicClient.readContract({
    address,
    abi: hermesRankedAbi,
    functionName: "getChallenge",
    args: [run.challengeId],
  });
  if (
    (role === "owner" && !isAddressEqual(account, run.pilot)) ||
    (role === "third" &&
      (isAddressEqual(account, challenge.creator) ||
        isAddressEqual(account, challenge.invited)))
  )
    throw new Error("Select the requested owner or unrelated test wallet.");

  const sdk = new ZamaSDK(
    createConfig({
      chains: [
        {
          ...zamaSepolia,
          network: RPC_URL,
          ...(import.meta.env.VITE_RELAYER_URL
            ? { relayerUrl: import.meta.env.VITE_RELAYER_URL }
            : {}),
        },
      ],
      publicClient,
      walletClient,
      ethereum,
      relayers: { [sepolia.id]: web({ offloadEncrypt: false }) },
      storage: new MemoryStorage(),
      permitStorage: new MemoryStorage(),
      telemetry: false,
    }),
  );
  let canDecrypt: boolean;
  try {
    const values = await sdk.decryption.decryptValues([
      {
        encryptedValue: run.scoreHandle,
        contractAddress: address,
      },
    ]);
    decodeRankedScore(values[run.scoreHandle]);
    canDecrypt = true;
  } catch (error) {
    if (
      !(error instanceof NotEntitledError) ||
      !isAddress(error.account) ||
      !isAddressEqual(account, error.account) ||
      !isAddress(error.contractAddress) ||
      !isAddressEqual(address, error.contractAddress) ||
      error.encryptedValue.toLowerCase() !== run.scoreHandle.toLowerCase()
    )
      throw new Error(
        "The browser SDK did not return a score or explicit wallet ACL denial.",
      );
    canDecrypt = false;
  } finally {
    sdk.dispose();
  }

  if (!(await walletMatches()))
    throw new Error("The wallet or network changed.");
  if (canDecrypt !== (role === "owner"))
    throw new Error("Unexpected ranked score access.");
  return canDecrypt
    ? "Owner decryption passed."
    : "Third-wallet ACL denial passed.";
}
