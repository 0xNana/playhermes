import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { WeeklyNavigation } from "./WeeklyNavigation";

it("turns pages in the weekly archive and respects the deployment bounds", async () => {
  const onSelect = vi.fn();
  const user = userEvent.setup();
  const { rerender } = render(
    <WeeklyNavigation
      week={2969n}
      first={2969n}
      latest={2972n}
      onSelect={onSelect}
    />,
  );
  expect(screen.getByRole("button", { name: "Previous week" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Next week" }));
  expect(onSelect).toHaveBeenLastCalledWith(2970n);
  await user.click(screen.getByRole("button", { name: "Current week" }));
  expect(onSelect).toHaveBeenLastCalledWith(2972n);
  rerender(
    <WeeklyNavigation
      week={2972n}
      first={2969n}
      latest={2972n}
      onSelect={onSelect}
    />,
  );
  expect(screen.getByRole("button", { name: "Next week" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Previous week" }));
  expect(onSelect).toHaveBeenLastCalledWith(2971n);
  await user.click(screen.getByText("Jump to a week"));
  await user.type(screen.getByLabelText("Week number"), "2970");
  await user.click(screen.getByRole("button", { name: "Go to week" }));
  expect(onSelect).toHaveBeenLastCalledWith(2970n);
});
