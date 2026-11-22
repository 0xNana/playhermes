import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import "./styles.css";
import "./flight.css";

const legacyInvite =
  location.pathname === "/" &&
  new URLSearchParams(location.search).has("match");
const home = location.pathname === "/" && !legacyInvite;
const game = /^\/game\/?$/.test(location.pathname);
const practice = /^\/practice\/?$/.test(location.pathname);
const ranked = /^\/ranked\/?$/.test(location.pathname);
const Entry = home
  ? lazy(() =>
      import("./landing/ArcadeLanding").then(({ ArcadeLanding }) => ({
        default: ArcadeLanding,
      })),
    )
  : game || practice
    ? lazy(() =>
        import("./arcade/ArcadePractice").then(({ ArcadePractice }) => ({
          default: () => <ArcadePractice gameEntry={game} />,
        })),
      )
    : ranked
      ? lazy(() =>
          import("./ranked/RankedApp").then(({ RankedApp }) => ({
            default: RankedApp,
          })),
        )
      : lazy(() =>
          import("./App").then(({ TacticalApp }) => ({ default: TacticalApp })),
        );
if (home) document.title = "Hermes · Strait Run";
else if (game) document.title = "Play Hermes · Strait Run";
else if (practice) document.title = "Hermes · Strait Run practice";
else if (ranked) document.title = "Hermes · Ranked flight";
else document.title = "Hermes · Confidential air combat";
createRoot(document.getElementById("root")!).render(
  <Suspense fallback={<main role="status">Loading Hermes…</main>}>
    <Entry />
  </Suspense>,
);
