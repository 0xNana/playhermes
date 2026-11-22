# Hermes arcade release checklist

Season 5 closes December 14, 2026 at 23:59 AOE. The program requires a functioning Sepolia game with contract and frontend code, a working website, clear documentation, a three-minute real-person pitch, and an X thread or article. Use the verified two-pilot challenge as the full round. Weekly settlement and payouts can be verified after the demo is ready. [Official Season 5 rules](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming) · [Submission form](https://forms.zama.org/zama-developer-program-mainnet-season-5-confidential-gaming)

## Arcade evidence

- [x] Arcade practice, deterministic replay, ranked commitments, durable score submission, challenge settlement, and weekly Top 3 implemented.
- [x] Clean Node 24.21.0 frozen-lockfile install passed the four delivery gates, including 34 Solidity tests and 19 Chromium tests. Lint, formatting, ABI comparison, and PostgreSQL 18 integration also passed locally.
- [x] The three-minute real-person pitch and X announcement are drafted. [Pitch](DEMO_SCRIPT.md) · [X draft](X_ANNOUNCEMENT.md)
- [ ] Verify the GitHub Actions run from the repository published for review.
- [ ] Resolve or document the production dependency advisories before release. On November 22, `pnpm audit --prod` reproduced two high and two moderate advisories in the browser wallet dependency graph. [Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) · [decode-uri-component, high](https://github.com/advisories/GHSA-qr28-fpjm-wq7f) · [decode-uri-component, moderate](https://github.com/advisories/GHSA-vcc3-ghjq-m6fr) · [uuid](https://github.com/advisories/GHSA-w5hq-g745-h8pq)
- [x] Deploy the arcade contract on Sepolia and verify the receipt, constructor roles, creation bytecode, and runtime. Configure the worker and frontend contract addresses. [Ranked deployment record](../packages/contracts/deployment.ranked.sepolia.json)
- [x] Publish verified Solidity source. Sourcify confirms exact creation and runtime matches on Sepolia. [Verified Solidity source](https://repo.sourcify.dev/11155111/0x3A971F66cb5559ea4E6F43475140880263726B57)
- [x] Connect the Fly.io worker to the private Supabase schema and deploy the Vercel frontend. Verify the production pages, the same-origin ranked API, and WebGL practice. [Live Hermes](https://hermes-nu-azure.vercel.app) · [Ranked hosting guide](RANKED_HOSTING.md)
- [x] Run the genuine Node SDK checks against the deployed score and settlement paths. Capture the accepted score and result receipts plus the address-binding and proof-order rejections. [Ranked proof evidence](TESTING.md#hosted-ranked-acceptance-evidence)
- [x] Verify owner access and third-wallet denial in independent Chromium profiles against a real encrypted score. [Browser ACL evidence](TESTING.md#hosted-ranked-acceptance-evidence)
- [x] Verify the isolated paid-reveal contract on Sepolia, including refunds, replay rejection, expiry race, and buyer-only access. [Receipts and ACL evidence](TESTING.md#confirmed-payment-and-acl-receipts)
- [ ] Complete and record a manually flown arcade challenge in two independent wallet extension profiles. Capture both commitments, both score receipts, and the proof-verified outcome.
- [ ] Complete weekly settlement on Sepolia and record the podium and live performance.
- [ ] Publish the source, real-person video, and X thread or article, then submit their verified links.
- [x] Extend the engineering scope to Sepolia demo USDC reveals, ten cosmetic liveries, and weekly Top 3 payouts. [Scope](../AGENTS.md) · [Payment verification](../implementation.md#snapshot-escrow-and-payment-follow-ups)

## Tactical submission record

## Implemented and locally verified

- [x] Monorepo, dependency lock, Solidity compile, typed ABI, frontend typecheck/build.
- [x] Match creation/join/readiness/isolation, movement, turns and timeouts.
- [x] Encrypted budget validation, scans, ammo/health, combat and fresh FHE randomness.
- [x] ACL rejection, forged/stale proof and replay tests in official local FHEVM infrastructure.
- [x] Complete two-wallet contract match smoke.
- [x] Landing/hangar/lobby/battlefield/private-intel/outcome UI and real SDK adapter implemented.
- [x] Pending/error/disabled states and memory-only private session handling.
- [x] Deployment/verification/smoke scripts and submission documentation.

## Live match and submission gates

- [x] Browser suite passed after the fixture-path correction, reported by the user on November 16, 2026.

- [x] Initial Sepolia deployment recorded locally at `0x148dcEcD6650cBcA7923Ae73078D36844D3Ec45b` in block `12147658`.
- [x] Read-only Sepolia smoke check passed, reported by the user on November 16, 2026.
- [x] Compile and test the 180-second turn update.
- [x] Deploy the 180-second turn update, configure the local frontend, and pass read-only bytecode/constant smoke.
- [x] Verify the replacement contract's Solidity source on Sepolia Etherscan; the V2 API returned `Pass - Verified` and its source record was read independently.
- [x] Complete a real encrypted Sepolia contract match with two independent signers through the official Zama Node SDK; verify private ACL and signed public settlement.
- [x] Complete an encrypted Sepolia match against Hermes bot. The bot won match 3 on turn 12 through verified combat settlement. [Live evidence](BOT.md#sepolia-evidence)
- [ ] Host the bot worker and complete a fresh match from a judge's browser wallet using **Play Hermes bot**.
- [ ] Two real wallet browser match on Sepolia with SDK encryption/decryption and settlement.
- [ ] Live wallet-switch/network/error-injection acceptance.
- [ ] Human gameplay/balance testing and timer tuning against live latency.
- [ ] Independent security review; no external audit is claimed.
- [ ] Production hosting and SDK asset-loading verification.
- [ ] Real-person video recorded/uploaded.
- [ ] X announcement published with actual links.
- [ ] Submission form completed.

Browser smoke outcomes are recorded in TESTING.md and the final handoff. Green local tests do not complete live gameplay gates.

## Project description

Hermes is a confidential tactical air combat game. Invite a friend or challenge a bot that plays from its own Sepolia wallet. Positions are public, while loadouts, armor, stealth, electronic defenses, ammunition and evolving health stay encrypted. Pilots trade turns between movement, private radar intelligence and weapon engagements. Zama FHEVM computes combat using fresh encrypted randomness, and signed public-decryption proofs verify the minimum result needed to continue or award victory. No staking is required.

## Short pitch

You can see the enemy. You cannot read their strength. Hermes turns encrypted state into tactical uncertainty: commit a private loadout, earn intelligence, break locks and choose when to engage. Public battlefield. Private capabilities. Verifiable combat.

## X announcement draft — publish after deployment

Visible aircraft. Invisible capabilities. Verifiable combat. ✈️

Hermes is a 1v1 tactical air duel built with @zama_fhe. Private loadouts, radar intel, ammo and health. Encrypted onchain randomness. Proof-verified victories. No staking.

Play: [REAL DEPLOYED URL]
Code: [PUBLIC REPOSITORY]
Human demo: [REAL VIDEO]

Season 5: Confidential Gaming.
