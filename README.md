# Hermes

**VISIBLE AIRCRAFT. INVISIBLE CAPABILITIES. VERIFIABLE COMBAT.**

A two-wallet tactical air duel on a 12×12 board, powered by the Zama Protocol. Position, altitude, class and facing are public. Armor, stealth, ECM, weapon power, ammo, evolving health, scan intelligence and combat rolls remain encrypted. No staking or deposit is required; transactions need Sepolia gas.

## Why confidential combat?

An aircraft with one round and no armor looks exactly like a heavily armored electronic-warfare aircraft. Reading the chain cannot reveal which target to rush. Radar consumes a turn and yields private information; moving breaks locks. Public capabilities would remove that central risk-management decision.

The contract validates encrypted allocations, computes scans and combat, draws fresh encrypted randomness, updates health/ammo and manages turns. Each shot pauses play until a KMS-signed minimal continue/winner result is verified onchain. No frontend-supplied hit, lock or victory flag is trusted. Attackers receive only a hit bit, not exact damage that would disclose armor.

## Status and judges

**Sepolia replacement deployment recorded on November 17, 2026.** [Verified contract source](https://sepolia.etherscan.io/address/0x4b60517FBAF0c945Bc4578E80251c44d99C0316C#code) at `0x4b60517FBAF0c945Bc4578E80251c44d99C0316C`, deployment transaction `0x80f020c49722b33c3b91552b56b16751f472c8d255b2a3bebb11325c42f923c0`, block `12150880`. The local frontend is configured for this address. A full two-signer match using the official Zama Node SDK completed on this deployment as match **2**: encrypted loadouts, scan, both weapons, KMS-verified continuation and victory, private decryption and opposing-wallet ACL denial. The final [settlement transaction](https://sepolia.etherscan.io/tx/0xf3b6f485cd9654e8e11c019cfe867482af1e83c218c65933635f5ce4514c6d16) recorded the winner on turn 9. A two-browser wallet match is still pending. The previous 45-second deployment and its expired match 2 are historical only.

Connect to Sepolia and choose **Play Hermes bot** for a solo duel when the bot service is ready. Commit your encrypted loadout, wait for the bot to ready its aircraft, then launch. To play a friend, choose **Create match with invite** and share the challenge link. Each pilot can decrypt their own telemetry. See [bot service setup](docs/BOT.md), [deployment](docs/DEPLOYMENT.md), and [testing](docs/TESTING.md).

The bot completed Sepolia match **3** with a KMS-verified combat win on turn **12**. A hosted worker and a browser wallet acceptance run remain pending. [Bot match evidence](docs/BOT.md#sepolia-evidence)

## Run

Use **Try radar drill** on the launch page to practice movement, scanning, and breaking locks before connecting a wallet. Turn on **Game sound** in the header for radar and combat cues. The drill runs locally with a scripted contact. Live effects follow confirmed Sepolia actions.

Use Node 24 LTS and pnpm 11.11.0. Node 26 was available in the build environment; Node 24 is the CI target.

```bash
pnpm install --frozen-lockfile
pnpm compile
pnpm dev
```

The app runs at `http://localhost:5173`. Copy `apps/web/.env.example` to `apps/web/.env.local`; the example contains the verified replacement Sepolia address and public block number. Local FHEVM full-match verification runs through the official Hardhat test environment, not through a pretend browser relayer.

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

## Structure

- `packages/contracts`: Solidity game, official FHEVM tests, deployment/smoke scripts.
- `packages/shared`: generated ABI, public rules and client hints (contract remains authoritative).
- `apps/web`: React/Vite tactical interface, wallet providers, account-scoped SDK, transaction and private-intel hooks.
- `docs`: architecture, rules, confidentiality/threat model, measured performance, deployment/testing and submission material.

## Deploy

Copy root `.env.example` to `.env`; configure a funded deployer and RPC without committing secrets.

```bash
pnpm deploy:sepolia
GAME_ADDRESS=YOUR_ACTUAL_ADDRESS pnpm smoke:sepolia
```

See [submission checklist](docs/SUBMISSION_CHECKLIST.md) for honest completion status. This is an unaudited implementation. The full Sepolia Node SDK match proves a live KMS/relayer path, while browser extension wallet play and independent security review remain unverified.
