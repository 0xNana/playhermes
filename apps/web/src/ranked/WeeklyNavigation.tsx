import { useState } from "react";

export function WeeklyNavigation({
  week,
  first,
  latest,
  onSelect,
}: {
  week: bigint;
  first?: bigint;
  latest?: bigint;
  onSelect: (week: bigint) => void;
}) {
  const [input, setInput] = useState("");
  const candidate = /^[1-9][0-9]{0,77}$/.test(input)
    ? BigInt(input)
    : undefined;
  const valid =
    candidate !== undefined &&
    first !== undefined &&
    latest !== undefined &&
    candidate >= first &&
    candidate <= latest;
  const insideArchive =
    first !== undefined &&
    latest !== undefined &&
    week >= first &&
    week <= latest;

  return (
    <section
      className="ranked-panel ranked-week-navigation"
      aria-label="Weekly leaderboard archive"
    >
      <nav className="ranked-pagination" aria-label="Leaderboard weeks">
        <button
          type="button"
          disabled={!insideArchive || week === first}
          onClick={() => onSelect(week - 1n)}
        >
          Previous week
        </button>
        <span role="status">Week {week.toString()}</span>
        <button
          type="button"
          disabled={!insideArchive || week === latest}
          onClick={() => onSelect(week + 1n)}
        >
          Next week
        </button>
      </nav>
      {latest !== undefined && week !== latest && (
        <button type="button" onClick={() => onSelect(latest)}>
          Current week
        </button>
      )}
      {first !== undefined && latest !== undefined && first < latest && (
        <details>
          <summary>Jump to a week</summary>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (valid) onSelect(candidate);
            }}
          >
            <label htmlFor="ranked-week-id">Week number</label>
            <input
              id="ranked-week-id"
              value={input}
              inputMode="numeric"
              maxLength={78}
              onChange={(event) => setInput(event.target.value)}
            />
            <button type="submit" disabled={!valid}>
              Go to week
            </button>
          </form>
        </details>
      )}
    </section>
  );
}
