import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import "./styles.css";
const game = /^\/game\/?$/.test(location.pathname);
const practice = /^\/practice\/?$/.test(location.pathname);
const ranked = /^\/ranked(?:\/(?:duel|weekly))?\/?$/.test(location.pathname);
const docs = /^\/docs(?:\/|$)/.test(location.pathname);
const Entry = docs
  ? lazy(() => import("./docs/Docs"))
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
          import("./landing/ArcadeLanding").then(({ ArcadeLanding }) => ({
            default: ArcadeLanding,
          })),
        );
if (docs) document.title = "Documentation · Hermes";
else if (game) document.title = "Play Hermes · Strait Run";
else if (practice) document.title = "Hermes · Strait Run practice";
else if (ranked) document.title = "Hermes · Compete";
else document.title = "Hermes · Strait Run";
createRoot(document.getElementById("root")!).render(
  <Suspense fallback={<main role="status">Loading Hermes…</main>}>
    <Entry />
  </Suspense>,
);
