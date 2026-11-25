import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { encodeEventTopics, keccak256, stringToHex } from "viem";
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
}));

vi.mock("wagmi", () => ({
  useAccount: () => wallet,
  usePublicClient: () => ({ waitForTransactionReceipt: chain.receipt }),
  useReadContract: () => ({}),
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
vi.mock("./ChallengeResults", () => ({ ChallengeResults: () => null }));
vi.mock("./WeeklyBoard", () => ({
  WeeklyBoard: ({ weekId }: { weekId: bigint }) => (
    <h2>Standings · Week {weekId.toString()}</h2>
  ),
}));
vi.mock("../arcade/ArcadePractice", () => ({ FlightStage: () => null }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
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

it("opens a saved weekly board without showing duel controls", async () => {
  vi.stubEnv(
    "VITE_RANKED_CONTRACT_ADDRESS",
    "0x2222222222222222222222222222222222222222",
  );
  history.replaceState(null, "", "/ranked/weekly?week=42");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({}, { status: 503 })),
  );
  const { RankedApp } = await import("./RankedApp");
  render(<RankedApp />);
  expect(
    screen.getByRole("heading", { name: "Weekly Challenge" }),
  ).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Standings · Week 42" }),
  ).toBeVisible();
  expect(screen.queryByLabelText("Duel number")).not.toBeInTheDocument();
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
