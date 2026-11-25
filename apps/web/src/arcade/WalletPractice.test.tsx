import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { AircraftAppearance, AircraftBuild } from "../ranked/cosmetics";
import { WalletPractice } from "./WalletPractice";

const read = vi.hoisted(() =>
  vi.fn<() => { data?: AircraftBuild; isError?: boolean }>(),
);
vi.mock("wagmi", () => ({
  useAccount: () => ({
    address: "0x1111111111111111111111111111111111111111",
    chainId: 11155111,
  }),
  useReadContract: read,
}));
vi.mock("@rainbow-me/rainbowkit", () => ({
  ConnectButton: () => <button>Wallet</button>,
}));
vi.mock("../providers", () => ({
  WalletProviders: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../ranked/cosmetics", async (original) => ({
  ...(await original<typeof import("../ranked/cosmetics")>()),
  cosmeticShopAddress: "0x2222222222222222222222222222222222222222",
}));
vi.mock("./ArcadePractice", () => ({
  ArcadePractice: ({
    aircraftStatus,
    appearance,
    launchDisabled,
  }: {
    aircraftStatus: ReactNode;
    appearance?: AircraftAppearance;
    launchDisabled: boolean;
  }) => (
    <>
      {aircraftStatus}
      <button disabled={launchDisabled}>Launch practice</button>
      <output>{appearance && JSON.stringify(appearance)}</output>
    </>
  ),
}));

it("waits for the wallet's equipped build and passes its paint and parts into practice", () => {
  read.mockReturnValue({});
  const view = render(<WalletPractice />);
  expect(
    screen.getByRole("button", { name: "Launch practice" }),
  ).toBeDisabled();

  read.mockReturnValue({ data: [1, 6, 8, 10] });
  view.rerender(<WalletPractice />);
  expect(screen.getByRole("button", { name: "Launch practice" })).toBeEnabled();
  expect(screen.getByLabelText("Equipped aircraft")).toHaveTextContent(
    "Signal Red · Broad Sweep · Halo Exhaust · Twin Scythe",
  );
  expect(JSON.parse(screen.getByRole("status").textContent!)).toEqual({
    paint: 0xcf4350,
    wings: 6,
    engines: 8,
    tail: 10,
  });
});
