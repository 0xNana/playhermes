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
    if (location.pathname !== "/") return;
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
  await expect(
    page.getByRole("heading", { name: "Break the formation." }),
  ).toBeVisible();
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
  await expect(
    page.getByRole("heading", { name: "Ranked flight" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "Ranked Sepolia deployment unavailable",
  );
  await page.getByRole("link", { name: "Fly arcade practice" }).click();
  await expect(
    page.getByRole("button", { name: "Launch practice" }),
  ).toBeVisible();
});

test("weekly standings require the real ranked deployment", async ({
  page,
}) => {
  await page.goto("/ranked?week=latest");
  await expect(
    page.getByRole("heading", { name: "Weekly leaderboard" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText(
    "Ranked Sepolia deployment unavailable",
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

test("Hermes connects a browser wallet that uses window.ethereum", async ({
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
  await page.goto("/tactical");
  await page.getByRole("button", { name: "Connect Wallet" }).click();
  await page.getByRole("button", { name: "Browser Wallet" }).click();
  await expect(page.getByTestId("rk-account-button")).toBeVisible();
});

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
