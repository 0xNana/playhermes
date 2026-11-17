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
