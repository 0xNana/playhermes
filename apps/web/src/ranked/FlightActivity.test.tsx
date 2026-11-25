import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import {
  FLIGHT_ACTIVITY_PAGE_SIZE,
  type RankedJob,
} from "@hermes/shared/ranked";
import { FlightActivity } from "./FlightActivity";

const pilot = "0x1111111111111111111111111111111111111111" as const;
const jobs: RankedJob[] = Array.from(
  { length: FLIGHT_ACTIVITY_PAGE_SIZE + 1 },
  (_, index) => ({
    id: `score:${index + 1}`,
    kind: "score",
    status: "confirmed",
    challengeId: "4",
    weekId: null,
    runId: String(index + 1),
    seed: null,
    deadline: 0,
    error: null,
  }),
);

it("loads older activity with the last visible ID and returns to the newest page", async () => {
  const loadOlder = vi.fn(async () => ({
    pilot,
    jobs: jobs.slice(-1),
    nextCursor: null,
  }));
  const user = userEvent.setup();
  render(<FlightActivity jobs={jobs} pilot={pilot} loadOlder={loadOlder} />);
  expect(screen.getAllByRole("listitem")).toHaveLength(
    FLIGHT_ACTIVITY_PAGE_SIZE,
  );
  expect(screen.getByRole("button", { name: "Newer flights" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Older flights" }));
  expect(await screen.findByText("Page 2")).toBeVisible();
  expect(loadOlder).toHaveBeenCalledWith(
    `score:${FLIGHT_ACTIVITY_PAGE_SIZE}`,
    expect.any(AbortSignal),
  );
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Older flights" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Newer flights" }));
  expect(screen.getByText("Page 1")).toBeVisible();
});

it("uses recent status records if the deployed worker predates the activity endpoint", async () => {
  const loadOlder = vi
    .fn()
    .mockRejectedValue(
      Object.assign(new Error("Missing endpoint"), { status: 404 }),
    );
  render(<FlightActivity jobs={jobs} pilot={pilot} loadOlder={loadOlder} />);
  await userEvent.click(screen.getByRole("button", { name: "Older flights" }));
  expect(await screen.findByText("Page 2")).toBeVisible();
  expect(screen.getByRole("button", { name: "Older flights" })).toBeDisabled();
});
