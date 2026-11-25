import { ArrowRight, Swords, Trophy } from "lucide-react";

const modes = [
  {
    title: "Pilot Duel",
    detail: "Head-to-head",
    description:
      "Invite a rival and fly the same course on your own time. The higher score wins.",
    action: "Enter Pilot Duel",
    href: "/ranked/duel",
    art: "duel",
    Icon: Swords,
  },
  {
    title: "Weekly Challenge",
    detail: "Top 3 podium",
    description:
      "Fly the weekly course and improve your personal best. Standings go live after the score window closes.",
    action: "Enter Weekly Challenge",
    href: "/ranked/weekly",
    art: "weekly",
    Icon: Trophy,
  },
];

export function RankedModes() {
  return (
    <section
      className="ranked-lobby compete-lobby"
      aria-labelledby="compete-heading"
    >
      <header className="compete-heading">
        <h1 id="compete-heading">Play</h1>
        <p>Pick a mode. Entry is free and your exact score stays private.</p>
      </header>
      <div className="compete-modes">
        {modes.map(
          ({ title, detail, description, action, href, art, Icon }) => (
            <section key={href} className={`compete-card compete-card--${art}`}>
              <div className="compete-card-art" aria-hidden="true" />
              <div className="compete-card-copy">
                <p className="compete-card-detail">
                  <Icon size={17} aria-hidden="true" /> {detail}
                </p>
                <h2>{title}</h2>
                <p>{description}</p>
                <a className="arcade-primary" href={href}>
                  {action} <ArrowRight size={18} aria-hidden="true" />
                </a>
              </div>
            </section>
          ),
        )}
      </div>
    </section>
  );
}
