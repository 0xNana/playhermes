import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Flag,
  Plane,
  Trophy,
} from "lucide-react";
import { HermesBrand } from "../components/HermesBrand";
import "./landing.css";

const modes = [
  {
    title: "Solo practice",
    description: "Five enemy waves. Fly free without a wallet.",
    href: "/practice",
    Icon: Plane,
  },
  {
    title: "Ranked challenge",
    description: "Invite a pilot and fly the same mission on Sepolia.",
    href: "/ranked",
    Icon: Flag,
  },
  {
    title: "Weekly leaderboard",
    description: "Set a personal best and compete for a verified Top 3.",
    href: "/ranked?week=latest",
    Icon: Trophy,
  },
];

export function ArcadeLanding() {
  return (
    <div className="hermes-home">
      <header className="home-nav">
        <div className="home-width home-nav-inner">
          <HermesBrand />
          <nav className="home-nav-links" aria-label="Main navigation">
            <a href="#mission">Mission</a>
            <a href="/ranked">Ranked</a>
            <a href="/ranked?week=latest">Leaderboard</a>
          </nav>
          <a href="/game" className="home-play home-play-small">
            Play Now <ArrowUpRight size={18} aria-hidden="true" />
          </a>
        </div>
      </header>
      <main>
        <section className="home-hero" aria-labelledby="home-title">
          <picture className="home-hero-art">
            <source
              media="(max-width: 600px)"
              srcSet="/art/strait-run-hero-mobile.webp"
            />
            <img
              src="/art/strait-run-hero.webp"
              alt=""
              width={1672}
              height={941}
              fetchPriority="high"
            />
          </picture>

          <div className="home-width home-hero-content">
            <div className="home-hero-copy">
              <p className="home-kicker">Confidential air combat</p>
              <h1 id="home-title">Hermes</h1>
              <p className="home-lead">
                Fly Strait Run. Challenge another pilot. Keep your exact score
                encrypted.
              </p>
              <div className="home-hero-actions">
                <a href="/game" className="home-play">
                  Play Now <ArrowUpRight size={22} aria-hidden="true" />
                </a>
                <a href="#mission" className="home-mission-link">
                  Mission briefing <ArrowDown size={17} aria-hidden="true" />
                </a>
              </div>
            </div>
            <div className="home-hero-details">
              <span>
                Strait Run <i aria-hidden="true" /> 75-second sorties
              </span>
              <span>Powered by Zama on Sepolia</span>
            </div>
          </div>
        </section>

        <section
          id="mission"
          className="home-mission"
          aria-labelledby="mission-title"
        >
          <div className="home-width">
            <div className="home-mission-grid">
              <div className="home-mission-copy">
                <p className="home-kicker">The mission</p>
                <h2 id="mission-title">
                  One course.
                  <br />
                  Two pilots.
                </h2>
                <p>
                  Break through five enemy waves and make it to extraction. In
                  ranked play, both pilots fly the same course on their own
                  time. The contract publishes the proof-verified winner or
                  draw.
                </p>
              </div>
              <figure className="home-mission-view">
                <img
                  src="/art/strait-run-flight.webp"
                  alt="A pilot aircraft flying through the Strait Run canyon with the game’s targeting reticle and flight HUD visible"
                  width={1200}
                  height={700}
                  loading="lazy"
                  decoding="async"
                />
                <figcaption>
                  <span>Strait Run</span>
                  <span>In-game capture</span>
                </figcaption>
              </figure>
            </div>

            <ul className="home-modes" aria-label="Flight modes">
              {modes.map(({ title, description, href, Icon }) => (
                <li key={title}>
                  <a href={href}>
                    <Icon
                      className="home-mode-icon"
                      size={22}
                      strokeWidth={1.6}
                      aria-hidden="true"
                    />
                    <span className="home-mode-copy">
                      <span>{title}</span>
                      <span>{description}</span>
                    </span>
                    <ArrowRight
                      className="home-mode-arrow"
                      size={20}
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>
      <footer className="home-footer">
        <div className="home-width">
          <HermesBrand />
          <a href="/tactical">
            Tactical airspace <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  );
}
