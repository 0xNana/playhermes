import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type Cue =
  | "online"
  | "select"
  | "move"
  | "scan"
  | "primary"
  | "secondary"
  | "ready"
  | "victory"
  | "debrief";
export type PlayCue = (cue: Cue) => void;

function createSound() {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  master.gain.value = 0.42;
  master.connect(limiter).connect(ctx.destination);

  // Short, filtered noise layers add texture to the synthesized tones.
  const grit = ctx.createBuffer(
    1,
    Math.ceil(ctx.sampleRate * 0.6),
    ctx.sampleRate,
  );
  const samples = grit.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  function envelope(at: number, length: number, volume: number) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, at);
    gain.gain.exponentialRampToValueAtTime(
      volume,
      at + Math.min(0.018, length / 3),
    );
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    gain.connect(master);
    return gain;
  }

  function play(cue: Cue) {
    if (ctx.state !== "running") return;
    const start = ctx.currentTime + 0.015;
    function tone(
      from: number,
      to: number,
      length: number,
      volume: number,
      wave: OscillatorType = "sine",
      offset = 0,
    ) {
      const at = start + offset;
      const oscillator = ctx.createOscillator();
      const gain = envelope(at, length, volume);
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(from, at);
      oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
      oscillator.connect(gain);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
      oscillator.start(at);
      oscillator.stop(at + length);
    }
    function texture(
      from: number,
      to: number,
      length: number,
      volume: number,
      offset = 0,
    ) {
      const at = start + offset;
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain = envelope(at, length, volume);
      source.buffer = grit;
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(from, at);
      filter.frequency.exponentialRampToValueAtTime(to, at + length);
      source.connect(filter).connect(gain);
      source.onended = () => {
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
      source.start(at);
      source.stop(at + length);
    }
    switch (cue) {
      case "select":
        tone(620, 530, 0.075, 0.085, "triangle");
        break;
      case "online":
        tone(220, 330, 0.22, 0.1, "triangle");
        tone(494, 660, 0.27, 0.11, "sine", 0.12);
        break;
      case "move":
        texture(190, 640, 0.32, 0.17);
        tone(68, 125, 0.28, 0.15, "triangle");
        break;
      case "scan":
        tone(180, 680, 0.42, 0.12, "sine");
        tone(880, 620, 0.3, 0.16, "sine", 0.12);
        tone(1120, 900, 0.22, 0.085, "sine", 0.32);
        break;
      case "primary":
        tone(175, 58, 0.23, 0.21, "triangle");
        texture(3300, 230, 0.26, 0.23);
        break;
      case "secondary":
        tone(360, 105, 0.38, 0.14, "triangle");
        texture(4500, 420, 0.46, 0.18, 0.06);
        tone(92, 38, 0.36, 0.19, "sine", 0.07);
        break;
      case "ready":
        tone(440, 440, 0.15, 0.11);
        tone(660, 660, 0.18, 0.11, "sine", 0.14);
        break;
      case "victory":
        [330, 440, 554, 660].forEach((hz, i) =>
          tone(hz, hz, 0.32, 0.105, "triangle", i * 0.12),
        );
        break;
      case "debrief":
        [330, 277, 220].forEach((hz, i) =>
          tone(hz, hz, 0.28, 0.105, "triangle", i * 0.13),
        );
        break;
    }
  }

  return {
    resume: async () => {
      await ctx.resume();
      if (ctx.state !== "running") throw new Error("Audio unavailable");
      master.gain.setTargetAtTime(0.42, ctx.currentTime, 0.015);
    },
    mute: () => master.gain.setTargetAtTime(0, ctx.currentTime, 0.015),
    close: () => {
      void ctx.close().catch(() => undefined);
    },
    play,
  };
}

function useSoundEngine() {
  const engine = useRef<ReturnType<typeof createSound> | null>(null);
  const [mode, setMode] = useState<"off" | "starting" | "on" | "unavailable">(
    "off",
  );
  const enabled = useRef(false);

  useEffect(
    () => () => {
      enabled.current = false;
      engine.current?.close();
      engine.current = null;
    },
    [],
  );

  const play: PlayCue = useCallback((cue) => {
    if (enabled.current) engine.current?.play(cue);
  }, []);

  async function toggle() {
    if (mode === "starting") return;
    if (enabled.current) {
      enabled.current = false;
      engine.current?.mute();
      setMode("off");
      return;
    }
    try {
      engine.current ??= createSound();
      const sound = engine.current;
      setMode("starting");
      await sound.resume();
      if (sound !== engine.current) return;
      enabled.current = true;
      setMode("on");
      sound.play("online");
    } catch {
      if (engine.current) {
        engine.current.close();
        engine.current = null;
      }
      setMode("unavailable");
    }
  }
  return { mode, toggle, play };
}

const SoundContext = createContext<ReturnType<typeof useSoundEngine> | null>(
  null,
);

export function SoundProvider({ children }: { children: ReactNode }) {
  const sound = useSoundEngine();
  return createElement(SoundContext.Provider, { value: sound }, children);
}

export function useSound() {
  const sound = useContext(SoundContext);
  if (!sound) throw new Error("Game sound requires SoundProvider");
  return sound;
}
