import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { encodeAbiParameters, zeroHash } from "viem";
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
  scenario.receipt.mockResolvedValue({ status: "success" });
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
