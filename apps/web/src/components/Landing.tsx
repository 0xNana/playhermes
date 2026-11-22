import {
  ArrowDown,
  ArrowRight,
  LockKeyhole,
  Radar,
  ShieldCheck,
} from "lucide-react";
import type { PlayCue } from "../sound";
import { RadarDrill } from "./RadarDrill";

const missionSteps = [
  {
    Icon: LockKeyhole,
    title: "Build your loadout",
    body: "Pick an airframe and spend up to 24 points. Your opponent sees the aircraft class, while your build stays encrypted.",
  },
  {
    Icon: Radar,
    title: "Read the airspace",
    body: "Move, scan, or fire once per turn. A scan can earn a private lock for your next shot.",
  },
  {
    Icon: ShieldCheck,
    title: "Verify the outcome",
    body: "The contract resolves fire using encrypted stats and randomness. A signed result advances the match or confirms a winner.",
  },
];

export function Landing({ enter, play }: { enter: () => void; play: PlayCue }) {
  return (
    <main className="landing">
      <section
        className="hero"
        aria-labelledby="launch-title"
        onPointerMove={(event) => {
          if (event.pointerType !== "mouse") return;
          const field = event.currentTarget;
          const bounds = field.getBoundingClientRect();
          field.style.setProperty(
            "--pan-x",
            `${((event.clientX - bounds.left) / bounds.width - 0.5) * 18}px`,
          );
          field.style.setProperty(
            "--pan-y",
            `${((event.clientY - bounds.top) / bounds.height - 0.5) * 12}px`,
          );
        }}
        onPointerLeave={(event) => {
          event.currentTarget.style.removeProperty("--pan-x");
          event.currentTarget.style.removeProperty("--pan-y");
        }}
      >
        <picture className="hero-art" aria-hidden="true">
          <source
            media="(max-width: 760px)"
            srcSet="/art/airspace-small.webp"
          />
          <img
            src="/art/airspace.webp"
            alt=""
            width={1536}
            height={1024}
            fetchPriority="high"
          />
        </picture>
        <div className="hero-hud" aria-hidden="true">
          <span className="hero-reticle">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="hero-hud-readout">
            <Radar size={15} /> AIRCRAFT IN SIGHT
          </span>
        </div>
        <div className="hero-copy">
          <p className="eyebrow">1V1 TACTICAL AIR COMBAT</p>
          <h1 id="launch-title">
            See the aircraft.
            <br />
            <span>Fear the unknown.</span>
          </h1>
          <p className="lede">
            Challenge a friend or face the Hermes bot. Track your rival on
            public radar while your loadout and scan results stay private.
          </p>
          <div className="hero-actions">
            <button className="primary large" onClick={enter}>
              Enter airspace <ArrowRight size={20} />
            </button>
            <a href="#radar-drill" onClick={() => play("select")}>
              Try radar drill <ArrowDown size={15} />
            </a>
            <a href="/practice">
              Fly arcade practice <ArrowRight size={15} />
            </a>
          </div>
          <p className="hero-platform">
            <LockKeyhole size={14} /> Powered by Zama on Ethereum Sepolia
          </p>
        </div>
      </section>
      <RadarDrill enter={enter} play={play} />
      <section className="briefing" id="briefing">
        <h2>How a match works</h2>
        <ol className="brief-grid">
          {missionSteps.map(({ Icon, title, body }, index) => (
            <li key={title}>
              <span className="brief-icon">
                <Icon size={20} aria-hidden="true" />
              </span>
              <div>
                <h3>
                  {index + 1}. {title}
                </h3>
                <p>{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <Education />
    </main>
  );
}
export function Education() {
  return (
    <section className="education">
      <p className="eyebrow">WHY FHE MATTERS / HYPOTHETICAL COMPARISON</p>
      <h2>Same coordinates. A different game.</h2>
      <div className="compare">
        <article>
          <span className="tag">TRANSPARENT STATE</span>
          <h3>Enemy: armor 8 · ammo 1 · ECM 0</h3>
          <p>
            You know exactly when to rush and when they cannot fight back.
            Reading the chain solves the uncertainty.
          </p>
        </article>
        <article>
          <span className="tag cyan">CONFIDENTIAL STATE</span>
          <h3>Enemy: armor ▰▰ · ammo ▰▰ · ECM ▰▰</h3>
          <p>
            Is that retreat a trap? Spend a turn scanning, close the distance,
            or risk a blind shot. The chain computes without revealing the
            capabilities.
          </p>
        </article>
      </div>
      <p className="micro">
        Illustration only. These values are never read from a live opponent.
      </p>
    </section>
  );
}
