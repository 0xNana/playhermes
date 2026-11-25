import { useEffect, useRef, useState } from "react";
import {
  FLIGHT_ACTIVITY_PAGE_SIZE,
  type Hex,
  type RankedActivityPage,
  type RankedJob,
} from "@hermes/shared/ranked";

const labels = {
  pending: "Waiting for confirmation",
  retrying: "Trying again",
  confirmed: "Confirmed",
  failed: "Failed",
  expired: "Expired",
};

export function FlightActivity({
  jobs,
  pilot,
  loadOlder,
}: {
  jobs: RankedJob[];
  pilot: Hex;
  loadOlder: (
    after: string,
    signal: AbortSignal,
  ) => Promise<RankedActivityPage>;
}) {
  const [pages, setPages] = useState<RankedActivityPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const selected = pages.at(-1);
  const rows = selected?.jobs ?? jobs.slice(0, FLIGHT_ACTIVITY_PAGE_SIZE);
  const nextCursor = selected
    ? selected.nextCursor
    : jobs.length > FLIGHT_ACTIVITY_PAGE_SIZE
      ? rows.at(-1)?.id
      : null;

  async function older() {
    if (!nextCursor || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setError("");
    setLoading(true);
    try {
      const page = await loadOlder(nextCursor, controller.signal).catch(
        (reason: unknown) => {
          if (
            !(reason instanceof Error) ||
            !("status" in reason) ||
            reason.status !== 404
          )
            throw reason;
          // An older worker can still supply its recent activity through /status.
          const position = jobs.findIndex((job) => job.id === nextCursor);
          if (position < 0) throw reason;
          const end = position + 1 + FLIGHT_ACTIVITY_PAGE_SIZE;
          return {
            pilot,
            jobs: jobs.slice(position + 1, end),
            nextCursor: jobs.length > end ? jobs[end - 1].id : null,
          };
        },
      );
      if (controller.signal.aborted) return;
      if (page.pilot?.toLowerCase() !== pilot.toLowerCase()) {
        throw new Error("This activity belongs to another pilot.");
      }
      setPages((previous) => [...previous, page]);
    } catch {
      if (!controller.signal.aborted)
        setError("Couldn’t load older flights. Try again.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
      request.current = null;
    }
  }

  if (!rows.length && !selected) return null;
  return (
    <section className="ranked-panel" aria-labelledby="ranked-jobs">
      <h2 id="ranked-jobs">Flight activity</h2>
      {rows.length ? (
        <ul className="ranked-history">
          {rows.map((job) => (
            <li key={job.id}>
              <span>
                {job.kind === "start" ? "Flight entry" : "Score submission"} ·{" "}
                {job.weekId ? `Week ${job.weekId}` : `Duel ${job.challengeId}`}
                {job.runId ? ` · Run ${job.runId}` : ""}
              </span>
              <strong>
                {job.status === "confirmed" && job.kind === "score"
                  ? "Score recorded"
                  : labels[job.status]}
              </strong>
              {job.error && <small>{job.error}</small>}
            </li>
          ))}
        </ul>
      ) : (
        <p>No older flights.</p>
      )}
      {(pages.length > 0 || nextCursor) && (
        <nav className="ranked-pagination" aria-label="Flight activity pages">
          <button
            type="button"
            disabled={loading || pages.length === 0}
            onClick={() => {
              setError("");
              setPages((previous) => previous.slice(0, -1));
            }}
          >
            Newer flights
          </button>
          <span role="status">
            {loading ? "Loading flights…" : `Page ${pages.length + 1}`}
          </span>
          <button
            type="button"
            disabled={loading || !nextCursor}
            onClick={() => void older()}
          >
            Older flights
          </button>
        </nav>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
