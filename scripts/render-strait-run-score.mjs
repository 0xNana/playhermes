// Original 32-bar Strait Run score. Run with Node 24 and FFmpeg to regenerate.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const rate = 44_100;
const beat = 60 / 112;
const bars = 32;
const length = Math.round(rate * beat * bars * 4);
const left = new Float32Array(length);
const right = new Float32Array(length);
const tau = 2 * Math.PI;
let noiseState = 731;

function noise() {
  noiseState = (Math.imul(1_664_525, noiseState) + 1_013_904_223) >>> 0;
  return (noiseState / 2 ** 31) * 2 - 1;
}

function voice(at, seconds, volume, pan, sample) {
  const start = Math.round(at * beat * rate);
  const l = volume * Math.sqrt((1 - pan) / 2);
  const r = volume * Math.sqrt((1 + pan) / 2);
  for (let i = 0; i < seconds * rate; i++) {
    const index = (start + i) % length;
    const value = sample(i / rate);
    left[index] += value * l;
    right[index] += value * r;
  }
}

function synth(note, at, beats, volume, pan, soft = false) {
  const hz = 440 * 2 ** ((note - 69) / 12);
  const body = beats * beat;
  const attack = soft ? 0.31 : 0.015;
  const tail = soft ? 0.55 : 0.22;
  voice(at, body + tail, volume, pan, (t) => {
    const phase = tau * hz * t;
    const release = Math.max(0, Math.min(1, 1 - (t - body) / tail));
    const amp = Math.min(1, t / attack) * release;
    const color =
      Math.sin(phase) +
      0.26 * Math.sin(phase * 2.003) +
      0.1 * Math.sin(phase * 3);
    return color * amp * Math.exp(-t * (soft ? 0.42 : 2.5));
  });
}

const harmony = [
  { root: 38, notes: [50, 57, 60, 64, 65] }, // D minor add 9
  { root: 34, notes: [50, 53, 57, 60, 65] }, // B-flat major 9
  { root: 41, notes: [48, 53, 57, 60, 67] }, // F add 9
  { root: 36, notes: [48, 55, 57, 62, 64] }, // C 6/add 9
];
const melody = [
  [
    [0, 77, 1.25],
    [1.5, 76, 0.4],
    [2, 72, 1.6],
  ],
  [
    [0.5, 74, 1.25],
    [2.25, 69, 1.15],
  ],
  [
    [0, 72, 1.2],
    [1.5, 77, 1.75],
  ],
  [
    [0.5, 76, 0.65],
    [1.5, 74, 0.6],
    [2.5, 67, 1.1],
  ],
];

for (let bar = 0; bar < bars; bar++) {
  const at = bar * 4;
  const phrase = bar % 4;
  const { root, notes } = harmony[phrase];
  const peak = bar >= 16 && bar < 28;
  const breakBeat = bar >= 12 && bar < 16;

  for (const [i, note] of notes.entries())
    synth(note, at, 3.8, 0.07, (i - 2) * 0.33, true);

  for (const [i, offset] of [0, 0.75, 1.5, 2, 2.75, 3.5].entries())
    synth(root + (i === 4 ? 12 : 0), at + offset, 0.31, peak ? 0.19 : 0.14, 0);

  for (let eighth = 0; eighth < 8; eighth++) {
    const slot = [0, 2, 4, 1, 3, 2, 4, 3][eighth];
    const note = notes[slot] + (eighth % 3 === 1 ? 24 : 12);
    synth(
      note,
      at + eighth / 2,
      0.23,
      eighth % 2 ? 0.048 : 0.075,
      eighth % 2 ? 0.4 : -0.4,
    );
  }

  if (bar >= 4 && bar < 28) {
    for (const [offset, pitch, beats] of melody[phrase]) {
      synth(pitch, at + offset, beats, peak ? 0.19 : 0.13, -0.14, true);
      synth(pitch, at + offset + 0.75, beats, 0.042, 0.58, true);
    }
  }

  if (!breakBeat) {
    for (const offset of peak ? [0, 1, 2, 2.5, 3] : [0, 2, 2.75])
      voice(
        at + offset,
        0.3,
        0.29,
        0,
        (t) =>
          Math.sin(tau * (47 * t + 6 * (1 - Math.exp(-t * 30)))) *
          Math.exp(-t * 17),
      );

    for (const offset of [1, 3])
      voice(
        at + offset,
        0.19,
        0.14,
        0.08,
        (t) =>
          (Math.sin(tau * 174 * t) * 0.4 + noise() * 0.6) * Math.exp(-t * 26),
      );
  }

  for (const offset of peak
    ? [0.5, 1, 1.5, 2.5, 3, 3.5, 3.75]
    : [0.5, 1.5, 2.5, 3.5]) {
    let previous = 0;
    voice(
      at + offset,
      0.09,
      peak ? 0.075 : 0.045,
      offset < 2 ? 0.46 : -0.46,
      (t) => {
        const next = noise();
        const bright = next - previous;
        previous = next;
        return bright * Math.exp(-t * 58);
      },
    );
  }
}

const pcm = new Float32Array(length * 2);
for (let i = 0; i < length; i++) {
  pcm[i * 2] = Math.tanh(left[i] * 1.34);
  pcm[i * 2 + 1] = Math.tanh(right[i] * 1.34);
}
const output = fileURLToPath(
  new URL("../apps/web/public/strait-run.mp3", import.meta.url),
);
const result = spawnSync(
  "ffmpeg",
  [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "f32le",
    "-ar",
    String(rate),
    "-ac",
    "2",
    "-i",
    "pipe:0",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "112k",
    "-metadata",
    "title=Strait Run",
    "-metadata",
    "artist=Hermes",
    output,
  ],
  { input: Buffer.from(pcm.buffer), stdio: ["pipe", "inherit", "inherit"] },
);
if (result.status !== 0)
  throw result.error ?? new Error("Soundtrack render failed");
