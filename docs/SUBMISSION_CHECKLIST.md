# Submission readiness

Official reference: https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming. Deadline December 14, 2026, 23:59 AOE. Sepolia deployment and a real-person three-minute pitch are required.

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
