// Test-only presentation fixture. Never imported into the production app.
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Battlefield } from "../src/components/Battlefield";
import type { GameController } from "../src/use-game";
import "../src/styles.css";
import "../src/flight.css";
function Fixture() {
  const [action, setAction] = useState("none");
  const params = new URLSearchParams(location.search);
  const status = Number(params.get("status") || 1);
  const game = {
    match: {
      data: {
        pilots: [
          "0x1111111111111111111111111111111111111111",
          "0x2222222222222222222222222222222222222222",
        ],
        aircraft: [
          { x: 4, y: 5, altitude: 1, facing: 1, classId: 0, ready: true },
          params.has("stacked")
            ? { x: 4, y: 5, altitude: 2, facing: 3, classId: 1, ready: true }
            : { x: 7, y: 6, altitude: 1, facing: 3, classId: 1, ready: true },
        ],
        status,
        turn: 5,
        activePilot: params.has("opponent") ? 1 : 0,
        deadline: Math.floor(Date.now() / 1000) + 45,
      },
    },
    pilot: params.has("spectator") ? -1 : 0,
    permitted: true,
    pending: params.has("pending"),
    logs: {
      data:
        params.has("confirmed") && action === "scan"
          ? [
              {
                transactionHash: "fixture-scan",
                logIndex: 0,
                args: { pilot: 0, turn: 5, kind: 1, x: 4, y: 5, altitude: 1 },
              },
            ]
          : [],
    },
    intel: params.has("staleIntel") ? [99, 99, 99, 99, 99, 99] : undefined,
    move: () => setAction("move"),
    scan: () => setAction("scan"),
    engage: () => setAction("engage"),
    decrypt: () => setAction("decrypt"),
    settle: () => setAction("settle"),
    refresh: () => setAction("refresh"),
  } as unknown as GameController;
  return (
    <main>
      <p>TEST FIXTURE / PUBLIC PRESENTATION ONLY / NOT AN ONCHAIN MATCH</p>
      <p role="status">Requested: {action}</p>
      <Battlefield game={game} now={Math.floor(Date.now() / 1000)} />
    </main>
  );
}
createRoot(document.getElementById("fixture")!).render(<Fixture />);
