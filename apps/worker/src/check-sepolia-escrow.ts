import { isDeepStrictEqual } from "node:util";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { hermesRankedEscrowAbi as abi } from "@hermes/shared/ranked-escrow-abi";
import { hermesCosmeticShopAbi } from "@hermes/shared/cosmetic-shop-abi";
import { decodeRankedScore } from "@hermes/shared/ranked";
import { MemoryStorage, NotEntitledError, ZamaSDK } from "@zama-fhe/sdk";
import { sepolia as zamaSepolia } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  erc20Abi,
  getAddress,
  http,
  isAddressEqual,
  parseAbi,
  parseEventLogs,
  zeroHash,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";

const demoUsdc = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
const price = 1_000_000n;
const acl = {
  address: "0xf0Ffdc93b7E186bC2f8CB3dAA75D86d1930A433D",
  abi: parseAbi([
    "function isAllowed(bytes32 handle, address account) view returns (bool)",
    "function isAllowedForDecryption(bytes32 handle) view returns (bool)",
  ]),
} as const;
const statuses = { pending: 1, accepted: 2, declined: 3, refunded: 4 } as const;
type Settlement = "acceptReveal" | "declineReveal" | "refundReveal";
type TestAccount = ReturnType<typeof privateKeyToAccount>;

class CheckFailure extends Error {}
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new CheckFailure(message);
}
function report(data: object) {
  console.log(
    JSON.stringify(data, (_, value) =>
      typeof value === "bigint" ? value.toString() : value,
    ),
  );
}
function signer(name: string) {
  const key = process.env[name] as Hex | undefined;
  check(
    key && /^0x[0-9a-f]{64}$/i.test(key),
    `Set the explicit Sepolia test signer ${name}.`,
  );
  return privateKeyToAccount(key);
}
function deployment(file: string) {
  return JSON.parse(
    readFileSync(
      new URL(`../../../packages/contracts/${file}`, import.meta.url),
      "utf8",
    ),
  ) as {
    chainId: number;
    address: Address;
    ranked?: Address;
  };
}
function utc(timestamp: bigint) {
  return new Date(Number(timestamp) * 1_000).toISOString();
}

async function main() {
  const [mode = "--check", resume, extra] = process.argv.slice(2);
  check(
    ["--check", "--accept", "--decline", "--expire"].includes(mode) &&
      !extra &&
      (!resume || (mode !== "--check" && /^[1-9][0-9]{0,15}$/.test(resume))),
    "Usage: check:escrow [--check | --accept | --decline | --expire] [existing request ID]",
  );
  const rpc = process.env.RANKED_SEPOLIA_RPC_URL;
  check(rpc, "Set the Sepolia RPC.");
  const owner = signer("RANKED_ESCROW_OWNER_PRIVATE_KEY");
  const buyer = signer("RANKED_ESCROW_BUYER_PRIVATE_KEY");
  const third = privateKeyToAccount(generatePrivateKey());
  check(
    !isAddressEqual(owner.address, buyer.address),
    "Use distinct owner and buyer wallets.",
  );
  const record = deployment("deployment.ranked-escrow.sepolia.json");
  const shop = deployment("deployment.cosmetic-shop.sepolia.json");
  const address = getAddress(record.address);
  check(
    record.chainId === sepolia.id &&
      shop.chainId === sepolia.id &&
      shop.ranked &&
      isAddressEqual(shop.ranked, address),
    "The receipt records must describe the isolated Sepolia fixtures.",
  );
  const transport = http(rpc, { timeout: 12_000, retryCount: 2 });
  const client = createPublicClient({
    chain: sepolia,
    transport,
    cacheTime: 0,
  });
  check((await client.getChainId()) === sepolia.id, "Expected a Sepolia RPC.");
  const escrow = { address, abi } as const;
  const token = { address: demoUsdc, abi: erc20Abi } as const;
  const market = {
    address: getAddress(shop.address),
    abi: hermesCosmeticShopAbi,
  } as const;
  const wallet = (account: TestAccount) =>
    createWalletClient({ account, chain: sepolia, transport });
  const head = await client.getBlock();
  const [tokenAddress, revealPrice, decimals] = await Promise.all([
    client.readContract({ ...escrow, functionName: "demoToken" }),
    client.readContract({ ...escrow, functionName: "REVEAL_PRICE" }),
    client.readContract({ ...token, functionName: "decimals" }),
  ]);
  check(
    isAddressEqual(tokenAddress, demoUsdc) &&
      revealPrice === price &&
      decimals === 6,
    "Unexpected demo USDC configuration.",
  );

  async function snapshot(id: bigint) {
    const run = await client.readContract({
      ...escrow,
      functionName: "getRun",
      args: [id],
      blockNumber: head.number,
    });
    const [competition, [result]] = await Promise.all([
      client.readContract({
        ...escrow,
        functionName: "getChallenge",
        args: [run.challengeId],
        blockNumber: head.number,
      }),
      client.readContract({
        ...escrow,
        functionName: "getChallengeResult",
        args: [run.challengeId],
        blockNumber: head.number,
      }),
    ]);
    check(
      run.challengeId > 0n &&
        run.scoreHandle !== zeroHash &&
        result.status === 3 &&
        isAddressEqual(run.pilot, owner.address),
      "The configured owner must own both proof-finalized fixture snapshots.",
    );
    return {
      id,
      handle: run.scoreHandle,
      competition,
      result,
      challenge: run.challengeId,
      cutoff: competition.submissionDeadline,
    };
  }
  const [first, second] = await Promise.all([snapshot(1n), snapshot(3n)]);
  check(first.handle !== second.handle, "Expected distinct snapshot handles.");
  const balance = (account: Address, blockNumber?: bigint) =>
    client.readContract({
      ...token,
      functionName: "balanceOf",
      args: [account],
      blockNumber,
    });
  const allowed = (handle: Hex, account: Address, blockNumber?: bigint) =>
    client.readContract({
      ...acl,
      functionName: "isAllowed",
      args: [handle, account],
      blockNumber,
    });
  const request = (id: bigint, blockNumber?: bigint) =>
    client.readContract({
      ...escrow,
      functionName: "getRevealRequest",
      args: [id],
      blockNumber,
    });

  async function verifyAcl(firstPaid: boolean, blockNumber: bigint) {
    for (const [item, buyerAllowed] of [
      [first, firstPaid],
      [second, false],
    ] as const) {
      const [forOwner, forContract, forBuyer, forThird, publiclyDecryptable] =
        await Promise.all([
          allowed(item.handle, owner.address, blockNumber),
          allowed(item.handle, address, blockNumber),
          allowed(item.handle, buyer.address, blockNumber),
          allowed(item.handle, third.address, blockNumber),
          client.readContract({
            ...acl,
            functionName: "isAllowedForDecryption",
            args: [item.handle],
            blockNumber,
          }),
        ]);
      check(
        forOwner &&
          forContract &&
          forBuyer === buyerAllowed &&
          !forThird &&
          !publiclyDecryptable,
        "Unexpected live ACL for a fixture snapshot.",
      );
      report({
        kind: "host-acl",
        blockNumber,
        snapshotId: item.id,
        owner: forOwner,
        escrow: forContract,
        buyer: forBuyer,
        unrelated: forThird,
        publiclyDecryptable,
      });
    }
  }

  async function decrypt(
    account: TestAccount,
    item: typeof first,
    expectAccess: boolean,
  ) {
    const sdk = new ZamaSDK(
      createConfig({
        chains: [{ ...zamaSepolia, network: rpc! }],
        publicClient: client,
        walletClient: wallet(account),
        relayers: { [sepolia.id]: node({ timeout: 45_000 }) },
        storage: new MemoryStorage(),
        permitStorage: new MemoryStorage(),
        telemetry: false,
      }),
    );
    try {
      const values = await sdk.decryption.decryptValues([
        { encryptedValue: item.handle, contractAddress: address },
      ]);
      decodeRankedScore(values[item.handle]);
      check(
        expectAccess,
        "A denied wallet unexpectedly decrypted a fixture snapshot.",
      );
    } catch (error) {
      check(
        !expectAccess &&
          error instanceof NotEntitledError &&
          error.account.toLowerCase() === account.address.toLowerCase() &&
          error.contractAddress.toLowerCase() === address.toLowerCase() &&
          error.encryptedValue.toLowerCase() === item.handle.toLowerCase(),
        expectAccess
          ? "The paid buyer SDK decryption did not succeed."
          : "The SDK did not return the expected ACL denial.",
      );
    } finally {
      sdk.terminate();
    }
    report({
      kind: "sdk-access",
      snapshotId: item.id,
      wallet: account.address,
      allowed: expectAccess,
    });
  }

  async function expectRevert(
    action: () => Promise<unknown>,
    reason: string,
    blockNumber?: bigint,
  ) {
    try {
      await action();
    } catch (error) {
      const revert =
        error instanceof BaseError &&
        error.walk((cause) => cause instanceof ContractFunctionRevertedError);
      check(
        revert instanceof ContractFunctionRevertedError &&
          revert.data?.errorName === reason,
        `Expected rejection ${reason}.`,
      );
      report({ kind: "contract-rejection", reason, blockNumber });
      return;
    }
    throw new CheckFailure(
      `The call unexpectedly succeeded instead of returning ${reason}.`,
    );
  }
  const simulate = (
    functionName: Settlement,
    id: bigint,
    account: Address,
    blockNumber?: bigint,
  ) =>
    client.simulateContract({
      ...escrow,
      functionName,
      args: [id],
      account,
      blockNumber,
    });

  async function confirmed(
    hash: Hex,
    kind: string,
    status: TransactionReceipt["status"] = "success",
    requestId?: bigint,
  ) {
    report({ kind: "broadcast", action: kind, hash, requestId });
    const receipt = await client.waitForTransactionReceipt({
      hash,
      confirmations: 2,
      timeout: 120_000,
    });
    const block = await client.getBlock({ blockNumber: receipt.blockNumber });
    report({
      kind,
      requestId,
      hash,
      status: receipt.status,
      blockNumber: block.number,
      time: utc(block.timestamp),
      gasUsed: receipt.gasUsed,
    });
    check(
      receipt.status === status,
      `Unexpected transaction status for ${kind}.`,
    );
    return { receipt, block };
  }

  function transfer(receipt: TransactionReceipt, from: Address, to: Address) {
    const transfers = parseEventLogs({
      abi: erc20Abi,
      eventName: "Transfer",
      strict: true,
      logs: receipt.logs.filter((log) => isAddressEqual(log.address, demoUsdc)),
    });
    check(
      transfers.length === 1 &&
        isAddressEqual(transfers[0].args.from, from) &&
        isAddressEqual(transfers[0].args.to, to) &&
        transfers[0].args.value === price,
      "The demo USDC receipt did not show the exact expected transfer.",
    );
  }

  async function settle(
    functionName: Settlement,
    id: bigint,
    account: TestAccount,
  ) {
    const { request: transaction } = await simulate(
      functionName,
      id,
      account.address,
    );
    return confirmed(
      await wallet(account).writeContract({ ...transaction, account }),
      functionName,
      "success",
      id,
    );
  }

  async function rejectedTransaction(
    functionName: Settlement,
    id: bigint,
    account: TestAccount,
  ) {
    const tx = await wallet(account).writeContract({
      ...escrow,
      functionName,
      args: [id],
      gas: 160_000n,
    });
    const { receipt, block } = await confirmed(
      tx,
      functionName,
      "reverted",
      id,
    );
    check(receipt.logs.length === 0, "A reverted settlement emitted logs.");
    return block;
  }

  const readyAt = first.cutoff > second.cutoff ? first.cutoff : second.cutoff;
  const bothEligible = head.timestamp >= readyAt;
  const firstPaid = await allowed(first.handle, buyer.address, head.number);
  report({
    kind: "fixture",
    address,
    buyer: buyer.address,
    owner: owner.address,
    blockNumber: head.number,
    time: utc(head.timestamp),
    readyAt: utc(readyAt),
    bothEligible,
    buyerBalance: await balance(buyer.address, head.number),
    escrowBalance: await balance(address, head.number),
  });
  await verifyAcl(firstPaid, head.number);
  if (mode === "--check") {
    for (const item of [first, second]) {
      if (head.timestamp >= item.cutoff) continue;
      await expectRevert(
        () =>
          client.simulateContract({
            ...escrow,
            functionName: "openReveal",
            args: [item.id, readyAt + 1_800n],
            account: buyer.address,
            blockNumber: head.number,
          }),
        "CompetitionNotSettled",
        head.number,
      );
    }
    await decrypt(buyer, first, firstPaid);
    await decrypt(buyer, second, false);
    await decrypt(third, first, false);
    return;
  }
  check(
    bothEligible,
    `The receipt checks can start after ${utc(readyAt)} on Sepolia.`,
  );
  check(
    mode !== "--accept" || !firstPaid,
    "The buyer already has access to the first fixture snapshot.",
  );
  const item = mode === "--accept" ? first : second;
  const week = await client.readContract({
    ...escrow,
    functionName: "currentWeek",
  });
  async function accounting(blockNumber?: bigint) {
    const [pool, shopBalance, competition] = await Promise.all([
      client.readContract({
        ...market,
        functionName: "getPool",
        args: [week],
        blockNumber,
      }),
      balance(market.address, blockNumber),
      client.readContract({
        ...escrow,
        functionName: "getChallengeResult",
        args: [item.challenge],
        blockNumber,
      }),
    ]);
    return { pool, shopBalance, result: competition[0] };
  }
  const before = await accounting(head.number);

  async function open() {
    check(
      (await balance(buyer.address)) >= price,
      "Fund the buyer with demo USDC.",
    );
    if (
      (await client.readContract({
        ...token,
        functionName: "allowance",
        args: [buyer.address, address],
      })) !== price
    ) {
      const { request: approve } = await client.simulateContract({
        ...token,
        account: buyer,
        functionName: "approve",
        args: [address, price],
      });
      const { receipt } = await confirmed(
        await wallet(buyer).writeContract(approve),
        "approve-demo-usdc",
      );
      check(
        (await client.readContract({
          ...token,
          functionName: "allowance",
          args: [buyer.address, address],
          blockNumber: receipt.blockNumber,
        })) === price,
        "Expected exact demo USDC approval.",
      );
    }
    const latest = await client.getBlock();
    const expiresAt =
      latest.timestamp +
      (mode === "--accept" ? 120n : mode === "--expire" ? 180n : 900n);
    const { request: openRequest } = await client.simulateContract({
      ...escrow,
      account: buyer,
      functionName: "openReveal",
      args: [item.id, expiresAt],
    });
    const { receipt } = await confirmed(
      await wallet(buyer).writeContract(openRequest),
      "open-reveal",
    );
    transfer(receipt, buyer.address, address);
    const events = parseEventLogs({
      abi,
      eventName: "RevealOpened",
      strict: true,
      logs: receipt.logs.filter((log) => isAddressEqual(log.address, address)),
    });
    check(
      events.length === 1 && events[0].args.expiresAt === expiresAt,
      "Expected one bound opening event.",
    );
    report({
      kind: "opened-request",
      requestId: events[0].args.requestId,
      snapshotId: item.id,
      expiresAt: utc(expiresAt),
    });
    return { id: events[0].args.requestId, blockNumber: receipt.blockNumber };
  }

  const { id, blockNumber } = resume
    ? { id: BigInt(resume), blockNumber: head.number }
    : await open();
  const [bound, escrowBefore] = await Promise.all([
    request(id, blockNumber),
    balance(address, blockNumber),
  ]);
  check(
    bound.snapshotId === item.id &&
      bound.scoreHandle === item.handle &&
      bound.price === price &&
      isAddressEqual(bound.owner, owner.address) &&
      isAddressEqual(bound.buyer, buyer.address),
    "The request did not bind the expected snapshot, handle, price, and wallets.",
  );
  check(escrowBefore >= price, "Expected an escrowed demo USDC unit.");
  async function expiryBlock() {
    for (let attempts = 0; attempts < 90; attempts++) {
      const block = await client.getBlock();
      if (block.timestamp >= bound.expiresAt) return block;
      await wait(4_000);
    }
    throw new CheckFailure(
      "Expiry did not arrive within the live check window.",
    );
  }

  if (mode === "--accept") {
    check(
      bound.status === statuses.pending,
      "Expected a pending acceptance fixture.",
    );
    await expectRevert(
      () => simulate("acceptReveal", id, third.address),
      "NotRevealOwner",
    );
    await expectRevert(
      () => simulate("refundReveal", id, buyer.address),
      "RevealNotRefundable",
    );
    await decrypt(buyer, first, false);
    const settled = await settle("acceptReveal", id, owner);
    check(
      settled.block.timestamp < bound.expiresAt,
      "Acceptance must be mined before expiry.",
    );
    transfer(settled.receipt, address, owner.address);
    await verifyAcl(true, settled.block.number);
    await decrypt(buyer, first, true);
    await decrypt(buyer, second, false);
    await decrypt(third, first, false);
    await expectRevert(
      () => simulate("acceptReveal", id, owner.address),
      "RevealNotPending",
    );
    await rejectedTransaction("acceptReveal", id, owner);
    await expiryBlock();
    await expectRevert(
      () => simulate("refundReveal", id, buyer.address),
      "RevealNotRefundable",
    );
    const afterExpiry = await rejectedTransaction("refundReveal", id, buyer);
    await verifyAcl(true, afterExpiry.number);
  } else {
    let refund: Awaited<ReturnType<typeof confirmed>>;
    if (mode === "--decline" && bound.status === statuses.pending) {
      await expectRevert(
        () => simulate("declineReveal", id, third.address),
        "NotRevealOwner",
      );
      const decline = await settle("declineReveal", id, owner);
      check(
        (await request(id, decline.block.number)).status ===
          statuses.declined &&
          (await balance(address, decline.block.number)) === escrowBefore,
        "Decline must retain escrow for buyer refund.",
      );
      await expectRevert(
        () => simulate("acceptReveal", id, owner.address),
        "RevealNotPending",
      );
    }
    if (mode === "--expire") {
      check(
        bound.status === statuses.pending,
        "Expected a pending expiry fixture.",
      );
      if ((await client.getBlock()).timestamp < bound.expiresAt)
        await expectRevert(
          () => simulate("refundReveal", id, buyer.address),
          "RevealNotRefundable",
        );
      const expired = await expiryBlock();
      const prior = await client.getBlock({ blockNumber: expired.number - 1n });
      if (prior.timestamp < bound.expiresAt && !resume) {
        await simulate("acceptReveal", id, owner.address, prior.number);
        await expectRevert(
          () => simulate("refundReveal", id, buyer.address, prior.number),
          "RevealNotRefundable",
          prior.number,
        );
        report({
          kind: "expiry-boundary",
          requestId: id,
          lastBefore: prior.number,
          lastBeforeTime: utc(prior.timestamp),
          firstAtOrAfter: expired.number,
          firstAtOrAfterTime: utc(expired.timestamp),
          expiresAt: utc(bound.expiresAt),
        });
      }
      await expectRevert(
        () => simulate("acceptReveal", id, owner.address, expired.number),
        "RevealExpired",
        expired.number,
      );
      await expectRevert(
        () => simulate("refundReveal", id, third.address),
        "NotRevealBuyer",
      );
      const [lateResult, refundResult] = await Promise.allSettled([
        rejectedTransaction("acceptReveal", id, owner),
        settle("refundReveal", id, buyer),
      ]);
      check(
        lateResult.status === "fulfilled" &&
          refundResult.status === "fulfilled" &&
          lateResult.value.timestamp >= bound.expiresAt &&
          refundResult.value.block.timestamp >= bound.expiresAt,
        "The expiry race did not produce a reverted acceptance and successful refund.",
      );
      refund = refundResult.value;
    } else {
      await expectRevert(
        () => simulate("refundReveal", id, third.address),
        "NotRevealBuyer",
      );
      refund = await settle("refundReveal", id, buyer);
    }
    transfer(refund.receipt, address, buyer.address);
    await verifyAcl(firstPaid, refund.block.number);
    await decrypt(buyer, second, false);
    await expectRevert(
      () => simulate("refundReveal", id, buyer.address),
      "RevealNotRefundable",
    );
    await rejectedTransaction("refundReveal", id, buyer);
  }
  const fresh = await request(id);
  const final = await accounting();
  check(
    (await balance(address)) === escrowBefore - price &&
      fresh.status ===
        (mode === "--accept" ? statuses.accepted : statuses.refunded) &&
      isDeepStrictEqual(before, final),
    "Settlement changed unrelated pool or competition state.",
  );
  report({
    kind: "conservation-and-final-state",
    requestId: id,
    status: fresh.status,
    poolUnchanged: true,
    competitionUnchanged: true,
    escrowDebit: price,
  });
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof CheckFailure
      ? error.message
      : "Sepolia escrow check stopped. Inspect confirmed receipts before retrying.",
  );
  process.exitCode = 1;
});
