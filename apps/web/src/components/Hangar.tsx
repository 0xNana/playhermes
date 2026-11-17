import { LockKeyhole } from "lucide-react";
import {
  CLASSES,
  BUDGET,
  STAT_NAMES,
  validLoadout,
  type Loadout,
} from "@cipherskies/shared";
import { Aircraft } from "./Aircraft";
export function Hangar({
  classId,
  setClass,
  loadout,
  setLoadout,
  locked,
  classLocked = false,
  committed = false,
}: {
  classId: number;
  setClass: (v: number) => void;
  loadout: Loadout;
  setLoadout: (v: Loadout) => void;
  locked: boolean;
  classLocked?: boolean;
  committed?: boolean;
}) {
  const used = loadout.reduce((a, b) => a + b, 0);
  const remaining = BUDGET - used;
  return (
    <section className="hangar">
      <div className="section-heading">
        <div>
          <p className="eyebrow">PRIVATE HANGAR</p>
          <h2>Configure your advantage.</h2>
        </div>
        <span className="tag">
          <LockKeyhole size={13} />{" "}
          {committed ? "COMMITTED ONCHAIN" : "LOCAL UNTIL ENCRYPTED"}
        </span>
      </div>
      <div className="hangar-grid">
        <div className="airframe">
          <div className="airframe-art">
            <Aircraft spectre={classId === 1} />
          </div>
          <p className="eyebrow">{CLASSES[classId].code}</p>
          <h2>{CLASSES[classId].name}</h2>
          <p className="airframe-role">{CLASSES[classId].role}</p>
          <p>{CLASSES[classId].description}</p>
          <div className="class-options">
            {CLASSES.map((c, i) => (
              <button
                aria-pressed={classId === i}
                disabled={locked || classLocked}
                className={classId === i ? "selected" : ""}
                key={c.name}
                onClick={() => setClass(i)}
              >
                <b>{c.name}</b>
                <small>{c.advantage}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="allocation">
          {committed ? (
            <>
              <LockKeyhole size={30} />
              <h3>Loadout committed.</h3>
              <p>
                Your capabilities are encrypted. These sliders no longer
                represent editable state. Launch when both pilots are ready,
                then decrypt your private telemetry on the battlefield.
              </p>
            </>
          ) : (
            <>
              <div className="budget">
                <div>
                  <p className="eyebrow">
                    PRIVATE ALLOCATION / SIX CAPABILITIES
                  </p>
                  <h3>Encrypted capabilities</h3>
                </div>
                <strong className={used > BUDGET ? "danger" : ""}>
                  {used}
                  <small> / {BUDGET} PT</small>
                </strong>
              </div>
              <div
                className={`budget-meter ${used > BUDGET ? "over-budget" : ""}`}
                role="progressbar"
                aria-label="Loadout points allocated"
                aria-valuenow={Math.min(used, BUDGET)}
                aria-valuemin={0}
                aria-valuemax={BUDGET}
              >
                <i
                  style={{ width: `${Math.min(100, (used / BUDGET) * 100)}%` }}
                />
              </div>
              {STAT_NAMES.map((name, i) => (
                <label className="stat-slider" key={name}>
                  <span>
                    {name}
                    <b>{loadout[i]}</b>
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="8"
                    step="1"
                    value={loadout[i]}
                    disabled={locked}
                    onChange={(e) => {
                      const next = [...loadout] as Loadout;
                      next[i] = Number(e.target.value);
                      setLoadout(next);
                    }}
                  />
                </label>
              ))}
              <p className={validLoadout(loadout) ? "muted" : "danger"}>
                {validLoadout(loadout)
                  ? remaining === 0
                    ? "Budget allocated. Lower one stat to raise another."
                    : `${remaining} points remaining. Your allocation stays local until you encrypt it.`
                  : "Over budget. Reduce your allocation before encryption."}
              </p>
              <p className="micro">
                24 starting health · 0–8 per capability · class is public · only
                your wallet can decrypt committed stats
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
