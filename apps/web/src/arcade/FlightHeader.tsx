import { HermesBrand } from "../components/HermesBrand";

const sections = [
  { id: "game", href: "/game", label: "Game" },
  { id: "practice", href: "/practice", label: "Practice" },
  { id: "ranked", href: "/ranked", label: "Ranked" },
] as const;

export function FlightHeader({
  active,
}: {
  active: (typeof sections)[number]["id"];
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
    </header>
  );
}
