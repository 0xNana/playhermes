import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { zeroAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { RANKED_CHAIN_ID, WEEKLY_STATUS } from "@hermes/shared/ranked";
import { WeeklyBoard } from "./WeeklyBoard";

const fixture = vi.hoisted(() => ({
  wallet: {} as { address?: string; chainId?: number },
  board: {} as Record<string, unknown>,
  best: undefined as readonly unknown[] | undefined,
}));

vi.mock("wagmi", () => ({
  useAccount: () => fixture.wallet,
  usePublicClient: () => undefined,
  useReadContract: ({ functionName }: { functionName: string }) => ({
    data: functionName === "getWeek" ? fixture.board : fixture.best,
  }),
  useWriteContract: () => ({}),
}));
vi.mock("wagmi/actions", () => ({ getAccount: () => fixture.wallet }));
vi.mock("../providers", () => ({ walletConfig: {} }));
vi.mock("@zama-fhe/react-sdk", () => ({ useZamaSDK: () => ({}) }));

const contract = privateKeyToAccount(generatePrivateKey()).address;
const winner = privateKeyToAccount(generatePrivateKey()).address;
const viewer = privateKeyToAccount(generatePrivateKey()).address;

describe("weekly standings", () => {
  beforeEach(() => {
    fixture.wallet = {};
    fixture.best = undefined;
    fixture.board = {
      status: WEEKLY_STATUS.open,
      entryDeadline: 10n,
      submissionDeadline: 20n,
      participants: 8,
      scored: 3,
      cursor: 0,
      podium: [winner, zeroAddress, zeroAddress],
    };
  });

  it("shows participation and cutoffs without provisional placement", () => {
    render(<WeeklyBoard address={contract} weekId={1n} confirmations={2} />);
    expect(screen.getByText("8 / 8")).toBeInTheDocument();
    expect(screen.getByText("Score cutoff")).toBeInTheDocument();
    expect(screen.queryByText("Verified Top 3")).not.toBeInTheDocument();
    expect(screen.queryByTitle(winner)).not.toBeInTheDocument();
  });

  it("shows the verified podium and a scored pilot's outside-Top-3 status", () => {
    fixture.wallet = { address: viewer, chainId: RANKED_CHAIN_ID };
    fixture.best = ["0x1234", 2n, true];
    fixture.board.status = WEEKLY_STATUS.finalized;
    render(<WeeklyBoard address={contract} weekId={1n} confirmations={2} />);
    expect(screen.getByText("Verified Top 3")).toBeInTheDocument();
    expect(screen.getByTitle(winner)).toBeInTheDocument();
    expect(
      screen.getByText("You finished outside the Top 3."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reveal my weekly best" }),
    ).toBeInTheDocument();
  });
});
