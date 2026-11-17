import { render, screen, fireEvent } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Hangar } from "./Hangar";
it("shows the budget and propagates private allocation edits", () => {
  const update = vi.fn();
  render(
    <Hangar
      classId={0}
      setClass={vi.fn()}
      loadout={[4, 4, 4, 4, 4, 4]}
      setLoadout={update}
      locked={false}
    />,
  );
  fireEvent.change(screen.getByRole("slider", { name: "Armor 4" }), {
    target: { value: "8" },
  });
  expect(update).toHaveBeenCalledWith([8, 4, 4, 4, 4, 4]);
});
it("locks edits after readiness and identifies invalid budget", () => {
  render(
    <Hangar
      classId={1}
      setClass={vi.fn()}
      loadout={[8, 8, 8, 8, 8, 8]}
      setLoadout={vi.fn()}
      locked
    />,
  );
  expect(screen.getByText(/Over budget/)).toBeInTheDocument();
  screen.getAllByRole("slider").forEach((s) => expect(s).toBeDisabled());
});

it("does not display default allocation values as an already committed loadout", () => {
  render(
    <Hangar
      classId={0}
      setClass={vi.fn()}
      loadout={[4, 4, 4, 4, 4, 4]}
      setLoadout={vi.fn()}
      locked
      committed
    />,
  );
  expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  expect(screen.getByText("Loadout committed.")).toBeVisible();
});
