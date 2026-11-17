# CipherSkies V1

VISIBLE AIRCRAFT. INVISIBLE CAPABILITIES. VERIFIABLE COMBAT.

## Modules and acceptance

| Module     | Responsibility                                                        | Depends on          |
| ---------- | --------------------------------------------------------------------- | ------------------- |
| contracts  | Public turns, private capability arithmetic, ACL, verified settlement | Official FHEVM      |
| shared     | Generated ABI and public rules                                        | contracts           |
| web        | Two-wallet encryption, actions, private intel, premium tactical UI    | shared, current SDK |
| operations | Reproducible tests, deployment, smoke and submission docs             | all                 |

Build in that order. Success means a full two-player match tested through official FHEVM tooling, genuine SDK paths and clear public/private boundaries. Sepolia is a separate mandatory submission gate.

## Rules and assumptions

Two public classes (Interceptor and Spectre); 12×12 grid, altitude 0–2, cardinal facing. Each turn permits exactly one adjacent move, scan or primary/secondary engagement. Manhattan distance includes altitude. Public positions deliberately reveal maneuvering; private power/armor/stealth/ECM/ammunition make engaging uncertain. A 24-point budget bounds six encrypted uint8 attributes. Invalid allocations are replaced with a uniformly weak legal loadout without revealing validity publicly. No secret-dependent revert.

180-second action deadlines; lobby expiration; pending shot settlement pauses the action clock. Anyone can relay a valid result. Protocol outage recovery cancels a pending match after a generous settlement deadline, never awards an unverified combat win. No stakes. Replay always creates a new ID. Aim for 8–15 minutes, not a duration guarantee.

## Stack and commands

pnpm workspace: `apps/web`, `packages/contracts`, `packages/shared`, `docs`, `scripts`, `tests`, `.github/workflows`. React/Vite, TypeScript, Tailwind, lucide, motion, wagmi/viem, RainbowKit, TanStack Query. Solidity official Hardhat plugin and ZamaEthereumConfig. Exact versions recorded in manifests and lockfile.

`pnpm install`; `pnpm dev`; `pnpm test`; `pnpm typecheck`; `pnpm build`; `pnpm test:e2e`.

## Verification and boundaries

Tests cover match isolation, malformed encrypted inputs, wide budget sums, movement ownership, ACL denial, scans/locks, saturation, ammunition, combat RNG, signature settlement, false/replayed/stale proofs and timeouts. Browser tests cover disconnected and unconfigured states, instruction/preview flows, responsive layouts and wallet errors where practical. Live two-wallet Sepolia verification requires credentials and funds.

Always use typed interfaces, explicit pending/error/retry states and authoritative chain reads. Never persist plaintext secrets or claim an external audit. Configuration is permitted; publishing requires real configured infrastructure.

## Design contract

Original navy/black radar command station. Cyan own-aircraft/scan information, amber targeting, red threats. Compact readable mono instrument labels with large editorial headings. Sharp panels, controlled glow, visible original SVG aircraft. The battlefield owns visual priority. Mobile stacks status and actions around the board. Keyboard focus, labelled controls, reduced motion, responsive empty/error/pending states. The unconfigured app offers an explicitly labelled tactical illustration, never counterfeit live telemetry.
