const workerUrl = process.env.RANKED_WORKER_URL;
const rankedAddress = process.env.VITE_RANKED_CONTRACT_ADDRESS;
const stakedRankedAddress = process.env.VITE_STAKED_RANKED_CONTRACT_ADDRESS;
const rewrites = [];

if (Boolean(workerUrl) !== Boolean(rankedAddress)) {
  throw new Error(
    "Set RANKED_WORKER_URL and VITE_RANKED_CONTRACT_ADDRESS together for ranked.",
  );
}
if (
  stakedRankedAddress &&
  (!workerUrl ||
    !/^0x[0-9a-fA-F]{40}$/.test(stakedRankedAddress) ||
    /^0x0{40}$/.test(stakedRankedAddress) ||
    stakedRankedAddress.toLowerCase() === rankedAddress?.toLowerCase())
) {
  throw new Error(
    "Set a separate verified staked ranked address with the ranked worker.",
  );
}
if (workerUrl) {
  const url = URL.parse(workerUrl);
  if (
    !url ||
    url.protocol !== "https:" ||
    ![url.origin, url.origin + "/"].includes(workerUrl)
  ) {
    throw new Error(
      "RANKED_WORKER_URL must be the HTTPS origin of the ranked worker.",
    );
  }
  if (
    !/^0x[0-9a-fA-F]{40}$/.test(rankedAddress) ||
    /^0x0{40}$/.test(rankedAddress)
  ) {
    throw new Error(
      "VITE_RANKED_CONTRACT_ADDRESS must be a nonzero contract address.",
    );
  }
  rewrites.push({
    source: "/api/ranked/:path*",
    destination: `${url.origin}/api/ranked/:path*`,
  });
  if (stakedRankedAddress) {
    rewrites.push({
      source: "/api/staked-ranked/:path*",
      destination: `${url.origin}/api/staked-ranked/:path*`,
    });
  }
}

export const config = {
  framework: "vite",
  installCommand: "corepack pnpm install --frozen-lockfile",
  buildCommand: "corepack pnpm --filter @hermes/web build",
  outputDirectory: "apps/web/dist",
  redirects: [{ source: "/game", destination: "/ranked", permanent: false }],
  rewrites: [
    ...rewrites,
    ...[
      "/practice",
      "/shop",
      "/ranked",
      "/ranked/duel",
      "/ranked/weekly",
      "/leaderboard",
      "/docs",
      "/docs/:path*",
    ].map((source) => ({
      source,
      destination: "/index.html",
    })),
  ],
  headers: [
    {
      source: "/:path*",
      headers: [
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
      ],
    },
  ],
};
