import { randomInt } from "node:crypto";
import { createConfig, MemoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { sepolia as zamaSepolia } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { ViemProvider } from "@zama-fhe/sdk/viem";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  encodeAbiParameters,
  http,
  isAddress,
  isAddressEqual,
  keccak256,
  parseAbi,
  stringToHex,
  zeroHash,
} from "viem";
import { sepolia } from "viem/chains";

// The pinned host contracts can bubble these signature errors through Hermes.
const abi = [
  ...hermesRankedAbi,
  ...parseAbi([
    "error InvalidSigner(address signerRecovered)",
    "error SignaturesVerificationFailed()",
    "error KMSInvalidSigner(address invalidSigner)",
  ]),
] as const;
const resultTypes = [{ type: "uint8" }, { type: "uint256" }] as const;
const contextTag = keccak256(stringToHex("hermes/challenge-result/v1"));
const awaitingProof = 2;

class CheckFailure extends Error {}

function identifier(value: string | undefined) {
  if (!value || !/^[1-9]\d*$/.test(value) || BigInt(value) >= 2n ** 256n)
    throw new CheckFailure(
      "Run and challenge IDs must be positive uint256 values.",
    );
  return BigInt(value);
}

async function expectRevert(
  label: string,
  call: () => Promise<unknown>,
  ...expected: string[]
) {
  try {
    await call();
  } catch (error) {
    const revert =
      error instanceof BaseError
        ? error.walk((cause) => cause instanceof ContractFunctionRevertedError)
        : undefined;
    if (
      revert instanceof ContractFunctionRevertedError &&
      revert.data &&
      expected.includes(revert.data.errorName)
    ) {
      console.log(`${label} rejected with ${revert.data.errorName}.`);
      return;
    }
    throw new CheckFailure(
      `${label} did not return the expected contract error.`,
    );
  }
  throw new CheckFailure(`${label} was accepted.`);
}

async function main() {
  const [mode, id, other, outcomeBlock] = process.argv.slice(2);
  if (mode !== "score" && mode !== "outcome")
    throw new CheckFailure(
      "Choose score RUN_ID or outcome CHALLENGE_ID OTHER_CHALLENGE_ID [BLOCK_NUMBER].",
    );
  const targetId = identifier(id);
  const rpc = process.env.RANKED_SEPOLIA_RPC_URL;
  const address = process.env.RANKED_CONTRACT_ADDRESS;
  const submitter = process.env.RANKED_SCORE_SUBMITTER_ADDRESS;
  if (
    !rpc ||
    !address ||
    !submitter ||
    !isAddress(address) ||
    !isAddress(submitter)
  )
    throw new CheckFailure(
      "Set the ranked Sepolia RPC, contract and public score submitter.",
    );

  const client = createPublicClient({ chain: sepolia, transport: http(rpc) });
  if ((await client.getChainId()) !== sepolia.id)
    throw new CheckFailure("Expected Sepolia.");
  const block = await client.getBlock(
    mode === "outcome" && outcomeBlock
      ? { blockNumber: identifier(outcomeBlock) }
      : { blockTag: "latest" },
  );
  const contract = { address, abi, blockNumber: block.number } as const;
  const account = await client.readContract({
    ...contract,
    functionName: "scoreSubmitter",
  });
  if (!isAddressEqual(account, submitter))
    throw new CheckFailure(
      "The configured public score submitter differs from the contract role.",
    );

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
    if (mode === "score") {
      const run = await client.readContract({
        ...contract,
        functionName: "getRun",
        args: [targetId],
      });
      if (run.deadline <= block.timestamp || run.scoreHandle !== zeroHash)
        throw new CheckFailure("Select an open, unscored test run.");
      const otherContract = process.env.RANKED_OTHER_CONTRACT_ADDRESS;
      if (
        !otherContract ||
        !isAddress(otherContract) ||
        isAddressEqual(address, otherContract) ||
        !(await client.getBytecode({
          address: otherContract,
          blockNumber: block.number,
        }))
      )
        throw new CheckFailure(
          "Set a different public Sepolia FHE test contract address.",
        );
      const value = BigInt(randomInt(65536));
      async function scoreCall(
        contractAddress: `0x${string}`,
        userAddress: `0x${string}`,
      ) {
        const { encryptedValues, inputProof } = await sdk.encrypt({
          values: [{ type: "euint16", value }],
          contractAddress,
          userAddress,
        });
        const [handle] = encryptedValues;
        if (
          encryptedValues.length !== 1 ||
          !handle ||
          handle === zeroHash ||
          inputProof === "0x"
        )
          throw new CheckFailure(
            "The Node SDK returned an incomplete score proof.",
          );
        return () =>
          client.simulateContract({
            ...contract,
            account,
            functionName: "recordScore",
            args: [targetId, handle, inputProof],
          });
      }
      if (isAddressEqual(run.pilot, account))
        throw new CheckFailure(
          "Use a test pilot distinct from the score submitter.",
        );
      await (
        await scoreCall(address, account)
      )();
      console.log("Correct score proof accepted by the Sepolia call.");
      await expectRevert(
        "Wrong-sender proof",
        await scoreCall(address, run.pilot),
        "InvalidSigner",
        "SignaturesVerificationFailed",
      );
      await expectRevert(
        "Wrong-contract proof",
        await scoreCall(otherContract, account),
        "InvalidSigner",
        "SignaturesVerificationFailed",
      );
    } else {
      const otherId = identifier(other);
      if (targetId === otherId)
        throw new CheckFailure("Choose two distinct challenge IDs.");
      const read = (challengeId: bigint) =>
        client.readContract({
          ...contract,
          functionName: "getChallengeResult",
          args: [challengeId],
        });
      const [[result], [foreign]] = await Promise.all([
        read(targetId),
        read(otherId),
      ]);
      if (result.status !== awaitingProof || foreign.contextHandle === zeroHash)
        throw new CheckFailure(
          "Select a proof-pending challenge and a second challenge with public result handles.",
        );

      const { outcomeHandle, contextHandle } = result;
      const ordered = await sdk.decryption.decryptPublicValues([
        outcomeHandle,
        contextHandle,
      ]);
      const reversed = await sdk.decryption.decryptPublicValues([
        contextHandle,
        outcomeHandle,
      ]);
      const foreignProof = await sdk.decryption.decryptPublicValues([
        foreign.outcomeHandle,
        foreign.contextHandle,
      ]);
      const outcome = ordered.clearValues[outcomeHandle];
      const context = BigInt(
        keccak256(
          encodeAbiParameters(
            [
              { type: "uint256" },
              { type: "address" },
              { type: "bytes32" },
              { type: "uint256" },
            ],
            [BigInt(sepolia.id), address, contextTag, targetId],
          ),
        ),
      );
      if (
        typeof outcome !== "number" ||
        !Number.isInteger(outcome) ||
        outcome < 0 ||
        outcome > 2 ||
        ordered.clearValues[contextHandle] !== context ||
        ordered.abiEncodedClearValues !==
          encodeAbiParameters(resultTypes, [outcome, context]) ||
        reversed.abiEncodedClearValues !==
          encodeAbiParameters(
            [{ type: "uint256" }, { type: "uint8" }],
            [context, outcome],
          )
      )
        throw new CheckFailure(
          "The Node SDK returned unexpected outcome bytes or context.",
        );
      const finalize = (values: `0x${string}`, proof: `0x${string}`) => () =>
        client.simulateContract({
          ...contract,
          account,
          functionName: "finalizeChallenge",
          args: [targetId, values, proof],
        });
      const values = ordered.abiEncodedClearValues;
      await finalize(values, ordered.decryptionProof)();
      console.log(
        "Ordered outcome proof and exact ABI bytes accepted by the Sepolia call.",
      );
      const invalidSignature = ["KMSInvalidSigner", "InvalidKMSSignatures"];
      await expectRevert(
        "Reordered proof",
        finalize(values, reversed.decryptionProof),
        ...invalidSignature,
      );
      await expectRevert(
        "Altered outcome",
        finalize(
          encodeAbiParameters(resultTypes, [(outcome + 1) % 3, context]),
          ordered.decryptionProof,
        ),
        ...invalidSignature,
      );
      await expectRevert(
        "Other challenge's proof",
        finalize(values, foreignProof.decryptionProof),
        ...invalidSignature,
      );
      await expectRevert(
        "Other challenge's clear values and proof",
        finalize(
          foreignProof.abiEncodedClearValues,
          foreignProof.decryptionProof,
        ),
        "InvalidChallengeResult",
      );
    }
    console.log(
      `Sepolia ${mode} checks passed at block ${block.number} for ${address}, ID ${targetId}.`,
    );
  } finally {
    sdk.dispose();
  }
}

await main().catch((error: unknown) => {
  console.error(
    error instanceof CheckFailure
      ? error.message
      : "Sepolia proof checks failed. Check the RPC, deployment, and genuine Zama service availability.",
  );
  process.exitCode = 1;
});
// The Node adapter can keep resources alive after dispose. Flush this CLI's output before exiting.
await Promise.all([
  new Promise<void>((resolve) => process.stdout.write("", () => resolve())),
  new Promise<void>((resolve) => process.stderr.write("", () => resolve())),
]);
process.exit(process.exitCode ?? 0);
