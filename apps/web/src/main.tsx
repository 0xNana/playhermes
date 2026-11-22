import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import "./styles.css";
import "./flight.css";

const legacyInvite =
  location.pathname === "/" &&
  new URLSearchParams(location.search).has("match");
const practice =
  /^\/practice\/?$/.test(location.pathname) ||
  (location.pathname === "/" && !legacyInvite);
const ranked = /^\/ranked\/?$/.test(location.pathname);
const Entry = practice
  ? lazy(() =>
      import("./arcade/ArcadePractice").then(({ ArcadePractice }) => ({
        default: ArcadePractice,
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
if (practice) document.title = "Hermes · Strait Run practice";
else if (ranked) document.title = "Hermes · Ranked flight";
else document.title = "Hermes · Confidential air combat";
createRoot(document.getElementById("root")!).render(
  <Suspense fallback={<main role="status">Loading Hermes…</main>}>
    <Entry />
  </Suspense>,
);
