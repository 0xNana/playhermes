import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  account: {
    address: "0x1111111111111111111111111111111111111111",
    chainId: 11155111,
  },
  encrypt: vi.fn(),
  decrypt: vi.fn(),
  write: vi.fn(),
  simulate: vi.fn(),
  getCode: vi.fn(),
  read: vi.fn(),
  receipt: vi.fn(),
  invalidate: vi.fn(),
  deploymentQuery: undefined as undefined | (() => Promise<unknown>),
}));
vi.mock("./providers", () => ({ walletConfig: {} }));
vi.mock("./config", () => ({
  GAME_ADDRESS: "0x2222222222222222222222222222222222222222",
  DEPLOYMENT_BLOCK: 0n,
  CONFIG_ERROR: undefined,
}));
vi.mock("wagmi/actions", () => ({ getAccount: () => mocks.account }));
vi.mock("wagmi", () => ({
  useAccount: () => mocks.account,
  usePublicClient: () => ({
    simulateContract: mocks.simulate,
    getCode: mocks.getCode,
    readContract: mocks.read,
    waitForTransactionReceipt: mocks.receipt,
  }),
  useWriteContract: () => ({ writeContractAsync: mocks.write }),
  useWatchContractEvent: () => {},
  useReadContract: ({ functionName }: { functionName: string }) => ({
    data:
      functionName === "getMatch"
        ? {
            pilots: [mocks.account.address],
            aircraft: [{ ready: true }],
            turn: 1,
            status: 1,
          }
        : {
            hp: "0x01",
            armor: "0x02",
            stealth: "0x03",
            ecm: "0x04",
            power: "0x05",
            primaryAmmo: "0x06",
            secondaryAmmo: "0x07",
            scanQuality: "0x08",
            lastHit: "0x09",
          },
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidate }),
  useQuery: ({
    queryKey,
    queryFn,
  }: {
    queryKey: string[];
    queryFn: () => Promise<unknown>;
  }) => {
    if (queryKey[0] === "deployment") mocks.deploymentQuery = queryFn;
    return { data: queryKey[0] === "deployment" ? true : [] };
  },
}));
vi.mock("@zama-fhe/react-sdk", () => ({
  useZamaSDK: () => ({
    encrypt: mocks.encrypt,
    decryption: { decryptValues: mocks.decrypt },
  }),
}));
import { useGame } from "./use-game";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.account = {
    address: "0x1111111111111111111111111111111111111111",
    chainId: 11155111,
  };
  mocks.write.mockResolvedValue("0xabc");
  mocks.receipt.mockResolvedValue({ status: "success", logs: [] });
  mocks.getCode.mockResolvedValue("0x1234");
  mocks.read.mockImplementation(({ functionName }: { functionName: string }) =>
    Promise.resolve(functionName === "BUDGET" ? 24 : 180n),
  );
});
it("rejects the old 45-second deployment and accepts the replacement version", async () => {
  renderHook(() => useGame(1n));
  expect(mocks.deploymentQuery).toBeDefined();
  await expect(mocks.deploymentQuery!()).resolves.toBe(true);
  mocks.read.mockImplementation(({ functionName }: { functionName: string }) =>
    Promise.resolve(functionName === "BUDGET" ? 24 : 45n),
  );
  await expect(mocks.deploymentQuery!()).rejects.toThrow(
    "Unexpected game version",
  );
});
it("handles encryption failure without submitting a transaction or leaking the raw input", async () => {
  mocks.encrypt.mockRejectedValue(
    new Error("input private=123 encryption failed"),
  );
  const { result } = renderHook(() => useGame(1n));
  await act(() => result.current.commit([4, 4, 4, 4, 4, 4]));
  expect(result.current.progress.phase).toBe("error");
  expect(result.current.progress.label).not.toContain("123");
  expect(mocks.write).not.toHaveBeenCalled();
  expect(result.current.pending).toBe(false);
});
it("blocks wrong-network writes before wallet interaction", async () => {
  mocks.account.chainId = 1;
  const { result } = renderHook(() => useGame(1n));
  await act(() => result.current.start());
  expect(mocks.write).not.toHaveBeenCalled();
  expect(result.current.progress.phase).toBe("error");
});
it("shows pending and confirmation, rejects repeated clicks, and handles a reverted transaction", async () => {
  let release: (value: string) => void = () => {};
  mocks.write.mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        release = resolve;
      }),
  );
  mocks.receipt.mockResolvedValue({ status: "reverted" });
  const { result } = renderHook(() => useGame(1n));
  let operation: Promise<unknown>;
  await act(async () => {
    operation = result.current.scan();
  });
  expect(result.current.pending).toBe(true);
  expect(result.current.progress.phase).toBe("wallet");
  await act(() => result.current.scan());
  expect(mocks.write).toHaveBeenCalledTimes(1);
  await act(async () => {
    release("0xabc");
    await operation;
  });
  expect(result.current.progress.phase).toBe("error");
  expect(result.current.pending).toBe(false);
});
it("discards decryption results when the wallet changes during authorization", async () => {
  let release: (value: Record<string, number>) => void = () => {};
  mocks.decrypt.mockImplementation(
    () =>
      new Promise<Record<string, number>>((resolve) => {
        release = resolve;
      }),
  );
  const { result } = renderHook(() => useGame(1n));
  let operation: Promise<unknown>;
  await act(async () => {
    operation = result.current.decrypt();
  });
  await waitFor(() =>
    expect(result.current.progress.phase).toBe("authorizing"),
  );
  mocks.account = {
    ...mocks.account,
    address: "0x3333333333333333333333333333333333333333",
  };
  await act(async () => {
    release({ "0x01": 24 });
    await operation;
  });
  expect(result.current.intel).toBeUndefined();
  expect(result.current.progress.phase).toBe("error");
});
it("reports private decryption denial and allows retry", async () => {
  mocks.decrypt.mockRejectedValue(new Error("ACL permission denied"));
  const { result } = renderHook(() => useGame(1n));
  await act(() => result.current.decrypt());
  expect(result.current.progress.label).toContain("Decryption denied");
  expect(result.current.pending).toBe(false);
  await act(() => result.current.decrypt());
  expect(mocks.decrypt).toHaveBeenCalledTimes(2);
});
