import type { AircraftAppearance } from "../ranked/cosmetics";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Crosshair,
  Music2,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  advanceFlightClock,
  createFlightClock,
  createMission,
  INPUT,
  MISSION_SECONDS,
  MISSION_TICKS,
  PILOT_HEALTH,
  PRACTICE_SEED,
  stepMission,
  TICK_RATE,
} from "@hermes/simulation";
import type { createFlightRenderer } from "./flight-renderer";
import { useFlightAudio, type FlightAudio } from "./flight-audio";
import {
  flightEnvironments,
  type FlightEnvironment,
} from "./flight-environments";
import { FlightHeader } from "./FlightHeader";
import "./arcade.css";

const flightKeys: Readonly<Record<string, number | undefined>> = {
  ArrowLeft: INPUT.left,
  KeyA: INPUT.left,
  ArrowRight: INPUT.right,
  KeyD: INPUT.right,
  ArrowUp: INPUT.up,
  KeyW: INPUT.up,
  ArrowDown: INPUT.down,
  KeyS: INPUT.down,
  Space: INPUT.fire,
};

type FlightView =
  | "briefing"
  | "starting"
  | "flying"
  | "paused"
  | "landed"
  | "error";

export function FlightStage({
  launch,
  onLaunch,
  seed = PRACTICE_SEED,
  onReplay,
  appearance,
  environment = flightEnvironments.blueHour,
  practiceOptions,
  launchDisabled = false,
  audio,
}: {
  launch: number;
  onLaunch: () => void;
  seed?: number;
  onReplay?: (frames: Uint8Array) => void;
  appearance?: AircraftAppearance;
  environment?: FlightEnvironment;
  practiceOptions?: ReactNode;
  launchDisabled?: boolean;
  audio: FlightAudio;
}) {
  const ranked = !!onReplay;
  const [view, setView] = useState<FlightView>(
    launch ? "starting" : "briefing",
  );
  const [mission, setMission] = useState(() => createMission(seed));
  const [error, setError] = useState("");
  const flightStatus = useRef(view);
  const command = useRef<(next: "flying" | "paused" | "landed") => void>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reticle = useRef<HTMLDivElement>(null);
  const resume = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLElement>(null);
  const { bus } = audio;

  useEffect(() => {
    if (!launch || !canvas.current || !reticle.current) return;
    const display = canvas.current;
    const sight = reticle.current;
    const pressed = new Set<string>();
    const clock = createFlightClock();
    const frames = onReplay && new Uint8Array(MISSION_TICKS);
    let current = createMission(seed);
    let previous = current;
    let renderer: ReturnType<typeof createFlightRenderer> | undefined;
    let frameId = 0;
    let lastTime: number | undefined;
    let closed = false;

    function change(next: FlightView) {
      flightStatus.current = next;
      setView(next);
      bus.current?.setFlying(next === "flying");
    }

    command.current = (next) => {
      if (
        flightStatus.current !== "flying" &&
        flightStatus.current !== "paused"
      )
        return;
      pressed.clear();
      change(next);
      if (next === "flying") lastTime = undefined;
      if (next === "landed") setMission(current);
    };

    function keydown(event: KeyboardEvent) {
      if (event.code === "Escape" && !event.repeat) {
        if (flightStatus.current === "flying") command.current?.("paused");
        else if (flightStatus.current === "paused") command.current?.("flying");
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (
        flightStatus.current !== "flying" ||
        flightKeys[event.code] === undefined
      )
        return;
      if (event.code === "Space" && event.target instanceof HTMLButtonElement)
        return;
      event.preventDefault();
      pressed.add(event.code);
    }

    function keyup(event: KeyboardEvent) {
      pressed.delete(event.code);
    }

    function interrupt() {
      pressed.clear();
      if (document.hidden && flightStatus.current === "flying")
        command.current?.("paused");
    }

    function contextLost(event: Event) {
      event.preventDefault();
      cancelAnimationFrame(frameId);
      setError(
        "The flight display lost its WebGL 2 connection. You can try again.",
      );
      change("error");
    }

    function frame(timestamp: number) {
      if (!renderer || closed || flightStatus.current === "error") return;
      const elapsed = lastTime === undefined ? 0 : timestamp - lastTime;
      lastTime = timestamp;
      if (flightStatus.current === "flying") {
        const beforeFrame = current;
        const alpha = advanceFlightClock(clock, elapsed, () => {
          previous = current;
          let input = 0;
          for (const key of pressed) input |= flightKeys[key] ?? 0;
          if (frames) frames[previous.tick] = input;
          current = stepMission(previous, input);
          return current.outcome === "flying";
        });
        renderer.draw(previous, current, alpha, elapsed);
        if (current.shots > beforeFrame.shots) bus.current?.play("fire");
        if (current.kills > beforeFrame.kills) bus.current?.play("target");
        else if (current.hits > beforeFrame.hits) bus.current?.play("hit");
        if (current.pilot.health < beforeFrame.pilot.health)
          bus.current?.play("damage");
        if (current.wave > beforeFrame.wave && current.wave > 1)
          bus.current?.play("wave");
        if (
          Math.floor(current.tick / 6) !== Math.floor(previousHudTick / 6) ||
          current.pilot.hitTick === current.tick
        ) {
          previousHudTick = current.tick;
          setMission(current);
        }
        if (current.outcome !== "flying") {
          command.current?.("landed");
          bus.current?.play(current.outcome === "complete" ? "clear" : "down");
          if (frames) onReplay?.(frames.subarray(0, current.tick));
          return;
        }
      }
      if (flightStatus.current !== "landed")
        frameId = requestAnimationFrame(frame);
    }
    let previousHudTick = 0;

    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", interrupt);
    document.addEventListener("visibilitychange", interrupt);
    display.addEventListener("webglcontextlost", contextLost);
    void import("./flight-renderer")
      .then(({ createFlightRenderer }) => {
        if (closed) return;
        renderer = createFlightRenderer(
          display,
          sight,
          environment,
          appearance,
        );
        renderer.draw(current, current, 1, 84);
        change("flying");
        if (document.hidden) command.current?.("paused");
        else bus.current?.play("launch");
        frameId = requestAnimationFrame(frame);
      })
      .catch((reason: unknown) => {
        if (closed) return;
        const unsupported =
          reason instanceof Error && reason.message.startsWith("WebGL 2");
        setError(
          unsupported
            ? reason.message
            : "The flight display could not start. Try again or check your browser’s graphics settings.",
        );
        change("error");
      });
    return () => {
      closed = true;
      cancelAnimationFrame(frameId);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", interrupt);
      document.removeEventListener("visibilitychange", interrupt);
      display.removeEventListener("webglcontextlost", contextLost);
      command.current = null;
      bus.current?.setFlying(false);
      renderer?.dispose();
    };
  }, [launch, seed, onReplay, appearance, environment, bus]);

  useEffect(() => {
    if (view === "flying" || view === "landed" || view === "error")
      stage.current?.focus();
    if (view === "paused") resume.current?.focus();
  }, [view]);

  const seconds = Math.max(
    0,
    MISSION_SECONDS - Math.floor(mission.tick / TICK_RATE),
  );
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const accuracy = mission.shots
    ? Math.floor((mission.hits * 100) / mission.shots)
    : 0;
  const soundButton = (
    <button
      type="button"
      className="arcade-secondary"
      aria-label="Sound effects"
      aria-pressed={!audio.muted}
      onClick={() => audio.toggle(view === "flying")}
    >
      {audio.muted ? (
        <VolumeX size={16} aria-hidden="true" />
      ) : (
        <Volume2 size={16} aria-hidden="true" />
      )}
      {audio.muted ? "Effects off" : "Effects on"}
    </button>
  );
  const musicButton = (
    <button
      type="button"
      className="arcade-secondary"
      aria-label="Music"
      aria-pressed={!audio.musicMuted}
      onClick={() => audio.toggleMusic(view === "flying")}
    >
      <Music2 size={16} aria-hidden="true" />
      {audio.musicMuted ? "Music off" : "Music on"}
    </button>
  );
  return (
    <section
      ref={stage}
      className={`flight-stage flight-stage--${view}`}
      style={
        view === "briefing" ? undefined : { backgroundImage: environment.sky }
      }
      aria-label={
        ranked ? "Strait Run ranked mission" : "Strait Run practice mission"
      }
      tabIndex={-1}
      data-testid="flight-stage"
      data-shots={mission.shots}
    >
      <canvas ref={canvas} className="flight-canvas" aria-hidden="true" />
      <div ref={reticle} className="flight-reticle" aria-hidden="true">
        <Crosshair size={28} strokeWidth={1.15} />
      </div>
      {view === "briefing" && (
        <div className="flight-brief">
          <p className="flight-kicker">
            <span /> Solo practice
          </p>
          <h1>
            Break the
            <br />
            formation.
          </h1>
          <p>
            Fly the strait, break up five enemy waves, and make it to
            extraction.
          </p>
          <div className="flight-brief-actions">
            <button
              className="arcade-primary"
              onClick={onLaunch}
              disabled={launchDisabled}
            >
              Launch practice <ArrowRight size={19} aria-hidden="true" />
            </button>
          </div>
          <div className="flight-brief-options">
            {practiceOptions}
            <div
              className="flight-audio-options"
              role="group"
              aria-label="Audio settings"
            >
              {soundButton}
              {musicButton}
            </div>
          </div>
        </div>
      )}
      {view === "starting" && (
        <p className="flight-notice" role="status">
          Preparing flight display…
        </p>
      )}
      {view === "flying" && (
        <>
          <div className="flight-hud">
            <div className="flight-hud-item">
              <span>Hull</span>
              <span
                className="flight-hull"
                role="meter"
                aria-label="Hull integrity"
                aria-valuenow={mission.pilot.health}
                aria-valuemin={0}
                aria-valuemax={PILOT_HEALTH}
              >
                {Array.from({ length: PILOT_HEALTH }, (_, i) => (
                  <i
                    key={i}
                    className={i < mission.pilot.health ? "intact" : ""}
                  />
                ))}
              </span>
            </div>
            <div className="flight-hud-item flight-hud-time">
              <span>Extraction</span>
              <strong role="timer">{time}</strong>
            </div>
            <div className="flight-hud-item flight-hud-score">
              <span>Score</span>
              <strong>
                {ranked ? "Private" : mission.score.toLocaleString("en-US")}
              </strong>
            </div>
          </div>
          <div
            className={`flight-hull-hit ${mission.tick - mission.pilot.hitTick < 13 ? "damaged" : ""}`}
            aria-hidden="true"
          />
          <div className="flight-toolbar">
            <div className="flight-waves">
              <span>Wave {Math.max(1, mission.wave)} / 5</span>
              <span className="flight-wave-track" aria-hidden="true">
                {Array.from({ length: 5 }, (_, i) => (
                  <i
                    key={i}
                    data-state={
                      i + 1 < mission.wave
                        ? "past"
                        : i + 1 === Math.max(1, mission.wave)
                          ? "active"
                          : undefined
                    }
                  />
                ))}
              </span>
            </div>
            {soundButton}
            {musicButton}
            <button onClick={() => command.current?.("paused")}>
              <Pause size={15} /> Pause flight
            </button>
            <button onClick={() => command.current?.("landed")}>
              {ranked ? "Abandon run" : "End practice"}
            </button>
          </div>
        </>
      )}
      {view === "paused" && (
        <div className="flight-dialog">
          <h1>Flight paused</h1>
          <button
            ref={resume}
            className="arcade-primary"
            onClick={() => {
              audio.unlock();
              command.current?.("flying");
            }}
          >
            Resume flight
          </button>
          {soundButton}
          {musicButton}
          <button
            className="arcade-secondary"
            onClick={() => command.current?.("landed")}
          >
            {ranked ? "Abandon run" : "End practice"}
          </button>
        </div>
      )}
      {view === "landed" && (
        <div className="flight-dialog">
          <p className="flight-kicker">
            <span /> {ranked ? "Ranked debrief" : "Practice debrief"}
          </p>
          <h1>
            {mission.outcome === "complete"
              ? "Extraction reached"
              : mission.outcome === "down"
                ? "Aircraft lost"
                : ranked
                  ? "Run abandoned"
                  : "Practice ended"}
          </h1>
          <dl className="flight-results">
            <div>
              <dt>Score</dt>
              <dd>
                {ranked ? "Private" : mission.score.toLocaleString("en-US")}
              </dd>
            </div>
            <div>
              <dt>Targets down</dt>
              <dd>{mission.kills}</dd>
            </div>
            <div>
              <dt>Accuracy</dt>
              <dd>{accuracy}%</dd>
            </div>
          </dl>
          {practiceOptions}
          {!ranked || mission.outcome === "flying" ? (
            <button
              className="arcade-primary"
              onClick={onLaunch}
              disabled={launchDisabled}
            >
              {!ranked && <RotateCcw size={17} />}{" "}
              {ranked ? "Back to lobby" : "Fly again"}
            </button>
          ) : null}
        </div>
      )}
      {view === "error" && (
        <div className="flight-dialog">
          <h1>Flight display unavailable</h1>
          <p role="alert">{error}</p>
          <button
            className="arcade-primary"
            onClick={onLaunch}
            disabled={launchDisabled}
          >
            {ranked ? "Back to lobby" : "Try again"}
          </button>
        </div>
      )}
    </section>
  );
}

export function ArcadePractice({
  appearance,
  wallet,
  aircraftStatus,
  launchDisabled = false,
}: {
  appearance?: AircraftAppearance;
  wallet?: ReactNode;
  aircraftStatus?: ReactNode;
  launchDisabled?: boolean;
}) {
  const audio = useFlightAudio();
  const [selectedEnvironment, setSelectedEnvironment] =
    useState<FlightEnvironment>(flightEnvironments.goldenHour);
  const [flight, setFlight] = useState({
    attempt: 0,
    environment: selectedEnvironment,
    appearance,
  });
  return (
    <main className="arcade-shell">
      <FlightHeader active="practice" wallet={wallet} />
      <FlightStage
        key={flight.attempt}
        launch={flight.attempt}
        audio={audio}
        onLaunch={() => {
          audio.unlock();
          setFlight(({ attempt }) => ({
            attempt: attempt + 1,
            environment: selectedEnvironment,
            appearance,
          }));
        }}
        environment={flight.environment}
        appearance={flight.appearance}
        launchDisabled={launchDisabled}
        practiceOptions={
          <>
            {aircraftStatus}
            <fieldset className="flight-environments">
              <legend>Practice environment</legend>
              {Object.values(flightEnvironments).map((option) => (
                <label className="flight-environment" key={option.name}>
                  <input
                    className="sr-only"
                    type="radio"
                    name="practice-environment"
                    checked={selectedEnvironment === option}
                    onChange={() => setSelectedEnvironment(option)}
                  />
                  <span
                    className="flight-environment-swatch"
                    style={{ backgroundImage: option.sky }}
                    aria-hidden="true"
                  />
                  {option.name}
                </label>
              ))}
            </fieldset>
          </>
        }
      />
      <footer className="arcade-controls" aria-label="Flight controls">
        <span>
          <kbd>WASD</kbd> or <kbd>↑ ← ↓ →</kbd> Steer
        </span>
        <span>
          <kbd>Space</kbd> Fire
        </span>
        <span>
          <kbd>Esc</kbd> Pause
        </span>
        <span className="arcade-controls-mode">
          Solo practice · No wallet needed
        </span>
      </footer>
    </main>
  );
}
