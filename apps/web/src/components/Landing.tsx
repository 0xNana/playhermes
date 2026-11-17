import { ArrowUpRight, LockKeyhole, Radar, ShieldCheck } from "lucide-react";
import { Aircraft } from "./Aircraft";
export function Landing({ enter }: { enter: () => void }) {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">ZAMA PROTOCOL / CONFIDENTIAL GAMING</p>
          <h1>
            See the aircraft.
            <br />
            <span>Fear the unknown.</span>
          </h1>
          <p className="lede">
            A tactical duel where position is public.
            <br />
            Your capabilities are your secret.
          </p>
          <button className="primary large" onClick={enter}>
            ENTER AIRSPACE <ArrowUpRight size={20} />
          </button>
          <p className="micro">01 VS 01 · ENCRYPTED STRATEGY · NO STAKING</p>
        </div>
        <div className="hero-radar" aria-hidden="true">
          <div className="radar-circle" />
          <div className="radar-sweep" />
          <div className="hero-plane">
            <Aircraft />
          </div>
          <span className="contact-label">
            CONTACT 01
            <br />
            <b>CAPABILITIES ENCRYPTED</b>
          </span>
          <span className="radar-caption">SECTOR 07 / UNKNOWN STRENGTH</span>
        </div>
      </section>
      <section className="briefing" id="briefing">
        <div>
          <p className="eyebrow">MISSION BRIEF / 120 SECONDS</p>
          <h2>Information is your best weapon.</h2>
        </div>
        <div className="brief-grid">
          {[
            [
              LockKeyhole,
              "01 / Conceal",
              "Allocate 24 points across armor, stealth, ECM, weapons and ammunition. Encrypt your loadout before takeoff.",
            ],
            [
              Radar,
              "02 / Investigate",
              "Move one square or altitude band each turn. Scan to earn a private lock; movement breaks both firing solutions.",
            ],
            [
              ShieldCheck,
              "03 / Engage",
              "Fire at a public contact. The contract computes encrypted damage, then verifies a minimal continue-or-winner result.",
            ],
          ].map(([Icon, title, body]) => {
            const I = Icon as typeof Radar;
            return (
              <article key={String(title)}>
                <I />
                <h3>{String(title)}</h3>
                <p>{String(body)}</p>
              </article>
            );
          })}
        </div>
      </section>
      <Education />
    </>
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
