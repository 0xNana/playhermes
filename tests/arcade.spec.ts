import { expect, test } from "@playwright/test";
import {
  createMission,
  INPUT,
  PRACTICE_SEED,
  replayMission,
  stepMission,
} from "../packages/simulation/src/index";

test("wallet-free practice starts with Three.js, pauses, and can launch again", async ({
  page,
}) => {
  test.setTimeout(45_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    if (location.pathname !== "/game") return;
    const schedule = window.requestAnimationFrame.bind(window);
    let firstFlight: FrameRequestCallback | undefined;
    let elapsed = 0;
    window.requestAnimationFrame = (callback) =>
      schedule((now) => {
        if (callback.name !== "frame") return callback(now);
        firstFlight ??= callback;
        // Keep the first flight alive while the test resizes and exercises the controls.
        // The retry runs at normal speed and must still end in defeat.
        if (callback === firstFlight) elapsed += 4;
        callback(callback === firstFlight ? elapsed : now);
      });
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Play Now" }).click();
  await expect(page).toHaveURL(/\/game$/);
  await expect(
    page
      .getByRole("main")
      .getByRole("link", { name: "Compete", exact: true })
      .last(),
  ).toHaveAttribute("href", "/ranked");
  await expect(page.getByRole("heading", { name: "Strait Run" })).toBeVisible();
  await page.getByRole("button", { name: "Launch practice" }).click();
  await expect(
    page.getByRole("button", { name: "Pause flight" }),
  ).toBeVisible();
  await expect(page.getByRole("timer")).toHaveText(/1:1[0-5]/);
  const canvas = page.getByTestId("flight-stage").locator("canvas");
  const initialWidth = await canvas.evaluate((element) => element.width);
  await page.setViewportSize({ width: 900, height: 650 });
  await expect
    .poll(() => canvas.evaluate((element) => element.width))
    .toBeLessThan(initialWidth);
  await page.keyboard.down("Space");
  await expect
    .poll(() => page.getByTestId("flight-stage").getAttribute("data-shots"))
    .not.toBe("0");
  await page.keyboard.up("Space");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("heading", { name: "Flight paused" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Resume flight" }).click();
  await expect(
    page.getByRole("heading", { name: "Flight paused" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "End practice" }).click();
  await expect(
    page.getByRole("heading", { name: "Practice ended" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Fly again" }).click();
  await expect(
    page.getByRole("button", { name: "Pause flight" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Aircraft lost" }),
  ).toBeVisible({
    timeout: 20_000,
  });
  expect(errors).toEqual([]);
});

test("practice environment applies on launch and can change between runs", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/practice");
  const stage = page.getByTestId("flight-stage");
  const environments = page.getByRole("group", {
    name: "Practice environment",
  });
  const golden = environments.getByRole("radio", { name: "Golden Hour" });
  const clear = environments.getByRole("radio", { name: "Clear Day" });
  const blue = environments.getByRole("radio", { name: "Blue Hour" });
  const launch = page.getByRole("button", { name: "Launch practice" });
  const end = page.getByRole("button", { name: "End practice" });
  const flyAgain = page.getByRole("button", { name: "Fly again" });
  const sky = () =>
    stage.evaluate((element) => getComputedStyle(element).backgroundImage);

  await expect(golden).toBeChecked();
  await expect(launch).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await launch.click();
  await expect(end).toBeVisible();
  const goldenSky = await sky();
  await end.click();

  await golden.focus();
  await golden.press("ArrowRight");
  await expect(clear).toBeChecked();
  expect(await sky()).toBe(goldenSky);
  await flyAgain.click();
  await expect(end).toBeVisible();
  const clearSky = await sky();
  await end.click();

  await environments.getByText("Blue Hour", { exact: true }).click();
  await expect(blue).toBeChecked();
  expect(await sky()).toBe(clearSky);
  await flyAgain.click();
  await expect(end).toBeVisible();
  const blueSky = await sky();
  expect(new Set([goldenSky, clearSky, blueSky]).size).toBe(3);
});

test("the mobile landing loads its hero and opens the game", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Hermes" })).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator(".home-hero-art img")
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  const play = page.getByRole("main").getByRole("link", { name: "Play Now" });
  await expect(play).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "Mission briefing" }).click();
  await expect(
    page.getByRole("heading", { name: "One course. Two pilots." }),
  ).toBeInViewport();
  const capture = page.getByRole("img", { name: /twin-tail player jet/ });
  await capture.scrollIntoViewIfNeeded();
  await expect
    .poll(() => capture.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1200);
  await expect(
    page.getByRole("link", { name: /Pilot Duel Invite/ }),
  ).toHaveAttribute("href", "/ranked/duel");
  await play.click();
  await expect(page).toHaveURL(/\/game$/);
  await expect(page.getByRole("heading", { name: "Strait Run" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Golden Hour" })).toBeChecked();
  const gameNavigation = page.getByRole("navigation", {
    name: "Game navigation",
  });
  await expect(
    gameNavigation.getByRole("link", { name: "Game" }),
  ).toHaveAttribute("aria-current", "page");
  await gameNavigation.getByRole("link", { name: "Practice" }).click();
  await expect(page).toHaveURL(/\/practice$/);
  await expect(
    gameNavigation.getByRole("link", { name: "Practice" }),
  ).toHaveAttribute("aria-current", "page");
});

test("practice shows a retryable WebGL 2 status on unsupported browsers", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      type: string,
      options?: unknown,
    ) {
      if (type === "webgl2") return null;
      return Reflect.apply(getContext, this, [type, options]);
    } as typeof getContext;
  });
  await page.goto("/practice");
  await page.getByRole("button", { name: "Launch practice" }).click();
  await expect(page.getByRole("alert")).toContainText("WebGL 2 is unavailable");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("unconfigured ranked play displays its status and a separate practice link", async ({
  page,
}) => {
  await page.goto("/ranked");
  await expect(page.getByRole("heading", { name: "Compete" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Enter Weekly Challenge" }),
  ).toHaveAttribute("href", "/ranked/weekly");
  await page.getByRole("link", { name: "Enter Pilot Duel" }).click();
  await expect(page).toHaveURL(/\/ranked\/duel$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Pilot Duel",
  );
  await expect(page.getByRole("status")).toContainText(
    "This mode is currently offline",
  );
  await page.getByRole("link", { name: "Fly practice" }).click();
  await expect(
    page.getByRole("button", { name: "Launch practice" }),
  ).toBeVisible();
});

test("weekly standings require the real ranked deployment", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/ranked");
  await page.getByRole("link", { name: "Enter Weekly Challenge" }).click();
  await expect(page).toHaveURL(/\/ranked\/weekly$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Weekly Challenge",
  );
  expect(await page.locator("html").evaluate((root) => root.scrollWidth)).toBe(
    320,
  );
  await page.goto("/ranked?week=latest");
  await expect(
    page.getByRole("heading", { name: "Weekly Challenge" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "This mode is currently offline",
  );
  await expect(page.getByText("Verified Top 3")).toHaveCount(0);
});

test("score reveal links require a configured Sepolia escrow", async ({
  page,
}) => {
  await page.goto("/ranked?reveal&request=1");
  await expect(
    page.getByRole("heading", { name: "Score reveals" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "The Sepolia demo USDC escrow deployment is unavailable",
  );
  await expect(
    page.getByRole("button", { name: "Accept and grant access" }),
  ).toHaveCount(0);
});

test("livery shop links require a configured Sepolia shop", async ({
  page,
}) => {
  await page.goto("/ranked?shop");
  await expect(
    page.getByRole("heading", { name: "Livery shop" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "The Sepolia demo USDC shop deployment is unavailable",
  );
  await expect(
    page.getByRole("button", { name: /Buy|Approve|Claim prize/ }),
  ).toHaveCount(0);
});

test("the ranked header centers navigation and keeps the wallet at the right", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/ranked");
  const header = page.locator(".arcade-header");
  const nav = header.getByRole("navigation", { name: "Game navigation" });
  const wallet = header.getByRole("button", { name: "Connect Wallet" });
  await expect(wallet).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Connect Wallet" }),
  ).toHaveCount(1);
  const headerBox = (await header.boundingBox())!;
  const navBox = (await nav.boundingBox())!;
  const walletBox = (await wallet.boundingBox())!;
  expect(
    Math.abs(navBox.x + navBox.width / 2 - headerBox.x - headerBox.width / 2),
  ).toBeLessThan(1);
  expect(walletBox.x + walletBox.width).toBeCloseTo(
    headerBox.x + headerBox.width,
    0,
  );

  await page.setViewportSize({ width: 320, height: 568 });
  const brand = (await header
    .getByRole("link", { name: "Hermes home" })
    .boundingBox())!;
  const mobileWallet = (await wallet.boundingBox())!;
  const mobileNav = (await nav.boundingBox())!;
  expect(mobileWallet.x).toBeGreaterThanOrEqual(brand.x + brand.width);
  expect(mobileWallet.y + mobileWallet.height).toBeLessThanOrEqual(mobileNav.y);
  expect(await page.locator("html").evaluate((root) => root.scrollWidth)).toBe(
    320,
  );
});

{
  const route = "/ranked";
  test(`${route} connects a browser wallet that uses window.ethereum`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      let connected = false;
      const account = "0x1111111111111111111111111111111111111111";
      Object.defineProperty(window, "ethereum", {
        value: {
          on() {},
          removeListener() {},
          async request({ method }: { method: string }) {
            if (method === "eth_chainId") return "0xaa36a7";
            if (method === "eth_accounts") return connected ? [account] : [];
            if (method === "eth_requestAccounts") {
              connected = true;
              return [account];
            }
            throw new Error(`Unexpected wallet method ${method}`);
          },
        },
      });
    });
    await page.goto(route);
    await page.getByRole("button", { name: "Connect Wallet" }).click();
    await page.getByRole("button", { name: "Browser Wallet" }).click();
    await expect(page.getByTestId("rk-account-button")).toBeVisible();
  });
}

test("browser flight clock and Node replay agree with jittered render cadence", async ({
  page,
}) => {
  let mission = createMission(PRACTICE_SEED);
  const frames = [];
  while (mission.outcome === "flying") {
    const input =
      INPUT.fire |
      (Math.floor(mission.tick / 125) % 2 ? INPUT.right : INPUT.left);
    frames.push(input);
    mission = stepMission(mission, input);
  }
  await page.goto("/practice");
  const scores = await page.evaluate(async (inputs) => {
    const fixture = "/test-fixtures/arcade-replay.ts";
    const { runFlight } = await import(/* @vite-ignore */ fixture);
    return [
      runFlight(inputs, [1000 / 60]),
      runFlight(inputs, [3, 7, 100, 9, 23]),
    ];
  }, frames);
  const verified = replayMission(PRACTICE_SEED, Uint8Array.from(frames));
  expect(scores).toEqual([verified, verified]);
});
