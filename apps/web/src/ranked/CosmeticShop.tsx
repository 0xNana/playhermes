import { useRef, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  erc20Abi,
  formatUnits,
  isAddressEqual,
  zeroAddress,
  type Hash,
} from "viem";
import {
  useAccount,
  usePublicClient,
  useReadContracts,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { getAccount } from "wagmi/actions";
import { hermesCosmeticShopAbi } from "@hermes/shared/cosmetic-shop-abi";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";
import {
  RANKED_CHAIN_ID,
  WEEKLY_STATUS,
  type Hex,
} from "@hermes/shared/ranked";
import { walletConfig } from "../providers";
import { liveries } from "./cosmetics";
import { RankedHeading } from "./RankedHeading";

const demoToken = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
const decimals = 6;
const amount = (value: bigint) => `${formatUnits(value, decimals)} demo USDC`;
const polling = { refetchInterval: 15_000 };
const weekNumber = (input: string) =>
  /^[1-9][0-9]{0,77}$/.test(input) && BigInt(input) < 1n << 256n
    ? BigInt(input)
    : undefined;

export function CosmeticShop({
  address,
  expectedRanked,
}: {
  address: Hex;
  expectedRanked?: Hex;
}) {
  const account = useAccount();
  const client = usePublicClient({ chainId: RANKED_CHAIN_ID });
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const [weekInput, setWeekInput] = useState("");
  const [requestedWeek, setRequestedWeek] = useState<bigint>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const locked = useRef(false);
  const wallet = account.address ?? zeroAddress;
  const ready = account.address && account.chainId === RANKED_CHAIN_ID;
  const shop = {
    address,
    abi: hermesCosmeticShopAbi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const token = {
    address: demoToken,
    abi: erc20Abi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const configuration = useReadContracts({
    contracts: [
      { ...shop, functionName: "demoToken" },
      { ...token, functionName: "decimals" },
      { ...shop, functionName: "cosmeticPrice" },
      { ...shop, functionName: "ranked" },
      { ...shop, functionName: "firstShopWeek" },
      { ...shop, functionName: "COSMETIC_COUNT" },
    ],
    allowFailure: false,
  });
  const [
    configuredToken,
    precision,
    price,
    rankedAddress,
    firstWeek,
    catalogSize,
  ] = configuration.data ?? [];
  const verified =
    configuredToken &&
    isAddressEqual(configuredToken, demoToken) &&
    precision === decimals &&
    price !== undefined &&
    price > 0n &&
    rankedAddress &&
    rankedAddress !== zeroAddress &&
    (!expectedRanked || isAddressEqual(rankedAddress, expectedRanked)) &&
    catalogSize === liveries.length - 1;
  const ranked = {
    address: rankedAddress,
    abi: hermesRankedAbi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const clock = useReadContracts({
    contracts: [{ ...ranked, functionName: "currentWeek" }],
    allowFailure: false,
    query: { ...polling, enabled: Boolean(verified) },
  });
  const currentWeek = clock.data?.[0];
  const week = requestedWeek ?? currentWeek;
  const validWeek =
    week !== undefined &&
    firstWeek !== undefined &&
    currentWeek !== undefined &&
    week >= firstWeek &&
    week <= currentWeek;
  const weeks = useReadContracts({
    contracts: [
      { ...ranked, functionName: "getWeek", args: [week ?? 0n] },
      { ...shop, functionName: "getPool", args: [week ?? 0n] },
    ],
    allowFailure: false,
    query: { ...polling, enabled: Boolean(verified && validWeek) },
  });
  const [board, pool] = weeks.data ?? [];
  const portfolio = useReadContracts({
    contracts: [
      { ...shop, functionName: "ownedCosmetics", args: [wallet] },
      { ...shop, functionName: "equippedCosmetic", args: [wallet] },
      { ...token, functionName: "balanceOf", args: [wallet] },
      { ...token, functionName: "allowance", args: [wallet, address] },
    ],
    allowFailure: false,
    query: { ...polling, enabled: Boolean(verified && ready) },
  });
  const [owned, equipped, balance, allowance] = portfolio.data ?? [];
  const award = useReadContracts({
    contracts: [
      { ...shop, functionName: "getPrize", args: [week ?? 0n, wallet] },
    ],
    allowFailure: false,
    query: {
      ...polling,
      enabled: Boolean(verified && validWeek && ready && pool?.allocated),
    },
  });
  const prize = award.data?.[0];
  const walletWrite = { account: wallet, chainId: RANKED_CHAIN_ID } as const;

  async function transact(action: () => Promise<Hash>, confirmed: string) {
    if (!client || !verified || !ready || locked.current) return;
    const current = getAccount(walletConfig);
    if (
      !current.address ||
      !isAddressEqual(current.address, wallet) ||
      current.chainId !== RANKED_CHAIN_ID
    ) {
      setFailure("Reconnect the same Sepolia wallet and retry.");
      return;
    }
    locked.current = true;
    setBusy(true);
    setFailure("");
    setNotice("Confirm the transaction in your wallet.");
    try {
      const hash = await action();
      setNotice("Waiting for two Sepolia confirmations…");
      let replaced = false;
      const receipt = await client.waitForTransactionReceipt({
        hash,
        confirmations: 2,
        onReplaced: ({ reason }) => {
          replaced = reason !== "repriced";
        },
      });
      if (replaced || receipt.status !== "success")
        throw new Error("Transaction did not settle");
      await Promise.allSettled([
        portfolio.refetch(),
        weeks.refetch(),
        clock.refetch(),
      ]);
      if (pool?.allocated) await award.refetch();
      const active = getAccount(walletConfig);
      setNotice(
        active.address &&
          isAddressEqual(active.address, wallet) &&
          active.chainId === RANKED_CHAIN_ID
          ? confirmed
          : "",
      );
    } catch {
      setNotice("");
      setFailure(
        "The wallet transaction did not confirm. Refresh and check Sepolia before retrying.",
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="ranked-lobby">
      <nav className="ranked-modes" aria-label="Ranked competition">
        <a href="/ranked">Human challenges</a>
        <a href="/ranked?week=latest">Weekly leaderboard</a>
        <a href="/ranked?shop" aria-current="page">
          Livery shop
        </a>
      </nav>
      <RankedHeading title="Livery shop">
        <p>
          Liveries change your aircraft’s paint. Ranked entry is free and
          equipment is standardized.
        </p>
        <ConnectButton />
      </RankedHeading>
      {account.address && !ready && (
        <button
          className="arcade-primary"
          onClick={() =>
            void switchChainAsync({ chainId: RANKED_CHAIN_ID }).catch(() =>
              setFailure("Switch to Sepolia in your wallet."),
            )
          }
        >
          Switch to Sepolia
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
      {failure && <p role="alert">{failure}</p>}
      {!verified ? (
        <p role="status">
          {configuration.isPending
            ? "Reading the Sepolia shop…"
            : "The configured Sepolia demo USDC shop could not be verified."}
        </p>
      ) : (
        <>
          <section className="ranked-panel">
            <h2>Aircraft liveries</h2>
            <p>
              {amount(price)} per livery. Each purchase sends{" "}
              {amount(price / 2n)} to the week open when it settles.
            </p>
            {ready && balance !== undefined && (
              <p>Wallet balance {amount(balance)}</p>
            )}
            {ready && portfolio.isError && (
              <p role="alert">
                The wallet’s shop balances could not be loaded.
              </p>
            )}
            <ul className="shop-liveries">
              {liveries.map(({ id, name, paint }) => {
                const available =
                  id === 0 || Boolean((owned ?? 0) & (1 << (id - 1)));
                const authorized =
                  allowance !== undefined && allowance >= price;
                const label =
                  equipped === id
                    ? "Equipped"
                    : available
                      ? "Equip"
                      : authorized
                        ? "Buy"
                        : "Approve";
                return (
                  <li key={id}>
                    <span
                      className="shop-swatch"
                      aria-hidden="true"
                      style={{
                        backgroundColor: `#${paint.toString(16).padStart(6, "0")}`,
                      }}
                    />
                    <strong>{name}</strong>
                    <small>
                      {equipped === id
                        ? "Equipped"
                        : available
                          ? id === 0
                            ? "Free"
                            : "Owned"
                          : amount(price)}
                    </small>
                    <button
                      disabled={
                        !ready ||
                        busy ||
                        owned === undefined ||
                        equipped === id ||
                        (!available && (balance ?? 0n) < price)
                      }
                      aria-label={`${label} ${name}`}
                      onClick={() => {
                        if (available) {
                          void transact(
                            () =>
                              writeContractAsync({
                                ...walletWrite,
                                ...shop,
                                functionName: "equipCosmetic",
                                args: [id],
                              }),
                            `${name} equipped.`,
                          );
                        } else if (authorized) {
                          void transact(
                            () =>
                              writeContractAsync({
                                ...walletWrite,
                                ...shop,
                                functionName: "buyCosmetic",
                                args: [id],
                              }),
                            `${name} purchased and equipped.`,
                          );
                        } else {
                          void transact(
                            () =>
                              writeContractAsync({
                                ...walletWrite,
                                ...token,
                                functionName: "approve",
                                args: [address, price],
                              }),
                            `${amount(price)} approved. Choose Buy to complete the purchase.`,
                          );
                        }
                      }}
                    >
                      {label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
          <section className="ranked-panel">
            <h2>Weekly prize pool</h2>
            <p>
              Verified podium shares are 50%, 30% and 20%. Unused amounts roll
              into the open week.
            </p>
            {currentWeek !== undefined && (
              <p>Current shop week {currentWeek.toString()}</p>
            )}
            <form
              className="shop-week-search"
              onSubmit={(event) => {
                event.preventDefault();
                const id = weekNumber(weekInput);
                if (
                  !id ||
                  firstWeek === undefined ||
                  currentWeek === undefined ||
                  id < firstWeek ||
                  id > currentWeek
                ) {
                  setFailure(
                    "Enter a shop week between the first available week and the current week.",
                  );
                  return;
                }
                setFailure("");
                setRequestedWeek(id);
              }}
            >
              <label htmlFor="shop-week">Shop week number</label>
              <input
                id="shop-week"
                value={weekInput}
                inputMode="numeric"
                onChange={(event) => setWeekInput(event.target.value)}
                maxLength={78}
              />
              <button type="submit">View week</button>
              <button
                type="button"
                onClick={() => {
                  setRequestedWeek(undefined);
                  setWeekInput("");
                  setFailure("");
                }}
              >
                Current week
              </button>
            </form>
            {(clock.isError || weeks.isError || award.isError) && (
              <p role="alert">Some weekly shop data could not be loaded.</p>
            )}
            {week !== undefined && board && pool && (
              <>
                <h3>Week {week.toString()}</h3>
                <dl className="ranked-deadlines">
                  <div>
                    <dt>
                      {week === currentWeek ? "Pool funding" : "Frozen pool"}
                    </dt>
                    <dd>{amount(pool.funded)}</dd>
                  </div>
                  {pool.allocated && (
                    <>
                      <div>
                        <dt>Reserved</dt>
                        <dd>{amount(pool.reserved)}</dd>
                      </div>
                      <div>
                        <dt>Claimed</dt>
                        <dd>{amount(pool.claimed)}</dd>
                      </div>
                      <div>
                        <dt>Rolled forward</dt>
                        <dd>
                          {amount(pool.rolledForward)}
                          {pool.rolloverWeek > 0n &&
                            ` to week ${pool.rolloverWeek}`}
                        </dd>
                      </div>
                    </>
                  )}
                </dl>
                {week === currentWeek ? (
                  <p>
                    Pool closes{" "}
                    {new Date(Number(board.entryDeadline) * 1_000)
                      .toISOString()
                      .replace("T", " ")
                      .slice(0, 16)}{" "}
                    UTC.
                  </p>
                ) : !pool.allocated ? (
                  board.status === WEEKLY_STATUS.finalized ? (
                    <button
                      disabled={!ready || busy}
                      onClick={() =>
                        void transact(
                          () =>
                            writeContractAsync({
                              ...walletWrite,
                              ...shop,
                              functionName: "allocateWeek",
                              args: [week],
                            }),
                          "Verified prizes allocated.",
                        )
                      }
                    >
                      Allocate verified prizes
                    </button>
                  ) : (
                    <p>
                      Waiting for proof-verified standings.
                      {expectedRanked && (
                        <>
                          {" "}
                          <a href={`/ranked?week=${week}`}>
                            Open week {week.toString()} leaderboard
                          </a>
                        </>
                      )}
                    </p>
                  )
                ) : (
                  prize && (
                    <p>
                      {prize.amount === 0n
                        ? "This wallet has no prize for this week."
                        : prize.claimed
                          ? `${amount(prize.amount)} claimed.`
                          : `${amount(prize.amount)} available to claim.`}
                    </p>
                  )
                )}
                {prize && prize.amount > 0n && !prize.claimed && (
                  <button
                    disabled={!ready || busy}
                    onClick={() =>
                      void transact(
                        () =>
                          writeContractAsync({
                            ...walletWrite,
                            ...shop,
                            functionName: "claimPrize",
                            args: [week],
                          }),
                        "Weekly prize claimed.",
                      )
                    }
                  >
                    Claim prize
                  </button>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
