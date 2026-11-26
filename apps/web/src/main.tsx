import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import "./styles.css";

const hasShop = Boolean(
  import.meta.env.VITE_RANKED_CONFIDENTIAL_SHOP_CONTRACT_ADDRESS ||
  import.meta.env.VITE_RANKED_SHOP_CONTRACT_ADDRESS,
);
const game = /^\/game\/?$/.test(location.pathname);
const practice = /^\/practice\/?$/.test(location.pathname);
const ranked = /^\/ranked(?:\/(?:duel|weekly))?\/?$/.test(location.pathname);
const leaderboard = /^\/leaderboard\/?$/.test(location.pathname);
const shop =
  /^\/shop\/?$/.test(location.pathname) ||
  (ranked && new URLSearchParams(location.search).has("shop"));
const docs = /^\/docs(?:\/|$)/.test(location.pathname);
const Entry = docs
  ? lazy(() => import("./docs/Docs"))
  : practice
    ? hasShop
      ? lazy(() =>
          import("./arcade/WalletPractice").then(({ WalletPractice }) => ({
            default: WalletPractice,
          })),
        )
      : lazy(() =>
          import("./arcade/ArcadePractice").then(({ ArcadePractice }) => ({
            default: ArcadePractice,
          })),
        )
    : ranked || shop || leaderboard
      ? lazy(() =>
          import("./ranked/RankedApp").then(({ RankedApp }) => ({
            default: () => (
              <RankedApp shopPage={shop} leaderboardPage={leaderboard} />
            ),
          })),
        )
      : lazy(() =>
          import("./landing/ArcadeLanding").then(({ ArcadeLanding }) => ({
            default: ArcadeLanding,
          })),
        );
if (docs) document.title = "Documentation · Hermes";
else if (practice) document.title = "Hermes · Strait Run practice";
else if (shop) document.title = "Aircraft Hangar · Hermes";
else if (leaderboard) document.title = "Leaderboard · Hermes";
else if (ranked) document.title = "Hermes · Play";
else document.title = "Hermes · Strait Run";
if (game) {
  location.replace("/ranked" + location.search + location.hash);
} else {
  createRoot(document.getElementById("root")!).render(
    <Suspense fallback={<main role="status">Loading Hermes…</main>}>
      <Entry />
    </Suspense>,
  );
}
