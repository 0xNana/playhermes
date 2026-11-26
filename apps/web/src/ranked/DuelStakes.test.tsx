import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { encodeAbiParameters, encodeEventTopics, zeroHash } from "viem";
import { hermesDuelStakesAbi } from "@hermes/shared/duel-stakes-abi";
import { DuelStakePanel, parseDuelStake } from "./DuelStakes";

const scenario = vi.hoisted(() => ({
  wallet: "0x1111111111111111111111111111111111111111" as const,
  write: vi.fn(),
  encrypt: vi.fn(),
  decrypt: vi.fn(),
  receipt: vi.fn(),
  refetch: vi.fn(),
  deposit: {
    funding: 0,
    fundingProof: `0x${"0".repeat(64)}` as `0x${string}`,
    payoutProof: `0x${"0".repeat(64)}` as `0x${string}`,
    payoutStarted: false,
    paid: false,
  },
}));

vi.mock("@zama-fhe/react-sdk", () => ({
  useZamaSDK: () => ({
    encrypt: scenario.encrypt,
    decryption: { decryptPublicValues: scenario.decrypt },
  }),
}));
vi.mock("wagmi", () => ({
  useAccount: () => ({ address: scenario.wallet, chainId: 11155111 }),
  usePublicClient: () => ({ waitForTransactionReceipt: scenario.receipt }),
  useReadContract: () => ({
    data: scenario.deposit,
    refetch: scenario.refetch,
  }),
  useWriteContract: () => ({ writeContractAsync: scenario.write }),
}));
vi.mock("wagmi/actions", () => ({
  getAccount: () => ({ address: scenario.wallet, chainId: 11155111 }),
}));
vi.mock("../providers", () => ({ walletConfig: {} }));

const escrow = "0x2222222222222222222222222222222222222222";
const guest = "0x3333333333333333333333333333333333333333" as const;
const token = "0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639";
const handle = `0x${"12".repeat(32)}` as const;
const details = {
  amount: 3_750_001n,
  entryDeadline: 1_800_000_000n,
  proofDeadline: 1_800_086_700n,
  host: scenario.wallet,
  guest,
  hostFunding: 0,
  guestFunding: 0,
  outcome: 0,
  fundingOpen: true,
};

function fundingReceipt(result?: number) {
  return {
    status: "success",
    logs: [
      {
        address: escrow,
        topics: encodeEventTopics({
          abi: hermesDuelStakesAbi,
          eventName: result === undefined ? "DepositPending" : "DepositChecked",
          args: { duelId: 42n, pilot: scenario.wallet },
        }),
        data:
          result === undefined
            ? "0x"
            : encodeAbiParameters([{ type: "uint8" }], [result]),
      },
    ],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  scenario.deposit = {
    funding: 0,
    fundingProof: zeroHash,
    payoutProof: zeroHash,
    payoutStarted: false,
    paid: false,
  };
  scenario.encrypt.mockResolvedValue({
    encryptedValues: [handle],
    inputProof: "0x12",
  });
  scenario.decrypt.mockResolvedValue({
    abiEncodedClearValues: "0x34",
    decryptionProof: "0x56",
  });
  scenario.write.mockResolvedValue(handle);
  scenario.receipt.mockImplementation(async () =>
    fundingReceipt(
      scenario.write.mock.lastCall?.[0].functionName === "verifyDeposit"
        ? 2
        : undefined,
    ),
  );
  scenario.refetch.mockImplementation(async () => ({ data: scenario.deposit }));
});

it("accepts arbitrary precise stakes without rounding amounts or overflowing the pot", () => {
  expect(parseDuelStake("3.750001", 6)).toBe(3_750_001n);
  expect(parseDuelStake("0.0000001", 6)).toBeUndefined();
  expect(parseDuelStake("0", 6)).toBeUndefined();
  expect(parseDuelStake("5e2", 6)).toBeUndefined();
  expect(parseDuelStake((1n << 63n).toString(), 0)).toBeUndefined();
});

it("asks the wallet to deposit the agreed amount and binds it to the invite", async () => {
  const onUpdate = vi.fn(async () => undefined);
  render(
    <DuelStakePanel
      escrow={escrow}
      duelId={42n}
      details={details}
      decimals={6}
      confirmations={2}
      onUpdate={onUpdate}
    />,
  );
  expect(screen.getByText(/7\.500002 to the winner/)).toBeVisible();
  await userEvent.click(
    screen.getByRole("button", { name: "Accept and deposit stake" }),
  );
  expect(scenario.encrypt).toHaveBeenCalledWith(
    expect.objectContaining({
      contractAddress: token,
      userAddress: scenario.wallet,
      values: [{ value: 3_750_001n, type: "euint64" }],
    }),
    expect.anything(),
  );
  expect(scenario.write).toHaveBeenCalledWith(
    expect.objectContaining({
      address: token,
      account: scenario.wallet,
      functionName: "confidentialTransferAndCall",
      args: [
        escrow,
        handle,
        "0x12",
        encodeAbiParameters([{ type: "uint256" }], [42n]),
      ],
    }),
  );
  expect(onUpdate).toHaveBeenCalled();
});

it("recovers a pending deposit proof from the contract after opening an invite", async () => {
  scenario.deposit.funding = 1;
  scenario.deposit.fundingProof = handle;
  render(
    <DuelStakePanel
      escrow={escrow}
      duelId={42n}
      details={{ ...details, hostFunding: 1 }}
      decimals={6}
      confirmations={2}
      onUpdate={async () => undefined}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Verify deposit" }));
  expect(scenario.decrypt).toHaveBeenCalledWith([handle], expect.anything());
  expect(scenario.write).toHaveBeenCalledWith(
    expect.objectContaining({
      functionName: "verifyDeposit",
      args: [42n, scenario.wallet, "0x34", "0x56"],
    }),
  );
});

it("only offers the next stake action once the confirmed deposit state is visible", async () => {
  const panel = (hostFunding: number) => (
    <DuelStakePanel
      escrow={escrow}
      duelId={42n}
      details={{ ...details, hostFunding }}
      decimals={6}
      confirmations={2}
      onUpdate={async () => undefined}
    />
  );
  const { rerender } = render(panel(0));
  const deposit = { name: "Accept and deposit stake" };
  const verify = { name: "Verify deposit" };

  await userEvent.click(screen.getByRole("button", deposit));
  expect(screen.queryByRole("button", deposit)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", verify)).not.toBeInTheDocument();

  scenario.deposit = {
    ...scenario.deposit,
    funding: 1,
    fundingProof: handle,
  };
  rerender(panel(1));
  await userEvent.click(screen.getByRole("button", verify));
  expect(screen.queryByRole("button", verify)).not.toBeInTheDocument();

  scenario.deposit = {
    ...scenario.deposit,
    funding: 2,
    fundingProof: zeroHash,
  };
  rerender(panel(2));
  expect(
    screen.getByText("Your stake is verified. Waiting for the other pilot."),
  ).toBeVisible();
  expect(screen.queryByRole("button", deposit)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", verify)).not.toBeInTheDocument();
  expect(scenario.write).toHaveBeenCalledTimes(2);
});

it("explains a verified empty deposit and offers an explicit retry after it clears", async () => {
  scenario.deposit = { ...scenario.deposit, funding: 1, fundingProof: handle };
  scenario.receipt.mockResolvedValue(fundingReceipt(0));
  const panel = (hostFunding: number) => (
    <DuelStakePanel
      escrow={escrow}
      duelId={42n}
      details={{ ...details, hostFunding }}
      decimals={6}
      confirmations={2}
      onUpdate={async () => undefined}
    />
  );
  const { rerender } = render(panel(1));
  await userEvent.click(screen.getByRole("button", { name: "Verify deposit" }));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "No cUSDC reached this duel",
  );
  expect(screen.getByRole("link", { name: "Get testnet cUSDC" })).toBeVisible();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();

  scenario.deposit = {
    ...scenario.deposit,
    funding: 0,
    fundingProof: zeroHash,
  };
  rerender(panel(0));
  expect(screen.getByRole("button", { name: "Retry deposit" })).toBeVisible();
});
