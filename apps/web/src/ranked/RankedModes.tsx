import { Swords, Trophy } from "lucide-react";
import { RankedHeading } from "./RankedHeading";

const modes = [
  {
    title: "Pilot Duel",
    description:
      "Invite one pilot. Fly the same mission on your own time and see who scores higher.",
    action: "Enter Pilot Duel",
    href: "/ranked/duel",
    Icon: Swords,
  },
  {
    title: "Weekly Challenge",
    description:
      "Fly this week’s mission, improve your personal best, and aim for the podium.",
    action: "Enter Weekly Challenge",
    href: "/ranked/weekly",
    Icon: Trophy,
  },
];

export function RankedModes() {
  return (
    <section className="ranked-lobby">
      <RankedHeading title="Compete">
        <p>Choose a competition. Entry is free.</p>
      </RankedHeading>
      <div className="ranked-grid ranked-mode-cards">
        {modes.map(({ title, description, action, href, Icon }) => (
          <section key={href} className="ranked-panel">
            <Icon size={28} aria-hidden="true" />
            <h2>{title}</h2>
            <p>{description}</p>
            <a className="arcade-primary" href={href}>
              {action}
            </a>
          </section>
        ))}
      </div>
    </section>
  );
}
