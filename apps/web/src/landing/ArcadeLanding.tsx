import { ArrowUpRight, Plane } from "lucide-react";
import { useState } from "react";
import gameplay from "../../../../docs/media/strait-run-gameplay.gif";
import { HermesBrand } from "../components/HermesBrand";
import "./landing.css";

export function ArcadeLanding() {
  const [paused, setPaused] = useState(false);
  return (
    <div className="hermes-home">
      <header className="home-nav">
        <div className="home-width home-nav-inner">
          <HermesBrand />
          <nav className="home-nav-links" aria-label="Main navigation">
            <a href="#mission">Mission</a>
            <a href="/practice">Practice</a>
            <a href="/docs">Docs</a>
          </nav>
          <a href="/ranked" className="home-play home-play-small">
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
                Fly low through the strait. Break five enemy waves and make it
                to extraction.
              </p>
              <div className="home-hero-actions">
                <a href="/ranked" className="home-play">
                  Play Now <ArrowUpRight size={22} aria-hidden="true" />
                </a>
                <a href="/practice" className="home-practice">
                  <Plane size={20} aria-hidden="true" />
                  <span>
                    Practice <small>No wallet needed</small>
                  </span>
                </a>
              </div>
            </div>
            <div className="home-hero-details">
              <span>
                Strait Run <i aria-hidden="true" /> 75-second sorties
              </span>
              <span>WASD to steer · Space to fire</span>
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
                  Break the
                  <br />
                  formation.
                </h2>
                <p>
                  Pick a sky, learn the controls, and sharpen your aim in solo
                  practice. Every sortie is a chance to beat your best.
                </p>
              </div>
              <figure className="home-mission-view">
                <picture>
                  <source
                    media="(prefers-reduced-motion: reduce)"
                    srcSet="/art/strait-run-flight.webp"
                  />
                  <img
                    src={paused ? "/art/strait-run-flight.webp" : gameplay}
                    alt="The twin-tail player jet chasing enemy fighters through Strait Run, with the reticle and flight HUD visible"
                    width={540}
                    height={314}
                    loading="lazy"
                    decoding="async"
                  />
                </picture>
                <figcaption>
                  <span>Strait Run</span>
                  <button type="button" onClick={() => setPaused(!paused)}>
                    {paused ? "Play animation" : "Pause animation"}
                  </button>
                  <span>In-game capture</span>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>
      </main>
      <footer className="home-footer">
        <div className="home-width home-footer-grid">
          <div className="home-footer-brand">
            <HermesBrand />
          </div>
          <nav aria-label="Game links">
            <h2>Fly</h2>
            <a href="/ranked">Play Now</a>
            <a href="/practice">Practice</a>
          </nav>
          <nav aria-label="Resources">
            <h2>Resources</h2>
            <a href="/docs">Documentation</a>
            <a href="/docs/privacy-and-fhe">Score privacy</a>
            <a href="/docs/security">Report a vulnerability</a>
          </nav>
        </div>
        <div className="home-width home-footer-meta">
          <span>Hermes</span>
          <span>
            Powered by <a href="https://www.zama.org/">Zama</a> on Ethereum
            Sepolia
          </span>
        </div>
      </footer>
    </div>
  );
}
