import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { encodeEventTopics, keccak256, stringToHex, zeroHash } from "viem";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";
import { RANKED_CHAIN_ID, RANKED_RULESET_NAME } from "@hermes/shared/ranked";
import type { ReactNode } from "react";

const wallet = vi.hoisted(() => ({
  address: "0x1111111111111111111111111111111111111111" as const,
  chainId: 11155111,
}));
const chain = vi.hoisted(() => ({
  write: vi.fn(),
  receipt: vi.fn(),
  sign: vi.fn(),
  read: vi.fn<(query: { functionName: string }) => object>(() => ({})),
}));

vi.mock("wagmi", () => ({
  useAccount: () => wallet,
  usePublicClient: () => ({ waitForTransactionReceipt: chain.receipt }),
  useReadContract: chain.read,
  useReadContracts: () => ({}),
  useSignTypedData: () => ({ signTypedDataAsync: chain.sign }),
  useSwitchChain: () => ({}),
  useWriteContract: () => ({ writeContractAsync: chain.write }),
}));
vi.mock("wagmi/actions", () => ({ getAccount: () => wallet }));
vi.mock("../providers", () => ({
  Providers: ({ children }: { children: ReactNode }) => children,
  walletConfig: {},
}));
vi.mock("@rainbow-me/rainbowkit", () => ({
  ConnectButton: () => null,
  useConnectModal: () => ({}),
}));
vi.mock("@zama-fhe/react-sdk", () => ({ useZamaSDK: () => ({}) }));
vi.mock("./ChallengeResults", () => ({
  ChallengeResults: () => <h2>Duel result</h2>,
}));
vi.mock("./WeeklyBoard", () => ({
  WeeklyBoard: ({ weekId }: { weekId: bigint }) => (
    <h2>Standings · Week {weekId.toString()}</h2>
  ),
}));
vi.mock("../arcade/ArcadePractice", () => ({ FlightStage: () => null }));

afterEach(() => {
  vi.clearAllMocks();
  chain.read.mockReset();
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

it("keeps one stake card and guides a funded duel through flight clearance", async () => {
  const address = "0x2222222222222222222222222222222222222222";
  const staked = "0x4444444444444444444444444444444444444444";
  const escrow = "0x5555555555555555555555555555555555555555";
  const relayer = "0x6666666666666666666666666666666666666666";
  const guest = "0x3333333333333333333333333333333333333333";
  vi.stubEnv("VITE_RANKED_CONTRACT_ADDRESS", address);
  vi.stubEnv("VITE_STAKED_RANKED_CONTRACT_ADDRESS", staked);
  history.replaceState(null, "", `/ranked/duel?challenge=3&contract=${staked}`);
  const reads = {
    duelStakes: escrow,
    token: "0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639",
    tokenDecimals: 6,
    getStake: {
      amount: 20_000_000n,
      entryDeadline: 1_800_000_000n,
      proofDeadline: 1_800_086_700n,
      host: wallet.address,
      guest,
      hostFunding: 2,
      guestFunding: 2,
      outcome: 0,
      fundingOpen: true,
    },
    getDeposit: {
      funding: 2,
      fundingProof: zeroHash,
      payoutProof: zeroHash,
      paid: false,
    },
  };
  chain.read.mockImplementation(({ functionName }) => ({
    data: reads[functionName as keyof typeof reads],
  }));
  const permit = {
    pilot: wallet.address,
    relayer,
    ruleset: keccak256(stringToHex(RANKED_RULESET_NAME)),
    nonce: keccak256(stringToHex("duel clearance")),
    expiresAt: Math.floor(Date.now() / 1_000) + 60,
    maxAttempts: 3,
  };
  let authorized = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      if (path.endsWith("/session/prepare")) return Response.json(permit);
      if (path.endsWith("/session")) {
        authorized = true;
        return Response.json({ ok: true });
      }
      return Response.json({
        config: {
          chainId: RANKED_CHAIN_ID,
          contract: staked,
          relayer,
          ruleset: permit.ruleset,
          confirmations: 2,
        },
        pilot: authorized ? wallet.address : null,
        expiresAt: authorized ? permit.expiresAt : null,
        maxAttempts: authorized ? permit.maxAttempts : null,
        jobs: [],
      });
    }),
  );
  chain.sign.mockResolvedValueOnce("0x99");
  const { RankedApp } = await import("./RankedApp");
  render(<RankedApp />);
  const user = userEvent.setup();
  const duelNumber = screen.getByLabelText("Duel number");
  expect(screen.getAllByRole("region", { name: "Duel stake" })).toHaveLength(1);
  await user.clear(duelNumber);
  expect(
    screen.queryByRole("region", { name: "Duel stake" }),
  ).not.toBeInTheDocument();
  await user.type(duelNumber, "4");
  expect(screen.getAllByRole("region", { name: "Duel stake" })).toHaveLength(1);
  expect(screen.getAllByRole("heading", { name: "Duel result" })).toHaveLength(
    1,
  );
  const nextStep = await screen.findByRole("link", {
    name: "Go to flight clearance",
  });
  expect(nextStep).toHaveAttribute("href", "#flight-clearance");
  expect(
    screen.queryByRole("button", { name: "Enter this duel" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Review clearance" }));
  await user.click(
    await screen.findByRole("button", { name: "Sign in wallet" }),
  );
  expect(
    await screen.findByRole("button", { name: "Enter this duel" }),
  ).toBeEnabled();
});

it("keeps a confirmed invite in the URL and recovers its scoped score job", async () => {
  const address = "0x2222222222222222222222222222222222222222";
  const invited = "0x3333333333333333333333333333333333333333";
  vi.stubEnv("VITE_RANKED_CONTRACT_ADDRESS", address);
  history.replaceState(null, "", "/ranked/duel");
  const scopedPath = "/api/ranked/status?challengeId=42";
  const fetchStatus = vi.fn(async (path: string) =>
    Response.json({
      config: {
        chainId: RANKED_CHAIN_ID,
        contract: address,
        ruleset: keccak256(stringToHex(RANKED_RULESET_NAME)),
        confirmations: 2,
      },
      pilot: wallet.address,
      jobs:
        path === scopedPath
          ? [
              {
                id: "score:9",
                kind: "score",
                status: "retrying",
                challengeId: "42",
                weekId: null,
                runId: "9",
              },
            ]
          : [],
    }),
  );
  vi.stubGlobal("fetch", fetchStatus);
  chain.write.mockResolvedValue(keccak256(stringToHex("create challenge")));
  chain.receipt.mockResolvedValue({
    status: "success",
    logs: [
      {
        address,
        data: "0x",
        topics: encodeEventTopics({
          abi: hermesRankedAbi,
          eventName: "ChallengeCreated",
          args: { challengeId: 42n, creator: wallet.address, invited },
        }),
      },
    ],
  });

  const { RankedApp } = await import("./RankedApp");
  const lobby = render(<RankedApp />);
  const user = userEvent.setup();
  await user.click(screen.getByLabelText("Rival’s wallet address"));
  await user.paste(invited);
  const create = screen.getByRole("button", { name: "Create duel" });
  await waitFor(() => expect(create).toBeEnabled());
  await user.click(create);

  await waitFor(() => expect(location.search).toContain("challenge=42"));
  expect(location.search).toContain(`chain=${RANKED_CHAIN_ID}`);
  expect(location.search).toContain(`contract=${address}`);
  expect(await screen.findByText("Trying again")).toBeVisible();
  expect(fetchStatus).toHaveBeenCalledWith(scopedPath, expect.anything());

  lobby.unmount();
  fetchStatus.mockClear();
  render(<RankedApp />);
  expect(screen.getByLabelText("Duel number")).toHaveValue("42");
  expect(await screen.findByText("Trying again")).toBeVisible();
  expect(fetchStatus).toHaveBeenCalledWith(scopedPath, expect.anything());
});

it("keeps a saved weekly flight scoped without showing the standings archive", async () => {
  vi.stubEnv(
    "VITE_RANKED_CONFIDENTIAL_SHOP_CONTRACT_ADDRESS",
    "0x3333333333333333333333333333333333333333",
  );
  vi.stubEnv(
    "VITE_RANKED_CONTRACT_ADDRESS",
    "0x2222222222222222222222222222222222222222",
  );
  history.replaceState(null, "", "/ranked/weekly?week=42");
  const request = vi.fn(async () => Response.json({}, { status: 503 }));
  vi.stubGlobal("fetch", request);
  const { RankedApp } = await import("./RankedApp");
  render(<RankedApp />);
  expect(
    screen.getByRole("heading", { name: "Weekly Challenge" }),
  ).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Your weekly run" }),
  ).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Weekly prize pool" }),
  ).toBeVisible();
  expect(screen.queryByText("Previous week")).not.toBeInTheDocument();
  expect(screen.queryByText("Standings · Week 42")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Duel number")).not.toBeInTheDocument();
  expect(request).toHaveBeenCalledWith(
    "/api/ranked/status?weekId=42",
    expect.anything(),
  );
});

it("opens the latest closed week under the leaderboard’s verified podiums", async () => {
  const address = "0x2222222222222222222222222222222222222222";
  history.replaceState(null, "", "/leaderboard?mode=weekly-results");
  chain.read.mockImplementation(({ functionName }) => ({
    data: functionName === "firstWeek" ? 41n : 43n,
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ config: { confirmations: 2 } })),
  );
  const { Leaderboard } = await import("./Leaderboard");
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Leaderboard ranked={address} staked={null} />
    </QueryClientProvider>,
  );
  expect(
    screen.getByRole("heading", { name: "Standings · Week 42" }),
  ).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Previous week" }));
  expect(
    screen.getByRole("heading", { name: "Standings · Week 41" }),
  ).toBeVisible();
});

it("reviews the actual flight limits and marks the pilot cleared after signing", async () => {
  const address = "0x2222222222222222222222222222222222222222";
  const relayer = "0x3333333333333333333333333333333333333333";
  vi.stubEnv("VITE_RANKED_CONTRACT_ADDRESS", address);
  history.replaceState(null, "", "/ranked/weekly");
  const ruleset = keccak256(stringToHex(RANKED_RULESET_NAME));
  const permit = {
    pilot: wallet.address,
    relayer,
    ruleset,
    nonce: keccak256(stringToHex("clearance")),
    expiresAt: Math.floor(Date.now() / 1_000) + 60,
    maxAttempts: 3,
  };
  let authorized = false;
  const request = vi.fn(async (path: string) => {
    if (path.endsWith("/session/prepare")) return Response.json(permit);
    if (path.endsWith("/session")) {
      authorized = true;
      return Response.json({ ok: true });
    }
    return Response.json({
      config: {
        chainId: RANKED_CHAIN_ID,
        contract: address,
        relayer,
        ruleset,
        confirmations: 2,
      },
      pilot: authorized ? wallet.address : null,
      expiresAt: authorized ? permit.expiresAt : null,
      maxAttempts: authorized ? permit.maxAttempts : null,
      jobs: [],
    });
  });
  vi.stubGlobal("fetch", request);
  chain.sign.mockResolvedValueOnce("0x99");
  const { RankedApp } = await import("./RankedApp");
  render(<RankedApp />);
  const user = userEvent.setup();
  const card = within(screen.getByRole("region", { name: "Flight clearance" }));
  const review = card.getByRole("button", { name: "Review clearance" });
  await waitFor(() => expect(review).toBeEnabled());
  await user.click(review);
  expect(await card.findByText("Up to 3 flights")).toBeVisible();
  expect(chain.sign).not.toHaveBeenCalled();
  await user.click(card.getByRole("button", { name: "Cancel review" }));
  expect(card.queryByText("Up to 3 flights")).not.toBeInTheDocument();
  await user.click(review);
  await user.click(await card.findByRole("button", { name: "Sign in wallet" }));
  expect(await card.findByText("Cleared to fly")).toBeVisible();
  expect(chain.sign).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      primaryType: "RankedSession",
      message: expect.objectContaining({
        maxAttempts: 3,
        expiresAt: BigInt(permit.expiresAt),
      }),
    }),
  );
});
