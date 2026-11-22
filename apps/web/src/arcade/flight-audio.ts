import { useEffect, useRef, useState } from "react";

const preference = "hermes-flight-muted";
const musicPreference = "hermes-music-muted";
type Cue =
  | "launch"
  | "fire"
  | "hit"
  | "target"
  | "damage"
  | "wave"
  | "down"
  | "clear";

function createFlightAudio() {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);

  const music = context.createGain();
  music.gain.value = 0;
  music.connect(context.destination);
  const musicDownload = new AbortController();
  let musicBuffer: AudioBuffer | undefined;
  let musicLoad: Promise<void> | undefined;
  let musicSource: AudioBufferSourceNode | undefined;
  let musicMuted = true;
  let flying = false;
  let offset = 0;
  let startedAt = 0;

  function syncMusic() {
    const now = context.currentTime;
    if (musicMuted || !flying || musicDownload.signal.aborted) {
      if (musicSource && musicBuffer) {
        offset = (offset + now - startedAt) % musicBuffer.duration;
        music.gain.setTargetAtTime(0, now, 0.018);
        musicSource.stop(now + 0.075);
        musicSource = undefined;
      }
      return;
    }
    if (!musicBuffer) {
      musicLoad ??= fetch("/strait-run.mp3", { signal: musicDownload.signal })
        .then((response) => {
          if (!response.ok) throw new Error("Soundtrack unavailable");
          return response.arrayBuffer();
        })
        .then((bytes) => context.decodeAudioData(bytes))
        .then((buffer) => {
          musicBuffer = buffer;
          syncMusic();
        })
        .catch(() => {});
      return;
    }
    if (musicSource) return;
    const source = context.createBufferSource();
    source.buffer = musicBuffer;
    source.loop = true;
    source.connect(music);
    source.onended = () => source.disconnect();
    music.gain.setTargetAtTime(0.26, now, 0.05);
    source.start(now, offset);
    startedAt = now;
    musicSource = source;
  }

  const noiseBuffer = context.createBuffer(
    1,
    context.sampleRate,
    context.sampleRate,
  );
  const samples = noiseBuffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  const engine = context.createGain();
  engine.gain.value = 0;
  engine.connect(master);
  const turbine = context.createOscillator();
  turbine.type = "triangle";
  turbine.frequency.value = 68;
  turbine.connect(engine);
  turbine.start();

  const wind = context.createBufferSource();
  wind.buffer = noiseBuffer;
  wind.loop = true;
  const air = context.createBiquadFilter();
  air.type = "lowpass";
  air.frequency.value = 460;
  wind.connect(air).connect(engine);
  wind.start();

  function envelope(
    source: AudioScheduledSourceNode,
    output: AudioNode,
    duration: number,
    volume: number,
    delay = 0,
  ) {
    const start = context.currentTime + delay;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    output.connect(gain).connect(master);
    source.onended = () => {
      source.disconnect();
      output.disconnect();
      gain.disconnect();
    };
    source.start(start);
    source.stop(start + duration);
  }

  function tone(
    from: number,
    to: number,
    duration: number,
    volume: number,
    delay = 0,
  ) {
    const source = context.createOscillator();
    source.type = "triangle";
    source.frequency.setValueAtTime(from, context.currentTime + delay);
    source.frequency.exponentialRampToValueAtTime(
      to,
      context.currentTime + delay + duration,
    );
    envelope(source, source, duration, volume, delay);
  }

  function burst(from: number, to: number, duration: number, volume: number) {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(from, context.currentTime);
    filter.frequency.exponentialRampToValueAtTime(
      to,
      context.currentTime + duration,
    );
    source.connect(filter);
    envelope(source, filter, duration, volume);
  }

  const cues: Record<Cue, () => void> = {
    launch: () => tone(140, 330, 0.32, 0.12),
    fire: () => {
      burst(4300, 430, 0.09, 0.25);
      tone(165, 72, 0.085, 0.16);
    },
    hit: () => tone(760, 540, 0.09, 0.15),
    target: () => {
      burst(1700, 200, 0.3, 0.28);
      tone(125, 48, 0.24, 0.19);
    },
    damage: () => {
      burst(800, 170, 0.22, 0.35);
      tone(210, 90, 0.23, 0.19);
    },
    wave: () => {
      tone(440, 440, 0.12, 0.13);
      tone(660, 660, 0.18, 0.12, 0.13);
    },
    down: () => tone(285, 62, 0.6, 0.2),
    clear: () => {
      tone(392, 392, 0.24, 0.14);
      tone(523, 523, 0.27, 0.14, 0.11);
      tone(659, 659, 0.43, 0.14, 0.22);
    },
  };

  let muted = true;
  return {
    setMuted(value: boolean) {
      muted = value;
      master.gain.setTargetAtTime(value ? 0 : 0.6, context.currentTime, 0.012);
    },
    setFlying(value: boolean) {
      flying = value;
      engine.gain.setTargetAtTime(value ? 0.08 : 0, context.currentTime, 0.06);
      syncMusic();
    },
    setMusicMuted(value: boolean) {
      musicMuted = value;
      syncMusic();
    },
    play(cue: Cue) {
      if (!muted && context.state === "running") cues[cue]();
    },
    resume() {
      if (context.state !== "running") void context.resume().catch(() => {});
    },
    close() {
      musicDownload.abort();
      void context.close().catch(() => {});
    },
  };
}

export function useFlightAudio() {
  const bus = useRef<ReturnType<typeof createFlightAudio> | null>(null);
  const [muted, setMuted] = useState(() => readPreference(preference));
  const [musicMuted, setMusicMuted] = useState(() =>
    readPreference(musicPreference),
  );

  useEffect(
    () => () => {
      bus.current?.close();
      bus.current = null;
    },
    [],
  );

  function unlock(silent = muted, noMusic = musicMuted) {
    if ((silent && noMusic) || typeof AudioContext === "undefined") return;
    try {
      bus.current ??= createFlightAudio();
      bus.current.setMuted(silent);
      bus.current.setMusicMuted(noMusic);
      bus.current.resume();
    } catch {
      // Audio failure must not prevent a flight from starting.
    }
  }

  function toggle(flying: boolean) {
    const next = !muted;
    setMuted(next);
    if (next) bus.current?.setMuted(true);
    else {
      unlock(false);
      bus.current?.setFlying(flying);
    }
    savePreference(preference, next);
  }

  function toggleMusic(flying: boolean) {
    const next = !musicMuted;
    setMusicMuted(next);
    if (next) bus.current?.setMusicMuted(true);
    else {
      unlock(muted, false);
      bus.current?.setFlying(flying);
    }
    savePreference(musicPreference, next);
  }

  return { bus, muted, musicMuted, toggle, toggleMusic, unlock };
}

function readPreference(key: string) {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function savePreference(key: string, muted: boolean) {
  try {
    localStorage.setItem(key, muted ? "1" : "0");
  } catch {
    // Keep the preference for this screen when storage is unavailable.
  }
}

export type FlightAudio = ReturnType<typeof useFlightAudio>;
