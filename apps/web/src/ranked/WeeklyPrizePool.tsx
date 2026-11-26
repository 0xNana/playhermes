import { useState } from "react";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { useAccount, useReadContracts, useWriteContract } from "wagmi";
import { zeroAddress, zeroHash } from "viem";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";
import {
  RANKED_CHAIN_ID,
  WEEKLY_STATUS,
  type Hex,
} from "@hermes/shared/ranked";
import { polling, useShopDeployment } from "./useShopDeployment";
import { useShopTransaction } from "./useShopTransaction";

const weekNumber = (input: string) =>
  /^[1-9][0-9]{0,77}$/.test(input) && BigInt(input) < 1n << 256n
    ? BigInt(input)
    : undefined;

export function WeeklyPrizePool({
  address,
  rankedAddress: expectedRanked,
  currentWeek,
  confidential,
}: {
  address: Hex;
  rankedAddress: Hex;
  currentWeek?: bigint;
  confidential: boolean;
}) {
  const account = useAccount();
  const wallet = account.address ?? zeroAddress;
  const ready = account.address && account.chainId === RANKED_CHAIN_ID;
  const sdk = useZamaSDK();
  const { writeContractAsync } = useWriteContract();
  const [weekInput, setWeekInput] = useState("");
  const [requestedWeek, setRequestedWeek] = useState<bigint>();
  const {
    amount,
    shop,
    confidentialShop,
    verified,
    verifiedShop,
    rankedAddress,
    configuration,
  } = useShopDeployment(address, expectedRanked, confidential);
  const ranked = {
    address: rankedAddress,
    abi: hermesRankedAbi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const clock = useReadContracts({
    contracts: [{ ...shop, functionName: "firstShopWeek" }],
    allowFailure: false,
    query: { enabled: Boolean(verified) },
  });
  const firstWeek = clock.data?.[0];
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
  const prizePayment = useReadContracts({
    contracts: [
      {
        ...confidentialShop,
        functionName: "getPrizeProof",
        args: [week ?? 0n, wallet],
      },
    ],
    allowFailure: false,
    query: {
      ...polling,
      enabled: Boolean(
        confidential && ready && prize && !prize.claimed && prize.amount > 0n,
      ),
    },
  });
  const prizeProof = prizePayment.data?.[0];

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
        weeks.refetch(),
        ...(pool?.allocated && ready ? [award.refetch()] : []),
        ...(confidential && ready && prize?.amount && !prize.claimed
          ? [prizePayment.refetch()]
          : []),
      ]),
    "The prize transaction did not confirm. Try again.",
  );

  function verifyPrize(weekId: bigint, handle: Hex) {
    void transact(async () => {
      const proof = await sdk.decryption.decryptPublicValues([handle]);
      if (!isActiveWallet()) throw new Error("Wallet changed");
      return writeContractAsync({
        ...walletWrite,
        ...confidentialShop,
        address,
        functionName: "verifyPrize",
        args: [
          weekId,
          wallet,
          proof.abiEncodedClearValues,
          proof.decryptionProof,
        ],
      });
    }, "Prize transfer verification confirmed.");
  }

  return (
    <section
      id="weekly-prize-pool"
      className="ranked-panel"
      aria-labelledby="weekly-prize-pool-title"
    >
      <h2 id="weekly-prize-pool-title">Weekly prize pool</h2>
      {configuration.isError || (!verifiedShop && configuration.data) ? (
        <p role="alert">The Sepolia prize pool couldn’t be verified.</p>
      ) : !verifiedShop ? (
        <p role="status">Loading prize pool…</p>
      ) : (
        <>
          <p>Half of each purchase funds the week open when it settles.</p>
          <p>
            Verified podium shares are 50%, 30% and 20%. Unused amounts roll
            into the open week.
          </p>
          <form
            className="weekly-pool-search"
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
                  "Enter a week between the first available week and the current week.",
                );
                return;
              }
              setFailure("");
              setNotice("");
              setRequestedWeek(id);
            }}
          >
            <label htmlFor="prize-week">Prize pool week</label>
            <input
              id="prize-week"
              value={weekInput}
              inputMode="numeric"
              onChange={(event) => setWeekInput(event.target.value)}
              maxLength={78}
            />
            <button type="submit" disabled={busy || !firstWeek || !currentWeek}>
              View week
            </button>
            <button
              type="button"
              disabled={busy || requestedWeek === undefined}
              onClick={() => {
                setRequestedWeek(undefined);
                setWeekInput("");
                setFailure("");
                setNotice("");
              }}
            >
              Current week
            </button>
          </form>
          {(clock.isError ||
            weeks.isError ||
            award.isError ||
            prizePayment.isError) && (
            <p role="alert">Couldn’t load the weekly prize pool.</p>
          )}
          {validWeek && weeks.isPending && (
            <p role="status">Loading pool balance…</p>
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
                    Waiting for proof-verified standings.{" "}
                    <a href={`/leaderboard?mode=weekly-results&week=${week}`}>
                      Open week {week.toString()} results
                    </a>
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
              {week !== currentWeek && pool.allocated && !ready && (
                <p>Connect a Sepolia wallet to check for a prize.</p>
              )}
              {prize && prize.amount > 0n && !prize.claimed && (
                <button
                  disabled={
                    !ready || busy || (confidential && prizeProof === undefined)
                  }
                  onClick={() => {
                    if (confidential && prizeProof && prizeProof !== zeroHash) {
                      verifyPrize(week, prizeProof);
                      return;
                    }
                    void transact(
                      () =>
                        writeContractAsync({
                          ...walletWrite,
                          ...verifiedShop,
                          functionName: "claimPrize",
                          args: [week],
                        }),
                      confidential
                        ? "Prize sent. Verify the transfer to finish."
                        : "Weekly prize claimed.",
                    );
                  }}
                >
                  {confidential && prizeProof && prizeProof !== zeroHash
                    ? "Verify prize transfer"
                    : "Claim prize"}
                </button>
              )}
            </>
          )}

          {notice && <p role="status">{notice}</p>}
          {failure && <p role="alert">{failure}</p>}
        </>
      )}
    </section>
  );
}
