import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const schedule = window.requestAnimationFrame.bind(window);
    let flightTime = 0;
    // Leave audio on its real clock while keeping the sortie alive for controls.
    window.requestAnimationFrame = (callback) =>
      schedule((now) => {
        if (callback.name !== "frame") return callback(now);
        flightTime += 4;
        callback(flightTime);
      });
  });
});

test("flight audio starts with a gesture, plays shots, and respects mute", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = OscillatorNode.prototype.start;
    const sample = document.createElement("meta");
    sample.name = "audio-test-voices";
    sample.content = "0";
    OscillatorNode.prototype.start = function (when?: number) {
      document.head.append(sample);
      sample.content = String(Number(sample.content) + 1);
      return original.call(this, when);
    };
  });
  await page.goto("/practice");
  const sound = page.getByRole("button", { name: "Sound effects" });
  const voices = page.locator('meta[name="audio-test-voices"]');
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect(voices).toHaveCount(0);
  await page.getByRole("button", { name: "Launch practice" }).click();
  await expect(page.getByRole("button", { name: "Pause flight" })).toBeVisible({
    timeout: 12_000,
  });
  await expect
    .poll(async () => Number(await voices.getAttribute("content")))
    .toBeGreaterThan(1);
  const first = Number(await voices.getAttribute("content"));
  await page.keyboard.down("Space");
  await expect
    .poll(async () => Number(await voices.getAttribute("content")))
    .toBeGreaterThan(first);
  await page.keyboard.up("Space");

  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  const mutedVoices = await voices.getAttribute("content");
  const stage = page.getByTestId("flight-stage");
  const shots = await stage.getAttribute("data-shots");
  await stage.focus();
  await page.keyboard.down("Space");
  await expect(stage).not.toHaveAttribute("data-shots", shots!);
  await page.keyboard.up("Space");
  await expect(voices).toHaveAttribute("content", mutedVoices!);
  await page.reload();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  await expect(voices).toHaveCount(0);
});

test("the soundtrack loops in flight and pauses independently of effects", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      if (this.loop && (this.buffer?.duration ?? 0) > 60) {
        const root = document.documentElement;
        root.dataset.scorePlaying = "true";
        root.dataset.scoreStarts = String(
          Number(root.dataset.scoreStarts ?? 0) + 1,
        );
      }
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      stop.apply(this, args);
      if (this.loop && (this.buffer?.duration ?? 0) > 60)
        document.documentElement.dataset.scorePlaying = "false";
    };
  });
  await page.goto("/practice");
  const state = page.locator("html");
  const music = page.getByRole("button", { name: "Music", exact: true });
  await expect(music).toHaveAttribute("aria-pressed", "true");
  await expect(state).not.toHaveAttribute("data-score-playing", "true");
  await page.getByRole("button", { name: "Launch practice" }).click();
  await expect(state).toHaveAttribute("data-score-playing", "true", {
    timeout: 12_000,
  });
  await page.getByRole("button", { name: "Sound effects" }).click();
  await expect(state).toHaveAttribute("data-score-playing", "true");
  await page.getByRole("button", { name: "Pause flight" }).click();
  await expect(state).toHaveAttribute("data-score-playing", "false");
  await page.getByRole("button", { name: "Resume flight" }).click();
  await expect(state).toHaveAttribute("data-score-starts", "2");
  await music.click();
  await expect(state).toHaveAttribute("data-score-playing", "false");
  await page.reload();
  await expect(music).toHaveAttribute("aria-pressed", "false");
});
