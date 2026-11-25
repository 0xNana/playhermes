import { useConnectModal } from "@rainbow-me/rainbowkit";
import { ArrowDown, RotateCcw, ShoppingBag, X } from "lucide-react";
import { lazy, Suspense, useRef, useState } from "react";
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
import cosmeticPrices from "@hermes/shared/cosmetic-prices";
import { hermesCosmeticShopAbi } from "@hermes/shared/cosmetic-shop-abi";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";
import {
  RANKED_CHAIN_ID,
  WEEKLY_STATUS,
  type Hex,
} from "@hermes/shared/ranked";
import { walletConfig } from "../providers";
import {
  cosmetics,
  partName,
  slots,
  stockBuild,
  stockPaint,
  type AircraftBuild,
} from "./cosmetics";

const HangarPreview = lazy(() => import("./HangarPreview"));

const demoToken = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
const decimals = 6;
const partPrices = cosmeticPrices.map(BigInt);
const amount = (value: bigint) => `${formatUnits(value, decimals)} USDC`;
const polling = { refetchInterval: 15_000 };
const weekNumber = (input: string) =>
  /^[1-9][0-9]{0,77}$/.test(input) && BigInt(input) < 1n << 256n
    ? BigInt(input)
    : undefined;

export function CosmeticShop({
  address,
  expectedRanked,
}: {
  address?: Hex;
  expectedRanked?: Hex;
}) {
  const account = useAccount();
  const { openConnectModal } = useConnectModal();
  const client = usePublicClient({ chainId: RANKED_CHAIN_ID });
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const [slot, setSlot] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState<number>();
  const [previewParts, setPreviewParts] = useState<
    Partial<Record<number, number>>
  >({});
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
      { ...shop, functionName: "getCosmeticPrices" },
      { ...shop, functionName: "ranked" },
      { ...shop, functionName: "firstShopWeek" },
      { ...shop, functionName: "COSMETIC_COUNT" },
      { ...shop, functionName: "getAircraftBuild", args: [zeroAddress] },
    ],
    allowFailure: false,
    query: { enabled: Boolean(address) },
  });
  const [
    configuredToken,
    precision,
    prices,
    rankedAddress,
    firstWeek,
    catalogSize,
    buildSupport,
  ] = configuration.data ?? [];
  const verified =
    address &&
    configuredToken &&
    isAddressEqual(configuredToken, demoToken) &&
    precision === decimals &&
    prices?.every((price, index) => price === partPrices[index]) &&
    rankedAddress &&
    rankedAddress !== zeroAddress &&
    (!expectedRanked || isAddressEqual(rankedAddress, expectedRanked)) &&
    catalogSize === cosmetics.length &&
    buildSupport !== undefined;
  const verifiedShop = verified && address ? { ...shop, address } : undefined;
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
      { ...shop, functionName: "getAircraftBuild", args: [wallet] },
      { ...token, functionName: "balanceOf", args: [wallet] },
      {
        ...token,
        functionName: "allowance",
        args: [wallet, address ?? zeroAddress],
      },
    ],
    allowFailure: false,
    query: { ...polling, enabled: Boolean(verified && ready) },
  });
  const [owned, savedBuild, balance, allowance] = portfolio.data ?? [];
  const build = savedBuild ?? stockBuild;
  const preview: AircraftBuild = [
    previewParts[0] ?? build[0],
    previewParts[1] ?? build[1],
    previewParts[2] ?? build[2],
    previewParts[3] ?? build[3],
  ];
  const id = preview[slot];
  const name = partName(id, slot);
  const hasPreviewChanges = preview.some(
    (part, index) => part !== build[index],
  );
  const ownedItem = id === 0 || Boolean((owned ?? 0) & (1 << (id - 1)));
  const installed = build[slot] === id;
  const action = installed ? "Equipped" : "Equip";
  const cart = cosmetics.filter(
    (part) =>
      preview[part.slot] === part.id && !((owned ?? 0) & (1 << (part.id - 1))),
  );
  const total = cart.reduce((sum, part) => sum + partPrices[part.id - 1], 0n);
  const approved = allowance === total;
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

  function isActiveWallet() {
    const current = getAccount(walletConfig);
    return Boolean(
      current.address &&
      isAddressEqual(current.address, wallet) &&
      current.chainId === RANKED_CHAIN_ID,
    );
  }

  async function transact(
    action: (confirm: (hash: Hash) => Promise<void>) => Promise<Hash>,
    confirmed: string,
  ) {
    if (!client || !verified || !ready || locked.current) return;
    if (!isActiveWallet()) {
      setFailure("Reconnect the same Sepolia wallet and retry.");
      return;
    }
    const publicClient = client;
    async function confirm(hash: Hash) {
      setNotice("Waiting for two Sepolia confirmations…");
      let replaced = false;
      const receipt = await publicClient.waitForTransactionReceipt({
        hash,
        confirmations: 2,
        onReplaced: ({ reason }) => {
          replaced = reason !== "repriced";
        },
      });
      if (replaced || receipt.status !== "success")
        throw new Error("Transaction did not settle");
    }

    locked.current = true;
    setBusy(true);
    setFailure("");
    setNotice("Confirm the transaction in your wallet.");
    try {
      await confirm(await action(confirm));
      await Promise.allSettled([
        portfolio.refetch(),
        weeks.refetch(),
        clock.refetch(),
      ]);
      if (pool?.allocated) await award.refetch();
      setNotice(isActiveWallet() ? confirmed : "");
    } catch {
      setNotice("");
      setFailure(
        "The wallet transaction did not confirm. Review the cart and try again.",
      );
      await portfolio.refetch();
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="ranked-lobby hangar-shop">
      <header className="hangar-heading">
        <div>
          <h1>Aircraft hangar</h1>
          <p>Fit out your aircraft for Pilot Duel and Weekly Challenge.</p>
        </div>
        <a className="arcade-secondary hangar-cart-link" href="#hangar-cart">
          <ShoppingBag size={17} aria-hidden="true" />
          <span>{cart.length ? "Go to checkout" : "Build cart"}</span>
          {cart.length > 0 && <strong>{amount(total)}</strong>}
          <ArrowDown size={14} aria-hidden="true" />
        </a>
      </header>
      {!verified && (
        <p role="status">
          {!address
            ? "Purchases are currently offline. You can still preview every part."
            : configuration.isPending
              ? "Checking the Sepolia shop…"
              : "The configured Sepolia USDC shop could not be verified."}
        </p>
      )}
      <div className="hangar-layout">
        <section
          className="ranked-panel hangar-workbench"
          aria-labelledby="hangar-build"
        >
          <div className="hangar-bay-header">
            <h2 id="hangar-build">Your aircraft</h2>
            {hasPreviewChanges && (
              <button
                className="arcade-secondary"
                disabled={busy}
                onClick={() => {
                  setPreviewParts({});
                  setSlot(0);
                }}
              >
                <RotateCcw size={15} aria-hidden="true" /> Reset preview
              </button>
            )}
          </div>
          <Suspense fallback={<p>Loading aircraft preview…</p>}>
            <HangarPreview
              build={preview}
              name={name}
              paintName={partName(preview[0], 0)}
            />
          </Suspense>
          <dl className="hangar-build" aria-label="Aircraft build preview">
            {slots.map((category, index) => (
              <div key={category.name}>
                <dt>{category.name}</dt>
                <dd>
                  {partName(preview[index], index)}
                  {preview[index] !== build[index] && <small>Preview</small>}
                </dd>
              </div>
            ))}
          </dl>
          <div className="hangar-checkout">
            <div>
              <h3>{name}</h3>
              <p>
                {installed ? "Equipped" : "Previewing"} · {slots[slot].name}
                {id === 0
                  ? " · Stock"
                  : ownedItem
                    ? " · Owned"
                    : ` · ${amount(partPrices[id - 1])}`}
              </p>
            </div>
            {verifiedShop && ownedItem && (
              <button
                className="arcade-primary"
                disabled={!ready || busy || owned === undefined || installed}
                aria-label={`${action} ${name}`}
                onClick={() => {
                  if (id === 0) {
                    void transact(
                      () =>
                        writeContractAsync({
                          ...walletWrite,
                          ...verifiedShop,
                          functionName: "resetCosmeticSlot",
                          args: [slot],
                        }),
                      `${name} equipped.`,
                    );
                  } else {
                    void transact(
                      () =>
                        writeContractAsync({
                          ...walletWrite,
                          ...verifiedShop,
                          functionName: "equipCosmetic",
                          args: [id],
                        }),
                      `${name} equipped.`,
                    );
                  }
                }}
              >
                {action}
              </button>
            )}
          </div>
        </section>
        <section
          className="ranked-panel hangar-catalog"
          aria-labelledby="hangar-catalog"
        >
          <h2 id="hangar-catalog">Parts catalog</h2>
          <div
            className="hangar-filters"
            role="group"
            aria-label="Filter parts"
          >
            <button
              type="button"
              aria-pressed={categoryFilter === undefined}
              onClick={() => setCategoryFilter(undefined)}
            >
              All
            </button>
            {slots.map((category, index) => (
              <button
                type="button"
                key={category.name}
                aria-pressed={categoryFilter === index}
                onClick={() => setCategoryFilter(index)}
              >
                {category.name}
              </button>
            ))}
          </div>
          {slots.map(
            (category, index) =>
              (categoryFilter === undefined || categoryFilter === index) && (
                <div className="hangar-category" key={category.name}>
                  <h3>{category.name}</h3>
                  <ul className="shop-liveries">
                    {[
                      {
                        id: 0,
                        name: category.standard,
                        color: index === 0 ? stockPaint : undefined,
                      },
                      ...cosmetics.filter((part) => part.slot === index),
                    ].map((part) => (
                      <li key={part.id}>
                        <button
                          type="button"
                          aria-pressed={preview[index] === part.id}
                          onClick={() => {
                            setSlot(index);
                            setPreviewParts((previous) => ({
                              ...previous,
                              [index]: part.id,
                            }));
                          }}
                        >
                          {"color" in part && part.color !== undefined && (
                            <span
                              className="shop-swatch"
                              aria-hidden="true"
                              style={{
                                backgroundColor: `#${part.color.toString(16).padStart(6, "0")}`,
                              }}
                            />
                          )}
                          <strong>{part.name}</strong>
                          <small>
                            {build[index] === part.id
                              ? "Equipped"
                              : part.id === 0
                                ? "Stock"
                                : (owned ?? 0) & (1 << (part.id - 1))
                                  ? "Owned"
                                  : amount(partPrices[part.id - 1])}
                          </small>
                          {cart.some((entry) => entry.id === part.id) && (
                            <span
                              className="hangar-part-in-cart"
                              aria-label="In cart"
                            >
                              <ShoppingBag size={13} aria-hidden="true" />
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ),
          )}
          {cart.length > 0 && (
            <a
              className="arcade-secondary hangar-catalog-cart"
              href="#hangar-cart"
            >
              View build cart · {amount(total)}
            </a>
          )}
        </section>
        <section
          className="ranked-panel hangar-cart"
          aria-labelledby="hangar-cart"
        >
          <h2 id="hangar-cart" tabIndex={-1}>
            Build cart
          </h2>
          {cart.length ? (
            <ul>
              {cart.map((part) => (
                <li key={part.id}>
                  <span>
                    <strong>{part.name}</strong>
                    <small>{slots[part.slot].name}</small>
                  </span>
                  <span>{amount(partPrices[part.id - 1])}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${part.name}`}
                    disabled={busy}
                    onClick={() =>
                      setPreviewParts((previous) => ({
                        ...previous,
                        [part.slot]: undefined,
                      }))
                    }
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>Select an unowned part to add it to your cart.</p>
          )}
          <p className="hangar-cart-total" aria-live="polite">
            Total <strong>{amount(total)}</strong>
          </p>
          {notice && (
            <p className="hangar-transaction-status" role="status">
              {notice}
            </p>
          )}
          {failure && <p role="alert">{failure}</p>}
          {verified &&
            ready &&
            cart.length > 0 &&
            owned === undefined &&
            (portfolio.isError ? (
              <>
                <p role="alert">
                  Couldn’t read your wallet balance or USDC approval.
                </p>
                <button
                  type="button"
                  className="arcade-secondary"
                  onClick={() => void portfolio.refetch()}
                >
                  Retry wallet check
                </button>
              </>
            ) : (
              <p role="status">Checking your Sepolia wallet…</p>
            ))}
          {verified && ready && balance !== undefined && (
            <p>Wallet balance {amount(balance)}</p>
          )}
          {verifiedShop && cart.length > 0 && !account.address && (
            <>
              <p>Connect a wallet to buy and equip parts.</p>
              <button
                type="button"
                className="arcade-primary hangar-buy"
                onClick={openConnectModal}
                disabled={!openConnectModal}
              >
                Connect wallet to checkout
              </button>
            </>
          )}
          {verifiedShop && cart.length > 0 && account.address && !ready && (
            <button
              type="button"
              className="arcade-primary hangar-buy"
              onClick={() =>
                void switchChainAsync({ chainId: RANKED_CHAIN_ID }).catch(() =>
                  setFailure("Switch to Sepolia in your wallet."),
                )
              }
            >
              Switch to Sepolia
            </button>
          )}
          {verifiedShop && cart.length > 0 && ready && (
            <>
              {balance !== undefined && balance < total ? (
                <p>
                  Add {amount(total - balance)} on Sepolia to finish checkout.
                </p>
              ) : (
                owned !== undefined && (
                  <p>
                    {approved
                      ? "Confirm payment in your wallet."
                      : "Your wallet will ask you to approve USDC, then confirm payment."}
                  </p>
                )
              )}
              <button
                className="arcade-primary hangar-buy"
                disabled={
                  !ready ||
                  busy ||
                  owned === undefined ||
                  balance === undefined ||
                  balance < total ||
                  allowance === undefined
                }
                onClick={() => {
                  void transact(async (confirm) => {
                    if (!approved) {
                      setNotice("Confirm the USDC approval in your wallet.");
                      const approval = await writeContractAsync({
                        ...walletWrite,
                        ...token,
                        functionName: "approve",
                        args: [verifiedShop.address, total],
                      });
                      await confirm(approval);
                      if (!isActiveWallet()) throw new Error("Wallet changed");
                    }
                    setNotice("Confirm payment in your wallet.");
                    return writeContractAsync({
                      ...walletWrite,
                      ...verifiedShop,
                      functionName: "buyCosmetics",
                      args: [cart.map((part) => part.id), total],
                    });
                  }, "Build purchased. New parts are equipped.");
                }}
              >
                {busy ? "Waiting for wallet…" : `Pay ${amount(total)}`}
              </button>
            </>
          )}
        </section>
      </div>
      {verifiedShop && (
        <details className="ranked-panel hangar-pool">
          <summary>Weekly prize pool</summary>
          <p>Half of each purchase funds the week open when it settles.</p>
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
                            ...verifiedShop,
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
                          ...verifiedShop,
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
        </details>
      )}
    </div>
  );
}
