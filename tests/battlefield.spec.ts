import { test, expect } from "@playwright/test";
const fixture = "/test-fixtures/battlefield.html";
test("battlefield renders public geometry and issues actions without showing enemy secrets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto(fixture);
  await expect(
    page
      .getByRole("group", { name: "Tactical battlefield" })
      .getByRole("button"),
  ).toHaveCount(144);
  await expect(
    page.getByRole("button", { name: "E06 friendly aircraft" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "H07 enemy aircraft" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/battlefield.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "E05", exact: true }).click();
  await page.getByRole("button", { name: "Move E05" }).click();
  await expect(page.getByRole("status")).toHaveText("Requested: move");
  await page.getByRole("button", { name: /Scan contact/ }).click();
  await expect(page.getByRole("status")).toHaveText("Requested: scan");
  await page.getByRole("button", { name: "Decrypt intelligence" }).click();
  await expect(page.getByRole("status")).toHaveText("Requested: decrypt");
});
test("out-of-turn and pending actions are disabled but settlement is available", async ({
  page,
}) => {
  await page.goto(fixture + "?opponent");
  await expect(
    page.getByRole("button", { name: /Primary shot/ }),
  ).toBeDisabled();
  await page.goto(fixture + "?pending");
  await expect(
    page.getByRole("button", { name: /Scan contact/ }),
  ).toBeDisabled();
  await page.goto(fixture + "?status=2");
  await expect(
    page.getByRole("button", { name: /Verify outcome/ }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: /Primary shot/ }),
  ).toBeDisabled();
});
test("tablet retains private decryption and the battlefield fits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 1200 });
  await page.goto(fixture);
  await expect(
    page.getByRole("button", { name: "Decrypt intelligence" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
test("keyboard radar navigation selects one legal square", async ({ page }) => {
  await page.goto(fixture);
  const grid = page.getByRole("group", { name: "Tactical battlefield" });
  await expect(grid.locator('button[tabindex="0"]')).toHaveCount(1);
  await grid.getByRole("button", { name: "E06 friendly aircraft" }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(
    grid.getByRole("button", { name: "E05", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByText("Legal maneuver · consumes this turn"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Move E05" })).toBeEnabled();
});
test("spectator view is clearly labeled and cannot request private actions", async ({
  page,
}) => {
  await page.goto(fixture + "?spectator&staleIntel");
  await expect(
    page.getByRole("heading", { name: "Watching the airspace." }),
  ).toBeVisible();
  await expect(
    page.getByText(/Only the connected pilot can decrypt/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Decrypt intelligence" }),
  ).toBeDisabled();
  await expect(page.getByText("SEALED")).toBeVisible();
  await expect(page.locator(".private-stats")).not.toContainText("99");
});

test("both aircraft are visible when sharing a square at different altitudes", async ({
  page,
}) => {
  await page.goto(fixture + "?stacked");
  const square = page.getByRole("button", {
    name: "E06 friendly aircraft enemy aircraft",
  });
  await expect(square.getByRole("img")).toHaveCount(2);
  await expect(square.getByText("ALT 1")).toBeVisible();
  await expect(square.getByText("ALT 2")).toBeVisible();
});

test("a new confirmed scan shows radar feedback without claiming a hit", async ({
  page,
}) => {
  await page.goto(fixture + "?confirmed");
  const banner = page.locator(".battle-cue-label");
  await expect(banner).toHaveCount(0);
  await page.getByRole("button", { name: /Scan contact/ }).click();
  await expect(banner).toHaveText("Radar scan confirmed");
  await expect(page.locator(".battle-effect circle")).toHaveCount(2);
  await expect(banner).toHaveCount(0);
});
