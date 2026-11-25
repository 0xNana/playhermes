import prices from "@hermes/shared/cosmetic-prices";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { WEEKLY_STATUS } from "@hermes/shared/ranked";
import { CosmeticShop } from "./CosmeticShop";

const state = vi.hoisted(() => ({
  account: {
    address: "0x1111111111111111111111111111111111111111",
    chainId: 11155111,
  },
  ranked: "0x2222222222222222222222222222222222222222",
  write: vi.fn(),
  receipt: vi.fn(),
  allowance: 0n,
  owned: 0,
  equipped: 0,
  allocated: false,
  claimed: false,
  finalized: false,
}));
const shop = "0x3333333333333333333333333333333333333333";
const token = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";

vi.mock("wagmi", async () => {
  const { useReducer } = await import("react");
  return {
    useAccount: () => state.account,
    usePublicClient: () => ({ waitForTransactionReceipt: state.receipt }),
    useReadContracts: ({
      contracts,
      query,
    }: {
      contracts: { functionName: string; args?: bigint[] }[];
      query?: { enabled?: boolean };
    }) => {
      const [, invalidate] = useReducer((revision: number) => revision + 1, 0);
      const values: Record<string, unknown> = {
        demoToken: token,
        decimals: 6,
        getCosmeticPrices: prices.map(BigInt),
        ranked: state.ranked,
        firstShopWeek: 1n,
        COSMETIC_COUNT: 10,
        currentWeek: 2n,
        ownedCosmetics: state.owned,
        getAircraftBuild: [state.equipped, state.owned & 32 ? 6 : 0, 0, 0],
        balanceOf: 8_000_000n,
        allowance: state.allowance,
        getPrize: { amount: 250_000n, claimed: state.claimed },
      };
      return {
        data:
          query?.enabled === false
            ? undefined
            : contracts.map(({ functionName, args }) => {
                if (functionName === "getWeek")
                  return {
                    status:
                      args?.[0] === 2n
                        ? WEEKLY_STATUS.open
                        : state.finalized
                          ? WEEKLY_STATUS.finalized
                          : WEEKLY_STATUS.awaitingProof,
                    entryDeadline: 1_800_000_000n,
                  };
                if (functionName === "getPool")
                  return {
                    funded: 500_000n,
                    reserved: 250_000n,
                    claimed: state.claimed ? 250_000n : 0n,
                    rolledForward: 250_000n,
                    rolloverWeek: 2n,
                    allocated: args?.[0] === 1n && state.allocated,
                  };
                return values[functionName];
              }),
        refetch: async () => invalidate(),
      };
    },
    useSwitchChain: () => ({}),
    useWriteContract: () => ({ writeContractAsync: state.write }),
  };
});
vi.mock("wagmi/actions", () => ({ getAccount: () => state.account }));
vi.mock("../providers", () => ({ walletConfig: {} }));
vi.mock("@rainbow-me/rainbowkit", () => ({
  ConnectButton: () => null,
  useConnectModal: () => ({}),
}));

beforeEach(() => {
  Object.assign(state, {
    allowance: 0n,
    equipped: 0,
    owned: 0,
    allocated: false,
    claimed: false,
    finalized: false,
  });
  state.write.mockReset().mockImplementation(async ({ functionName }) => {
    return functionName;
  });
  state.receipt.mockReset().mockImplementation(async ({ hash }) => {
    if (hash === "approve") state.allowance = 5_000_000n;
    if (hash === "buyCosmetics")
      Object.assign(state, { allowance: 0n, owned: 33, equipped: 1 });
    if (hash === "allocateWeek") state.allocated = true;
    if (hash === "claimPrize") state.claimed = true;
    return { status: "success" };
  });
});

it("approves the exact build total and checks out both parts in one wallet transaction", async () => {
  render(<CosmeticShop address={shop} />);
  const user = userEvent.setup();
  const catalog = screen.getByRole("region", { name: "Parts catalog" });
  const cart = screen.getByRole("region", { name: "Build cart" });
  expect(within(catalog).getAllByRole("listitem")).toHaveLength(14);
  await user.click(within(catalog).getByRole("button", { name: /Signal Red/ }));
  await user.click(
    within(catalog).getByRole("button", { name: /Broad Sweep/ }),
  );
  expect(state.write).not.toHaveBeenCalled();
  await user.click(
    within(cart).getByRole("button", { name: "Remove Signal Red" }),
  );
  expect(
    within(cart).getByRole("button", { name: "Pay 4 USDC" }),
  ).toBeVisible();
  await user.click(within(catalog).getByRole("button", { name: /Signal Red/ }));
  await user.click(within(cart).getByRole("button", { name: "Pay 5 USDC" }));
  await screen.findByText("Build purchased. New parts are equipped.");
  expect(state.write).toHaveBeenCalledTimes(2);
  expect(state.write).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({
      account: state.account.address,
      chainId: 11155111,
      address: token,
      functionName: "approve",
      args: [shop, 5_000_000n],
    }),
  );
  expect(state.write).toHaveBeenLastCalledWith(
    expect.objectContaining({
      account: state.account.address,
      address: shop,
      functionName: "buyCosmetics",
      args: [[1, 6], 5_000_000n],
    }),
  );
  expect(
    await screen.findByText("Build purchased. New parts are equipped."),
  ).toBeVisible();
  expect(within(cart).getByText("0 USDC")).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Equipped Signal Red" }),
  ).toBeDisabled();
  expect(state.receipt).toHaveBeenCalledWith(
    expect.objectContaining({ confirmations: 2 }),
  );
});

it("does not request payment when USDC approval fails", async () => {
  state.receipt.mockResolvedValueOnce({ status: "reverted" });
  render(<CosmeticShop address={shop} />);
  const user = userEvent.setup();
  const catalog = screen.getByRole("region", { name: "Parts catalog" });
  const cart = screen.getByRole("region", { name: "Build cart" });
  await user.click(within(catalog).getByRole("button", { name: /Signal Red/ }));
  await user.click(within(cart).getByRole("button", { name: "Pay 1 USDC" }));
  expect(await within(cart).findByRole("alert")).toHaveTextContent(
    "The wallet transaction did not confirm.",
  );
  expect(state.write).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ functionName: "approve" }),
  );
});

it("requires finalized standings before allocation and updates the winning wallet after its claim", async () => {
  const page = render(<CosmeticShop address={shop} />);
  const user = userEvent.setup();
  await user.click(screen.getByText("Weekly prize pool", { exact: true }));
  await user.type(screen.getByLabelText("Shop week number"), "1");
  await user.click(screen.getByRole("button", { name: "View week" }));
  expect(
    screen.getByText("Waiting for proof-verified standings."),
  ).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Allocate verified prizes" }),
  ).toBeNull();
  state.finalized = true;
  page.rerender(<CosmeticShop address={shop} />);
  await user.click(
    screen.getByRole("button", { name: "Allocate verified prizes" }),
  );
  expect(state.write).toHaveBeenLastCalledWith(
    expect.objectContaining({ functionName: "allocateWeek", args: [1n] }),
  );
  await user.click(await screen.findByRole("button", { name: "Claim prize" }));
  expect(state.write).toHaveBeenLastCalledWith(
    expect.objectContaining({ functionName: "claimPrize", args: [1n] }),
  );
  expect(await screen.findByText("0.25 USDC claimed.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Claim prize" })).toBeNull();
});

it("withholds wallet actions for a shop linked to a different ranked contract", () => {
  render(<CosmeticShop address={shop} expectedRanked={shop} />);
  expect(
    screen.getByText("The configured Sepolia USDC shop could not be verified."),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: /Approve.*USDC/ })).toBeNull();
  expect(state.write).not.toHaveBeenCalled();
});
