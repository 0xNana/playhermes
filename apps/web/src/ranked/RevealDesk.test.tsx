import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { encodeEventTopics, zeroHash } from "viem";
import { hermesRankedEscrowAbi } from "@hermes/shared/ranked-escrow-abi";
import { RevealDesk } from "./RevealDesk";

const fake = vi.hoisted(() => ({
  account: {} as { address?: `0x${string}`; chainId?: number },
  reads: {} as Record<string, unknown>,
  simulate: vi.fn(),
  write: vi.fn(),
  confirm: vi.fn(),
  refetch: vi.fn(),
  decrypt: vi.fn(),
}));

vi.mock("wagmi", () => ({
  useAccount: () => fake.account,
  useBlock: () => ({ data: { timestamp: 1_795_280_000n } }),
  usePublicClient: () => ({
    simulateContract: fake.simulate,
    waitForTransactionReceipt: fake.confirm,
  }),
  useReadContract: ({
    functionName,
    query,
  }: {
    functionName: string;
    query?: { enabled?: boolean };
  }) => ({
    data: query?.enabled === false ? undefined : fake.reads[functionName],
    refetch: fake.refetch,
  }),
  useReadContracts: () => ({ data: fake.reads.configuration }),
  useWriteContract: () => ({ writeContractAsync: fake.write }),
  useSwitchChain: () => ({ switchChainAsync: vi.fn() }),
}));
vi.mock("wagmi/actions", () => ({ getAccount: () => fake.account }));
vi.mock("../providers", () => ({ walletConfig: {} }));
vi.mock("@rainbow-me/rainbowkit", () => ({ ConnectButton: () => null }));
vi.mock("@zama-fhe/react-sdk", () => ({
  useZamaSDK: () => ({ decryption: { decryptValues: fake.decrypt } }),
}));

const contract = "0x1111111111111111111111111111111111111111";
const owner = "0x2222222222222222222222222222222222222222";
const buyer = "0x3333333333333333333333333333333333333333";
const stranger = "0x4444444444444444444444444444444444444444";
const token = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
const handle = `0x${"23".repeat(32)}` as const;
const price = 1_000_000n;
const request = {
  snapshotId: 9n,
  scoreHandle: handle,
  buyer,
  owner,
  price,
  expiresAt: 1_795_283_600n,
  status: 1,
};

beforeEach(() => {
  vi.resetAllMocks();
  fake.account = { address: buyer, chainId: 11155111 };
  fake.reads = {
    configuration: [token, 6, price],
    getRun: { pilot: owner, scoreHandle: handle, challengeId: 2n, weekId: 0n },
    getChallenge: { submissionDeadline: 1_795_279_999n },
    getChallengeResult: [{ status: 3 }, true, true],
    getRevealRequest: request,
    allowance: price,
    balanceOf: price * 2n,
  };
  fake.simulate.mockImplementation(async (params: unknown) => ({
    request: params,
  }));
  fake.write.mockResolvedValue(zeroHash);
  fake.confirm.mockResolvedValue({ status: "success", logs: [] });
  fake.refetch.mockResolvedValue({});
});

afterEach(() => history.replaceState(null, "", "/"));

function desk(query: string) {
  history.replaceState(null, "", `/ranked?reveal&${query}`);
  return render(<RevealDesk address={contract} />);
}

it("requires an exact token approval and a separate wallet transaction for opening escrow", async () => {
  fake.reads.allowance = 0n;
  const view = desk("snapshot=9");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Approve 1 demo USDC" }));
  await waitFor(() =>
    expect(fake.write).toHaveBeenCalledWith(
      expect.objectContaining({
        address: token,
        account: buyer,
        chainId: 11155111,
        functionName: "approve",
        args: [contract, price],
      }),
    ),
  );
  expect(fake.write).toHaveBeenCalledTimes(1);
  fake.reads.allowance = price;
  fireEvent.change(screen.getByLabelText("Choose expiry in local time"), {
    target: { value: "2099-01-01T12:00" },
  });
  fake.confirm.mockResolvedValue({
    status: "success",
    logs: [
      {
        address: contract,
        data: `0x${owner.slice(2).padStart(64, "0")}${price.toString(16).padStart(64, "0")}${request.expiresAt.toString(16).padStart(64, "0")}`,
        topics: encodeEventTopics({
          abi: hermesRankedEscrowAbi,
          eventName: "RevealOpened",
          args: { requestId: 4n, snapshotId: 9n, buyer },
        }),
      },
    ],
  });
  view.rerender(<RevealDesk address={contract} />);
  await user.click(screen.getByRole("button", { name: "Open reveal request" }));
  await waitFor(() =>
    expect(fake.write).toHaveBeenLastCalledWith(
      expect.objectContaining({
        address: contract,
        account: buyer,
        chainId: 11155111,
        functionName: "openReveal",
        args: [9n, expect.any(BigInt)],
      }),
    ),
  );
  await waitFor(() => expect(location.search).toContain("request=4"));
  expect(screen.getByText("Pending owner consent")).toBeVisible();
});

it.each([
  ["Accept and grant access", "acceptReveal"],
  ["Decline request", "declineReveal"],
])("submits %s only with the owner's wallet", async (label, functionName) => {
  fake.account.address = owner;
  desk("request=4");
  expect(screen.getByText(owner)).toBeVisible();
  expect(screen.getByText(buyer)).toBeVisible();
  expect(screen.getByText("1 Sepolia demo USDC")).toBeVisible();
  expect(screen.getByText(/permanent.*snapshot/i)).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: label }));
  await waitFor(() =>
    expect(fake.write).toHaveBeenCalledWith(
      expect.objectContaining({
        account: owner,
        chainId: 11155111,
        functionName,
        args: [4n],
      }),
    ),
  );
});

it.each([
  { seconds: 1_795_280_000n, status: 1 },
  { seconds: request.expiresAt, status: 3 },
])(
  "allows the buyer to refund a declined or expired request",
  async ({ seconds, status }) => {
    fake.reads.getRevealRequest = { ...request, status, expiresAt: seconds };
    desk("request=4");
    await userEvent.click(screen.getByRole("button", { name: "Claim refund" }));
    await waitFor(() =>
      expect(fake.write).toHaveBeenCalledWith(
        expect.objectContaining({
          account: buyer,
          functionName: "refundReveal",
          args: [4n],
        }),
      ),
    );
  },
);

it("decrypts only the accepted request handle and hides the result on wallet change", async () => {
  fake.reads.getRevealRequest = { ...request, status: 2 };
  fake.decrypt.mockResolvedValue({ [handle]: 719 });
  const view = desk("request=4");
  await userEvent.click(
    screen.getByRole("button", { name: "Reveal purchased score" }),
  );
  expect(await screen.findByText("719")).toBeVisible();
  expect(fake.decrypt).toHaveBeenCalledWith(
    [{ encryptedValue: handle, contractAddress: contract }],
    expect.anything(),
  );
  fake.account.address = stranger;
  view.rerender(<RevealDesk address={contract} />);
  expect(screen.queryByText("719")).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Reveal purchased score" }),
  ).toBeNull();
  expect(screen.queryByRole("button", { name: "Claim refund" })).toBeNull();
});

it("keeps payment disabled until the competition closes and finalizes and the token is verified", () => {
  fake.reads.getChallenge = { submissionDeadline: 1_795_280_001n };
  const view = desk("snapshot=9");
  expect(
    screen.getByRole("button", { name: "Open reveal request" }),
  ).toBeDisabled();
  fake.reads.configuration = [stranger, 6, price];
  view.rerender(<RevealDesk address={contract} />);
  expect(screen.getByRole("alert")).toHaveTextContent(
    /demo USDC configuration/i,
  );
});

it("stops a pending owner action when the wallet changes during simulation", async () => {
  fake.account.address = owner;
  let release: (() => void) | undefined;
  fake.simulate.mockImplementationOnce(
    (params: unknown) =>
      new Promise((resolve) => {
        release = () => resolve({ request: params });
      }),
  );
  const view = desk("request=4");
  await userEvent.click(
    screen.getByRole("button", { name: "Accept and grant access" }),
  );
  expect(fake.simulate).toHaveBeenCalledTimes(1);
  fake.account.address = stranger;
  view.rerender(<RevealDesk address={contract} />);
  await act(async () => release?.());
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Accept and grant access" }),
    ).not.toBeInTheDocument(),
  );
  expect(fake.write).not.toHaveBeenCalled();
});

it("rejects a request link pinned to another escrow deployment", () => {
  fake.account.address = owner;
  desk(`request=4&contract=${stranger}`);
  expect(screen.getByRole("alert")).toHaveTextContent("different deployment");
  expect(
    screen.queryByRole("button", { name: "Accept and grant access" }),
  ).not.toBeInTheDocument();
});
