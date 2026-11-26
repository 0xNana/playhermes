import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAccount, usePublicClient, useReadContract } from "wagmi";
import type { Hex } from "viem";
import { shortAddress } from "@hermes/shared";
import { hermesRankedAbi } from "@hermes/shared/ranked-abi";
import {
  RANKED_API_PATH,
  RANKED_CHAIN_ID,
  WEEKLY_CAPACITY,
  type RankedStatus,
  type RankedWeeklyRoster,
} from "@hermes/shared/ranked";
import { readDuelStandings } from "./leaderboard-data";
import { WeeklyBoard } from "./WeeklyBoard";
import { WeeklyNavigation } from "./WeeklyNavigation";

const pageSize = 8;
const refreshEvery = 60_000;

function Pilot({ address, wallet }: { address: Hex; wallet?: Hex }) {
  return (
    <span className="leaderboard-pilot">
      <a
        href={`https://sepolia.etherscan.io/address/${address}`}
        title={address}
      >
        {shortAddress(address)}
      </a>
      {wallet?.toLowerCase() === address.toLowerCase() && <small>You</small>}
    </span>
  );
}

export function Leaderboard({
  ranked,
  staked,
}: {
  ranked: Hex | null;
  staked: Hex | null;
}) {
  const mode = new URLSearchParams(location.search).get("mode");
  const duel = mode === "duel";
  return (
    <div className="ranked-lobby">
      <h1 className="sr-only">Leaderboard</h1>
      <nav className="ranked-modes" aria-label="Leaderboard boards">
        <a
          href="/leaderboard?mode=duel"
          aria-current={duel ? "page" : undefined}
        >
          Duel
        </a>
        <a href="/leaderboard" aria-current={duel ? undefined : "page"}>
          Weekly
        </a>
      </nav>
      {duel ? (
        <DuelStandings ranked={ranked} staked={staked} />
      ) : ranked && mode === "weekly-results" ? (
        <WeeklyResults address={ranked} />
      ) : ranked ? (
        <WeeklyStandings />
      ) : (
        <p role="status">
          Weekly standings are unavailable on this deployment.
        </p>
      )}
    </div>
  );
}

function DuelStandings({
  ranked,
  staked,
}: {
  ranked: Hex | null;
  staked: Hex | null;
}) {
  const rpc = usePublicClient({ chainId: RANKED_CHAIN_ID });
  const { address: wallet } = useAccount();
  const [page, setPage] = useState(0);
  const sources = [ranked, staked].filter((address) => address !== null);
  const ready = sources.length > 0;
  const standings = useQuery({
    queryKey: ["duel-standings", ...sources],
    queryFn: ({ signal }) => readDuelStandings(rpc!, sources, signal),
    enabled: ready && !!rpc,
    staleTime: refreshEvery,
    refetchInterval: refreshEvery,
  });
  const rows = standings.data ?? [];
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const activePage = Math.min(page, pages - 1);
  let place = 0;
  const rankedRows = rows.map((row, index) => {
    if (
      index === 0 ||
      row.wins !== rows[index - 1].wins ||
      row.draws !== rows[index - 1].draws
    ) {
      place = index + 1;
    }
    return {
      ...row,
      place: row.wins + row.losses + row.draws > 0 ? place : undefined,
    };
  });

  return (
    <section
      className="ranked-panel leaderboard-board"
      aria-labelledby="duel-standings"
    >
      <h2 id="duel-standings">Duel standings</h2>
      <p>
        Verified wins rank first, with draws breaking ties. Flights count
        submitted duel scores.
      </p>
      {!ready || !rpc ? (
        <p role="status">Duel standings are unavailable on this deployment.</p>
      ) : standings.isError ? (
        <>
          <p role="alert">Couldn’t load duel standings from Sepolia.</p>
          <button onClick={() => void standings.refetch()}>Retry</button>
        </>
      ) : standings.isPending ? (
        <p role="status">Loading duel standings…</p>
      ) : rows.length === 0 ? (
        <p>No scored duels yet.</p>
      ) : (
        <>
          <table className="leaderboard-table" aria-labelledby="duel-standings">
            <thead>
              <tr>
                <th scope="col" aria-label="Place">
                  #
                </th>
                <th scope="col">Pilot</th>
                <th scope="col" aria-label="Wins">
                  W
                </th>
                <th scope="col" aria-label="Losses">
                  L
                </th>
                <th scope="col" aria-label="Draws">
                  D
                </th>
                <th scope="col">Flights</th>
              </tr>
            </thead>
            <tbody>
              {rankedRows
                .slice(activePage * pageSize, (activePage + 1) * pageSize)
                .map((row) => (
                  <tr key={row.address}>
                    <td>{row.place ?? "–"}</td>
                    <th scope="row">
                      <Pilot address={row.address} wallet={wallet} />
                    </th>
                    <td>{row.wins}</td>
                    <td>{row.losses}</td>
                    <td>{row.draws}</td>
                    <td>{row.flights}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {pages > 1 && (
            <nav
              className="ranked-pagination"
              aria-label="Duel standings pages"
            >
              <button
                disabled={activePage === 0}
                onClick={() => setPage(activePage - 1)}
              >
                Previous
              </button>
              <span role="status">
                Page {activePage + 1} of {pages}
              </span>
              <button
                disabled={activePage + 1 === pages}
                onClick={() => setPage(activePage + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

function WeeklyStandings() {
  const { address: wallet } = useAccount();
  const scores = useQuery({
    queryKey: ["weekly-roster"],
    async queryFn({ signal }): Promise<RankedWeeklyRoster> {
      const response = await fetch(RANKED_API_PATH + "/weekly-roster", {
        credentials: "omit",
        signal,
      });
      if (!response.ok) throw new Error("Weekly roster unavailable");
      return response.json();
    },
    staleTime: refreshEvery,
    refetchInterval: refreshEvery,
  });
  const roster = scores.data;
  const deadline = (seconds: number) =>
    new Date(seconds * 1000).toLocaleString(undefined, {
      timeZoneName: "short",
    });

  return (
    <section
      className="ranked-panel leaderboard-board"
      aria-labelledby="weekly-pilots"
    >
      <h2 id="weekly-pilots">Scored pilots</h2>
      <a className="arcade-secondary" href="/leaderboard?mode=weekly-results">
        Verified podiums
      </a>
      {scores.isError ? (
        <>
          <p role="alert">Couldn’t load the weekly roster.</p>
          <button onClick={() => void scores.refetch()}>Retry</button>
        </>
      ) : !roster ? (
        <p role="status">Loading scored pilots…</p>
      ) : (
        <>
          <dl className="ranked-deadlines">
            <div>
              <dt>Week</dt>
              <dd>{roster.weekId}</dd>
            </div>
            <div>
              <dt>Pilots entered</dt>
              <dd>
                {roster.entered} / {WEEKLY_CAPACITY}
              </dd>
            </div>
            <div>
              <dt>Entries close</dt>
              <dd>{deadline(roster.entryDeadline)}</dd>
            </div>
            <div>
              <dt>Scores due</dt>
              <dd>{deadline(roster.submissionDeadline)}</dd>
            </div>
          </dl>
          {roster.scoredPilots.length === 0 ? (
            <p>No scores recorded this week.</p>
          ) : (
            <ul className="ranked-history">
              {roster.scoredPilots.map((pilot) => (
                <li key={pilot}>
                  <Pilot address={pilot} wallet={wallet} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function WeeklyResults({ address }: { address: Hex }) {
  const requested = new URLSearchParams(location.search).get("week");
  const [selected, setSelected] = useState<bigint | undefined>(() =>
    requested && /^[1-9][0-9]{0,77}$/.test(requested)
      ? BigInt(requested)
      : undefined,
  );
  const contract = {
    address,
    abi: hermesRankedAbi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const first = useReadContract({ ...contract, functionName: "firstWeek" });
  const current = useReadContract({
    ...contract,
    functionName: "currentWeek",
    query: { refetchInterval: refreshEvery },
  });
  const service = useQuery({
    queryKey: ["weekly-results-config", address],
    async queryFn({ signal }): Promise<RankedStatus["config"]> {
      const response = await fetch(RANKED_API_PATH + "/status", {
        credentials: "omit",
        signal,
      });
      if (!response.ok) throw new Error("Ranked service unavailable");
      const status: RankedStatus = await response.json();
      return status.config;
    },
    staleTime: refreshEvery,
  });
  const firstWeek = first.data;
  const latest = current.data;
  const week =
    firstWeek !== undefined && latest !== undefined
      ? selected !== undefined && selected >= firstWeek && selected <= latest
        ? selected
        : latest > firstWeek
          ? latest - 1n
          : latest
      : undefined;

  return (
    <>
      <a className="arcade-secondary" href="/leaderboard">
        Back to this week’s pilots
      </a>
      {first.isError || current.isError ? (
        <p role="alert">Couldn’t load verified podiums. Try again shortly.</p>
      ) : week === undefined ? (
        <p role="status">Loading weekly results…</p>
      ) : (
        <>
          <WeeklyNavigation
            week={week}
            first={firstWeek}
            latest={latest}
            onSelect={setSelected}
          />
          <WeeklyBoard
            key={week.toString()}
            address={address}
            weekId={week}
            confirmations={service.data?.confirmations ?? 2}
          />
        </>
      )}
    </>
  );
}
