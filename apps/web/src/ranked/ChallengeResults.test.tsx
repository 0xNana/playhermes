import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { keccak256, stringToHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { RANKED_CHAIN_ID } from "@hermes/shared/ranked";
import { ChallengeResults } from "./ChallengeResults";

const fake = vi.hoisted(() => ({
  account: {} as { address?: string; chainId?: number },
  reads: {} as Record<string, unknown>,
  decryptValues: vi.fn(),
  decryptPublicValues: vi.fn(),
  readContract: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
  writeContractAsync: vi.fn(),
  refetch: vi.fn(),
}));

vi.mock("wagmi", () => ({
  useAccount: () => fake.account,
  usePublicClient: () => ({
    readContract: fake.readContract,
    waitForTransactionReceipt: fake.waitForTransactionReceipt,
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
  useWriteContract: () => ({ writeContractAsync: fake.writeContractAsync }),
}));
vi.mock("wagmi/actions", () => ({ getAccount: () => fake.account }));
vi.mock("../providers", () => ({ walletConfig: {} }));
vi.mock("@zama-fhe/react-sdk", () => ({
  useZamaSDK: () => ({
    decryption: {
      decryptValues: fake.decryptValues,
      decryptPublicValues: fake.decryptPublicValues,
    },
  }),
}));

const pilot = privateKeyToAccount(generatePrivateKey()).address;
const invited = privateKeyToAccount(generatePrivateKey()).address;
const spectator = privateKeyToAccount(generatePrivateKey()).address;
const contract = privateKeyToAccount(generatePrivateKey()).address;
const scoreHandle = keccak256(stringToHex("score handle fixture"));
const outcomeHandle = keccak256(stringToHex("outcome handle fixture"));
const contextHandle = keccak256(stringToHex("context handle fixture"));
const result = { status: 3, outcome: 1, outcomeHandle, contextHandle };

function results() {
  return (
    <ChallengeResults address={contract} challengeId={1n} confirmations={2} />
  );
}

describe("ranked challenge results", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fake.account = {};
    fake.reads = {
      getChallenge: {
        creator: pilot,
        invited,
        entryDeadline: 20n,
        submissionDeadline: 25n,
      },
      getChallengeResult: [result, true, true],
      runByChallenge: 1n,
      getRun: { pilot, scoreHandle, challengeId: 1n },
    };
  });

  it("shows a public outcome with no wallet or score access", () => {
    render(results());
    expect(screen.getByText(/Verified winner/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Host pilot wins");
    expect(
      screen.queryByRole("button", { name: "Reveal my score" }),
    ).not.toBeInTheDocument();
    expect(fake.decryptValues).not.toHaveBeenCalled();
  });

  it.each([
    [pilot, 1, "You won", "Host pilot wins"],
    [pilot, 2, "You lost", "Invited pilot wins"],
    [invited, 2, "You won", "Invited pilot wins"],
    [invited, 1, "You lost", "Host pilot wins"],
    [invited, 0, "Verified draw", "Verified draw"],
  ])(
    "shows the verified outcome for %s when the result is %s",
    (wallet, outcome, message, role) => {
      fake.account = { address: wallet, chainId: RANKED_CHAIN_ID };
      fake.reads.getChallengeResult = [{ ...result, outcome }, true, true];
      render(results());
      expect(screen.getByRole("status")).toHaveTextContent(message);
      expect(screen.getByRole("status")).toHaveTextContent(role);
      expect(fake.decryptValues).not.toHaveBeenCalled();
      expect(fake.decryptPublicValues).not.toHaveBeenCalled();
    },
  );

  it.each([8192, 8192n])(
    "decrypts only the connected pilot's handle and removes the score on account change (%s)",
    async (score) => {
      fake.account = { address: pilot, chainId: RANKED_CHAIN_ID };
      fake.decryptValues.mockResolvedValue({ [scoreHandle]: score });
      const view = render(results());
      await userEvent.click(
        screen.getByRole("button", { name: "Reveal my score" }),
      );
      expect(await screen.findByText("8,192")).toBeInTheDocument();
      expect(fake.decryptValues).toHaveBeenCalledWith(
        [{ encryptedValue: scoreHandle, contractAddress: contract }],
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );

      fake.account = { address: spectator, chainId: RANKED_CHAIN_ID };
      view.rerender(results());
      expect(screen.queryByText("8,192")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Reveal my score" }),
      ).not.toBeInTheDocument();
    },
  );

  it("relays the SDK's ordered public proof independently of ranked delegation", async () => {
    const waiting = { ...result, status: 2 };
    fake.reads.getChallengeResult = [waiting, true, true];
    fake.account = { address: spectator, chainId: RANKED_CHAIN_ID };
    const abiEncodedClearValues = keccak256(
      stringToHex("encoded values fixture"),
    );
    const decryptionProof = keccak256(stringToHex("proof fixture"));
    fake.decryptPublicValues.mockResolvedValue({
      abiEncodedClearValues,
      decryptionProof,
    });
    fake.readContract.mockResolvedValue([waiting, true, true]);
    fake.writeContractAsync.mockResolvedValue(
      keccak256(stringToHex("receipt fixture")),
    );
    fake.waitForTransactionReceipt.mockResolvedValue({ status: "success" });

    render(results());
    await userEvent.click(
      screen.getByRole("button", { name: "Publish verified result" }),
    );
    await waitFor(() => expect(fake.refetch).toHaveBeenCalled());
    expect(fake.decryptPublicValues).toHaveBeenCalledWith(
      [outcomeHandle, contextHandle],
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(fake.writeContractAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: "finalizeChallenge",
        args: [1n, abiEncodedClearValues, decryptionProof],
      }),
    );
  });

  it("shows expiry without creating a public winner", () => {
    fake.reads.getChallengeResult = [
      { ...result, status: 4, outcome: 0 },
      true,
      false,
    ];
    render(results());
    expect(
      screen.getByText("Challenge expired before both scores were recorded."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Verified draw")).not.toBeInTheDocument();
  });
});
