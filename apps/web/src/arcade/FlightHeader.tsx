import type { ReactNode } from "react";
import { HermesBrand } from "../components/HermesBrand";

const sections = [
  { id: "game", href: "/game", label: "Game" },
  { id: "practice", href: "/practice", label: "Practice" },
  { id: "ranked", href: "/ranked", label: "Compete" },
] as const;

export function FlightHeader({
  active,
  wallet,
}: {
  active: (typeof sections)[number]["id"];
  wallet?: ReactNode;
}) {
  return (
    <header className="arcade-header">
      <HermesBrand />
      <nav aria-label="Game navigation">
        {sections.map(({ id, href, label }) => (
          <a
            key={id}
            href={href}
            aria-current={id === active ? "page" : undefined}
          >
            {label}
          </a>
        ))}
      </nav>
      {wallet && <div className="arcade-header-wallet">{wallet}</div>}
    </header>
  );
}
