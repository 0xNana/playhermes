# Competition readiness review — November 17, 2026

**Verdict: not submission ready.** The replacement contract is deployed on Sepolia and the local tests pass, but no complete encrypted match between two real browser wallets has been demonstrated on that deployment. This review follows the [official Season 5 Confidential Gaming criteria](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming): gameplay and UX, meaningful confidentiality, fairness, end-to-end Sepolia functionality, demo quality, and code quality. The deadline is December 14, 2026 at 23:59 AOE.

## Verified working features

| Capability         | Evidence                                                                                                                                                                                | Limit                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Match lifecycle    | Hardhat tests cover create, join, invite, ready, turn ownership, movement, timeout, draw and isolation.                                                                                 | Local official FHEVM mock environment.                                                         |
| Confidential play  | Encrypted proof-backed loadouts, budget neutralization, private scans, encrypted ammo/health/combat and owner ACL denial pass contract tests.                                           | Real Sepolia SDK encryption and private decryption have not been exercised end to end.         |
| Fair combat        | `FHE.randEuint8(16)` feeds encrypted hit comparison; only a KMS-signed proof for the current result handle can advance or end an engagement. Forged/stale/replayed proofs fail locally. | Full live KMS relay and settlement remain unverified.                                          |
| Frontend           | Landing, hangar, lobby, 12×12 battlefield, private telemetry, outcome and transaction states build and pass eight Chrome UI tests.                                                      | Browser battlefield tests use a clearly labeled presentation fixture, not a real wallet match. |
| Sepolia deployment | Read-only smoke verified exact compiled runtime bytecode, `BUDGET = 24`, `TURN_SECONDS = 180`, chain 11155111 and code at the address below. Match count was zero.                      | Read-only checks cannot prove playable encryption, decryption or settlement.                   |

## Sepolia deployment

- Replacement: `0x4b60517FBAF0c945Bc4578E80251c44d99C0316C`, block `12150880`, transaction `0x80f020c49722b33c3b91552b56b16751f472c8d255b2a3bebb11325c42f923c0`.
- The ignored local `apps/web/.env.local` now points to that address and block. Restart any running Vite server after an environment change. Hosted frontend configuration has not been checked.
- The prior `0x148dcEcD6650cBcA7923Ae73078D36844D3Ec45b` deployment has a 45-second turn deadline. Its match 2 expired without a confirmed first action and cannot continue.
- Explorer source verification was intentionally not pursued. The bytecode comparison is an independent read-only check; it does not replace a live match.

## Executed quality gates

| Command                                                                      | Result                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm compile`                                                               | Passed: 2 Solidity files; ABI exported. Required running outside the sandbox because solcjs failed there with HH506.                                                                                                                           |
| `pnpm test`                                                                  | Passed: 18 contract tests. After the version-guard regression test, the frontend suite passed 14 tests. Contract tests use the official Hardhat FHEVM mock, not live threshold cryptography.                                                   |
| `pnpm typecheck`                                                             | Passed: contracts, shared and web.                                                                                                                                                                                                             |
| `pnpm lint` / `pnpm format:check`                                            | Passed after the version-guard and documentation edits.                                                                                                                                                                                        |
| `pnpm build` / web rebuild                                                   | Passed. Build warned about guarded optional wagmi exports in the Zama adapter and large SDK/WASM chunks. The adapter checks for the exports and falls back to supported wagmi functions; this warning has not been shown to break runtime use. |
| `PLAYWRIGHT_CHANNEL=chrome pnpm test:e2e`                                    | Passed: 8 browser tests. No wallet extension was involved.                                                                                                                                                                                     |
| `GAME_ADDRESS=0x4b60517FBAF0c945Bc4578E80251c44d99C0316C pnpm smoke:sepolia` | Passed after bytecode and turn-constant checks; match count 0.                                                                                                                                                                                 |
| `pnpm audit --prod`                                                          | **Failed:** 6 transitive advisories: 3 high and 3 moderate. See security findings.                                                                                                                                                             |

## Measured performance

The latest local official-plugin fixture measured 1,372,986 gas / 1,469,576 estimated HCU for a loadout, 134,683 / 128 for a move, 240,992 / 386,096 for a scan, 599,202 / 1,119,288 for a primary shot and 635,337 / 1,144,288 for a secondary shot. HCU is plugin-estimated, and gas comes from local receipts. These are **not** Sepolia latency or coprocessor measurements. See [FHE performance](FHE_PERFORMANCE.md) and `local-fhe-metrics.json`.

## Security and correctness findings

1. **Fixed — stale deployment accepted by frontend.** The frontend still targeted the original 45-second contract despite a new deployment record. Its sentinel checked only the budget, which both versions share. The local address/block were corrected and the frontend now requires the 180-second turn constant. The smoke script also compares exact deployed bytecode to the compiled artifact.
2. **Open — production dependency advisories.** The native audit reported high advisories in transitive `ws`, `zod` and `decode-uri-component`, plus three moderate advisories affecting `ws`, `uuid` and `decode-uri-component`. Many paths run through WalletConnect/RainbowKit. Reachability in the shipped browser bundle has not been established. Do not force major transitive overrides without compatibility tests; triage each advisory and upgrade the owning dependency or override only after verification.
3. **Open — live confidentiality and settlement proof.** Local ACL rejection, random combat and KMS proof tests use the official FHEVM mock. They do not establish that two browser wallets can encrypt, decrypt, scan, attack and settle on the new Sepolia deployment. This is the primary judging risk.
4. **Open — transaction timing and finality.** The first live attempt expired under the old 45-second deadline. The replacement uses 180 seconds, but live transaction inclusion, relayer latency and KMS settlement time have not been measured. The UI waits for one confirmation, so a chain reorganization remains a residual risk.
5. **Open — source publication and human demo.** The local Git repository currently has no tracked files or remote. There is no recorded real-person three-minute pitch, public playable URL or X announcement. No external security audit is claimed.

No plaintext conversion of opponent secrets, client-supplied combat rolls, Solidity branching on encrypted booleans, or unverified winner path was found in the reviewed contract. This is a code-review observation, not an audit guarantee.

## Improvements ranked by judge impact

1. **Prove a complete new match on the replacement deployment.** Use two funded Sepolia wallets in separate browser profiles; record match and transaction IDs for encrypted loadouts, scan, primary and secondary engagement, private decryption, public proof settlement, and victory. Record confirmation and decryption latency. This is the critical functionality and fairness gate.
2. **Capture the real-person three-minute video from that match.** Show opposing-wallet ACL denial, why hidden strength changes decisions, and the final verified result. Use [demo script](DEMO_SCRIPT.md); do not stage mock combat as live.
3. **Test adverse wallet/network flows on Sepolia.** Disconnect and switch accounts during decryption; retry rejected signatures, pending/replaced transactions and relayer failures. Tune deadlines and transaction guidance from measured behavior.
4. **Triage production dependency advisories.** Check which packages reach the browser and which accept untrusted input; apply compatible upgrades, then rerun audit, tests and build.
5. **Publish reproducible artifacts.** Commit the reviewed source without `.env.local` or keys, publish a repository and hosted HTTPS app, verify SDK/WASM assets, and add real links to the submission materials.

The game must remain marked **not ready** until item 1 succeeds on Sepolia.
