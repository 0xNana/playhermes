import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import type { GameController } from "../use-game";
import { MatchLobby } from "./MatchLobby";

const { bot, gameAddress } = vi.hoisted(() => ({
  bot: "0x1111111111111111111111111111111111111111",
  gameAddress: "0x2222222222222222222222222222222222222222",
}));
vi.mock("../config", () => ({
  BOT_ADDRESS: bot,
  BOT_STATUS_URL: "/status",
  GAME_ADDRESS: gameAddress,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function lobby(status: {
  bot: string;
  game: string;
  chainId: number;
  state: string;
}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(status)),
  );
  const create = vi.fn(async () => 7n);
  const open = vi.fn();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const game = {
    address: "0x3333333333333333333333333333333333333333",
    chainId: 11155111,
    pending: false,
    permitted: true,
    deployment: { isLoading: false },
    match: {},
    pilot: -1,
    create,
  } as unknown as GameController;
  render(
    <QueryClientProvider client={client}>
      <MatchLobby
        game={game}
        classId={1}
        open={open}
        share={vi.fn()}
        copied=""
        loadout={[4, 4, 4, 4, 4, 4]}
        now={0}
      />
    </QueryClientProvider>,
  );
  return { create, open };
}

it("reserves a ready bot's wallet on chain while preserving the human create flow", async () => {
  const { create, open } = lobby({
    bot,
    game: gameAddress,
    chainId: 11155111,
    state: "available",
  });
  await screen.findByText(/Ready · encrypted/);
  fireEvent.click(screen.getByRole("button", { name: "Play Hermes bot" }));
  expect(create).toHaveBeenCalledWith(1, bot);
  fireEvent.click(
    screen.getByRole("button", { name: "Create match with invite" }),
  );
  expect(create).toHaveBeenCalledWith(1);
  await vi.waitFor(() => expect(open).toHaveBeenCalledWith(7n));
});

it("does not enable bot play from a status endpoint for another deployment", async () => {
  lobby({ bot, game: bot, chainId: 11155111, state: "available" });
  await screen.findByText(/Bot offline/);
  expect(
    screen.getByRole("button", { name: "Play Hermes bot" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Create match with invite" }),
  ).toBeEnabled();
});
