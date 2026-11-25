import type { ComponentType } from "react";
import { HermesBrand } from "../components/HermesBrand";
import "./docs.css";

const topics = [
  ["", "Overview"],
  ["getting-started", "Getting started"],
  ["gameplay", "Gameplay"],
  ["ranked-play", "Ranked play"],
  ["privacy-and-fhe", "Privacy and FHE"],
  ["architecture", "Architecture"],
  ["smart-contracts", "Smart contracts"],
  ["security", "Security"],
  ["verification", "Verification"],
] as const;

const pages = import.meta.glob<ComponentType>("../../../../docs/*.mdx", {
  eager: true,
  import: "default",
});

export default function Docs() {
  const slug = location.pathname.slice("/docs".length).replace(/^\/|\/$/g, "");
  const topic = topics.find(([path]) => path === slug);
  const Page = topic && pages[`../../../../docs/${slug || "index"}.mdx`];
  document.title = `${topic?.[1] ?? "Page not found"} · Hermes Docs`;

  return (
    <div className="hermes-docs">
      <a className="docs-skip" href="#doc-content">
        Skip to content
      </a>
      <header className="docs-header">
        <HermesBrand />
        <a href="/ranked">Play Now</a>
      </header>
      <div className="docs-layout">
        <nav aria-label="Documentation">
          <ul>
            {topics.map(([path, title]) => (
              <li key={path}>
                <a
                  href={path ? `/docs/${path}` : "/docs"}
                  aria-current={path === slug ? "page" : undefined}
                >
                  {title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <main id="doc-content" tabIndex={-1}>
          {Page ? (
            <Page />
          ) : (
            <>
              <h1>Documentation page not found</h1>
              <p>
                <a href="/docs">Return to the overview</a>
              </p>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
