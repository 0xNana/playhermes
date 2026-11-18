import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  ArrowDown,
  ArrowRight,
  Check,
  Copy,
  LockKeyhole,
  Radio,
  Wallet,
} from "lucide-react";
import {
  CHAIN_ID,
  CLASSES,
  parseMatchId,
  shortAddress,
  validLoadout,
  type Loadout,
} from "@cipherskies/shared";
import { useState } from "react";
import type { GameController } from "../use-game";

export function MatchLobby({
  matchId,
  game,
  classId,
  open,
  share,
  copied,
  loadout,
  now,
}: {
  matchId?: bigint;
  game: GameController;
  classId: number;
  open: (id: bigint) => void;
  share: () => Promise<void>;
  copied: string;
  loadout: Loadout;
  now: number;
}) {
  const [joinId, setJoinId] = useState("");
  const match = game.match.data;
  const blocked = !game.permitted || game.pending;
  const expired = !!match && now > Number(match.deadline);
  const canJoin = !!match && game.pilot < 0 && BigInt(match.pilots[1]) === 0n;
  const ownReady = !!match?.aircraft[game.pilot]?.ready;
  const bothReady = !!match?.aircraft.every((pilot) => pilot.ready);

  const status = !matchId
    ? "Create a match to get an invite link, or open a match using its ID."
    : expired
      ? "The lobby is closed to new actions."
      : !match
        ? game.match.isError
          ? "This match could not be loaded."
          : "Waiting for public match state."
        : canJoin
          ? "Choose your aircraft, then join the open pilot slot."
          : game.pilot < 0
            ? "Both pilot slots are taken. You can follow the match here."
            : bothReady
              ? "Both loadouts are encrypted. Either pilot can launch."
              : ownReady
                ? "Your loadout is sealed. Share the link or wait for your rival to get ready."
                : "Allocate your points, then encrypt your loadout to mark yourself ready.";

  return (
    <section className="lobby panel" aria-labelledby="lobby-title">
      <div className="lobby-title">
        <Radio size={20} aria-hidden="true" />
        <h2 id="lobby-title">
          {matchId ? `Airspace ${matchId}` : "Match setup"}
        </h2>
      </div>
      <p>{status}</p>

      {match && (
        <ul className="pilot-roster" aria-label="Pilot roster">
          {match.pilots.map((pilot, i) => {
            const vacant = BigInt(pilot) === 0n;
            const ready = match.aircraft[i].ready;
            return (
              <li className={`pilot-row ${ready ? "ready" : ""}`} key={i}>
                <span className="pilot-slot" aria-hidden="true">
                  {i + 1}
                </span>
                <span>
                  <strong>{i === game.pilot ? "You" : `Pilot ${i + 1}`}</strong>
                  <small>{vacant ? "Open seat" : shortAddress(pilot)}</small>
                </span>
                <b>{ready ? "Ready" : vacant ? "Open" : "Loadout pending"}</b>
              </li>
            );
          })}
        </ul>
      )}

      <div className="lobby-actions">
        {!game.address && (
          <ConnectButton.Custom>
            {({ mounted, openConnectModal }) => (
              <button
                type="button"
                onClick={openConnectModal}
                disabled={!mounted}
              >
                <Wallet size={16} /> Connect wallet
              </button>
            )}
          </ConnectButton.Custom>
        )}
        {game.address &&
          game.chainId === CHAIN_ID &&
          game.deployment.isLoading && (
            <p className="lobby-pending" role="status">
              Checking the Sepolia deployment…
            </p>
          )}
        {(!matchId || canJoin) && !expired && (
          <div className="lobby-airframe">
            <span>Selected aircraft</span>
            <a href="#flight-configuration">
              {CLASSES[classId].name} <ArrowDown size={13} />
            </a>
          </div>
        )}
        {!matchId && (
          <>
            <button
              className="primary"
              disabled={blocked}
              onClick={async () => {
                const id = await game.create(classId);
                if (id) open(id);
              }}
            >
              Create match <ArrowRight size={17} />
            </button>
            <form
              className="invite-form"
              onSubmit={(e) => {
                e.preventDefault();
                const id = parseMatchId(joinId.trim());
                if (id) open(id);
              }}
            >
              <label>
                Match ID
                <input
                  inputMode="numeric"
                  placeholder="Enter invite match ID"
                  value={joinId}
                  onChange={(e) => setJoinId(e.target.value)}
                />
              </label>
              <button disabled={!parseMatchId(joinId.trim())}>
                Open airspace
              </button>
            </form>
            <p className="lobby-fees">Sepolia test ETH for gas. No deposit.</p>
          </>
        )}
        {canJoin && !expired && (
          <button
            className="primary"
            disabled={blocked}
            onClick={() => void game.join(classId)}
          >
            Join with selected aircraft <ArrowRight size={17} />
          </button>
        )}
        {match && game.pilot >= 0 && !ownReady && !expired && (
          <>
            <a className="lobby-edit" href="#private-loadout">
              Edit private allocation <ArrowDown size={13} />
            </a>
            <button
              className="primary"
              disabled={blocked || !validLoadout(loadout)}
              onClick={() => void game.commit(loadout)}
            >
              <LockKeyhole size={16} /> Encrypt &amp; deploy loadout
            </button>
          </>
        )}
        {bothReady && game.pilot >= 0 && !expired && (
          <button
            className="primary"
            disabled={blocked}
            onClick={() => void game.start()}
          >
            Launch match <ArrowRight size={17} />
          </button>
        )}
        {match && (
          <button onClick={() => void share()}>
            {copied === "Invite link copied" ? (
              <Check size={16} />
            ) : (
              <Copy size={16} />
            )}
            Copy challenge link
          </button>
        )}
        <span role="status" className="share-feedback">
          {copied}
        </span>
      </div>
    </section>
  );
}
