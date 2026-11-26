import { useConnectModal } from "@rainbow-me/rainbowkit";
import { ArrowDown, RotateCcw, ShoppingBag, X } from "lucide-react";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { lazy, Suspense, useState } from "react";
import {
  encodeAbiParameters,
  isAddressEqual,
  parseEventLogs,
  zeroAddress,
  zeroHash,
} from "viem";
import {
  useAccount,
  useReadContracts,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { hermesConfidentialShopAbi } from "@hermes/shared/confidential-shop-abi";
import { duelStakeTokenAbi } from "@hermes/shared/duel-stake-token-abi";
import { RANKED_CHAIN_ID, type Hex } from "@hermes/shared/ranked";
import {
  cosmetics,
  partName,
  slots,
  stockBuild,
  stockPaint,
  type AircraftBuild,
} from "./cosmetics";

import {
  confidentialToken,
  partPrices,
  polling,
  useShopDeployment,
} from "./useShopDeployment";
import { useShopTransaction } from "./useShopTransaction";

const HangarPreview = lazy(() => import("./HangarPreview"));

export function CosmeticShop({
  address,
  expectedRanked,
  confidential = false,
}: {
  address?: Hex;
  expectedRanked?: Hex;
  confidential?: boolean;
}) {
  const account = useAccount();
  const { openConnectModal } = useConnectModal();
  const sdk = useZamaSDK();
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const [slot, setSlot] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState<number>();
  const [previewParts, setPreviewParts] = useState<
    Partial<Record<number, number>>
  >({});
  const wallet = account.address ?? zeroAddress;
  const ready = account.address && account.chainId === RANKED_CHAIN_ID;
  const {
    amount,
    shop,
    token,
    confidentialShop,
    verified,
    verifiedShop,
    configuration,
    currency,
  } = useShopDeployment(address, expectedRanked, confidential);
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
    query: {
      ...polling,
      enabled: Boolean(verified && ready && !confidential),
    },
  });
  const confidentialPortfolio = useReadContracts({
    contracts: [
      { ...confidentialShop, functionName: "ownedCosmetics", args: [wallet] },
      { ...confidentialShop, functionName: "getAircraftBuild", args: [wallet] },
      { ...confidentialShop, functionName: "getCheckout", args: [wallet] },
    ],
    allowFailure: false,
    query: { ...polling, enabled: Boolean(verified && ready && confidential) },
  });
  const [legacyOwned, legacyBuild, balance, allowance] = portfolio.data ?? [];
  const [confidentialOwned, confidentialBuild, checkout] =
    confidentialPortfolio.data ?? [];
  const owned = confidential ? confidentialOwned : legacyOwned;
  const savedBuild = confidential ? confidentialBuild : legacyBuild;
  const [pendingTotal, paymentProof, refundProof] = checkout ?? [
    0n,
    zeroHash,
    zeroHash,
  ];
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
  const {
    walletWrite,
    isActiveWallet,
    transact,
    busy,
    notice,
    failure,
    setFailure,
    setNotice,
  } = useShopTransaction(
    Boolean(verified),
    () =>
      Promise.allSettled([
        confidential ? confidentialPortfolio.refetch() : portfolio.refetch(),
      ]),
    "The wallet transaction did not confirm. Review the cart and try again.",
  );

  function payConfidential() {
    if (!address) return;
    void transact(async () => {
      const input = await sdk.encrypt({
        values: [{ value: total, type: "euint64" }],
        contractAddress: confidentialToken,
        userAddress: wallet,
      });
      if (!isActiveWallet()) throw new Error("Wallet changed");
      return writeContractAsync({
        ...walletWrite,
        address: confidentialToken,
        abi: duelStakeTokenAbi,
        functionName: "confidentialTransferAndCall",
        args: [
          address,
          input.encryptedValues[0],
          input.inputProof,
          encodeAbiParameters(
            [{ type: "uint8[]" }],
            [cart.map((part) => part.id)],
          ),
        ],
      });
    }, "Payment confirmed. Verify checkout to equip your parts.");
  }

  function verifyConfidential(
    kind: "verifyCheckout" | "verifyRefund",
    handle: Hex,
  ) {
    if (!address) return;
    void transact(
      async () => {
        const proof = await sdk.decryption.decryptPublicValues([handle]);
        if (!isActiveWallet()) throw new Error("Wallet changed");
        const values = [
          wallet,
          proof.abiEncodedClearValues,
          proof.decryptionProof,
        ] as const;
        const target = { ...walletWrite, ...confidentialShop, address };
        return writeContractAsync({
          ...target,
          functionName: kind,
          args: values,
        });
      },
      (receipt) => {
        if (kind !== "verifyCheckout")
          return "Transfer verification confirmed.";
        const checked = parseEventLogs({
          abi: hermesConfidentialShopAbi,
          eventName: "CheckoutChecked",
          logs: receipt.logs.filter((log) =>
            isAddressEqual(log.address, address),
          ),
        }).find((event) => isAddressEqual(event.args.buyer, wallet));
        if (checked?.args.result === 1)
          return "Build purchased. New parts are equipped.";
        if (checked?.args.result === 2)
          return "The cart couldn’t settle. Claim your refund below.";
        if (checked?.args.result === 0)
          return "No cUSDC arrived. Fund your wallet with testnet cUSDC before retrying.";
        return "Checkout verification confirmed. Check the updated status below.";
      },
    );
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
              : `The configured Sepolia ${currency} shop could not be verified.`}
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
            (cart.length > 0 || confidential) &&
            owned === undefined &&
            ((confidential ? confidentialPortfolio : portfolio).isError ? (
              <>
                <p role="alert">
                  {confidential
                    ? "Couldn’t read your owned parts or cUSDC checkout."
                    : "Couldn’t read your wallet balance or USDC approval."}
                </p>
                <button
                  type="button"
                  className="arcade-secondary"
                  onClick={() =>
                    void (
                      confidential ? confidentialPortfolio : portfolio
                    ).refetch()
                  }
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
          {verifiedShop && !confidential && cart.length > 0 && ready && (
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
          {verifiedShop &&
            confidential &&
            ready &&
            checkout &&
            (pendingTotal > 0n ? (
              <>
                <p>Pending checkout · {amount(pendingTotal)}</p>
                {paymentProof !== zeroHash ? (
                  <button
                    className="arcade-primary"
                    disabled={busy}
                    onClick={() =>
                      verifyConfidential("verifyCheckout", paymentProof)
                    }
                  >
                    Verify checkout
                  </button>
                ) : refundProof !== zeroHash ? (
                  <button
                    className="arcade-primary"
                    disabled={busy}
                    onClick={() =>
                      verifyConfidential("verifyRefund", refundProof)
                    }
                  >
                    Verify refund
                  </button>
                ) : (
                  <>
                    <p>
                      This payment couldn’t complete the cart. Claim the tokens
                      that arrived.
                    </p>
                    <button
                      className="arcade-primary"
                      disabled={busy}
                      onClick={() =>
                        void transact(
                          () =>
                            writeContractAsync({
                              ...walletWrite,
                              ...confidentialShop,
                              address: verifiedShop.address,
                              functionName: "claimRefund",
                            }),
                          "Refund submitted. Verify the transfer to close checkout.",
                        )
                      }
                    >
                      Claim refund
                    </button>
                  </>
                )}
              </>
            ) : (
              cart.length > 0 && (
                <>
                  <p>
                    Pay with Sepolia cUSDC, then verify the payment to equip
                    your parts.{" "}
                    <a href="https://playground.chriswilder.xyz/">
                      Get testnet cUSDC
                    </a>
                  </p>
                  <button
                    className="arcade-primary hangar-buy"
                    disabled={busy || owned === undefined}
                    onClick={payConfidential}
                  >
                    {busy ? "Waiting for wallet…" : `Pay ${amount(total)}`}
                  </button>
                </>
              )
            ))}
        </section>
      </div>
    </div>
  );
}
