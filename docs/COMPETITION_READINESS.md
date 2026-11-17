# Competition readiness review — November 17, 2026

**Verdict: not submission ready.** A complete encrypted match with two independent signers and the official Zama Node SDK has now finished on Sepolia. A real two-browser wallet match, hosted app, public source and human video remain unverified. This review follows the [official Season 5 Confidential Gaming criteria](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming): gameplay and UX, meaningful confidentiality, fairness, end-to-end Sepolia functionality, demo quality, and code quality. The deadline is December 14, 2026 at 23:59 AOE.

## Verified working features

| Capability         | Evidence                                                                                                                                                                               | Limit                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Match lifecycle    | Hardhat tests cover create, join, invite, ready, turn ownership, movement, timeout, draw and isolation.                                                                                | Local official FHEVM mock environment.                                                         |
| Confidential play  | Encrypted proof-backed loadouts, private scans, encrypted ammo/health/combat and opposing-signer ACL denial passed in a real Sepolia match; budget neutralization also passes locally. | Browser extension flow remains unverified.                                                     |
| Fair combat        | `FHE.randEuint8(16)` feeds encrypted hit comparison; KMS-signed proofs advanced and finished the real match. Forged/stale/replayed proofs fail locally.                                | Live adverse-proof tests remain unverified.                                                    |
| Frontend           | Landing, hangar, lobby, 12×12 battlefield, private telemetry, outcome and transaction states build and pass eight Chrome UI tests.                                                     | Browser battlefield tests use a clearly labeled presentation fixture, not a real wallet match. |
| Sepolia deployment | Read-only smoke verified exact compiled runtime bytecode and game constants; match 2 then finished at turn 9 with two signed KMS result events.                                        | Browser wallet acceptance remains pending.                                                     |

## Sepolia deployment

- Replacement: `0x4b60517FBAF0c945Bc4578E80251c44d99C0316C`, block `12150880`, transaction `0x80f020c49722b33c3b91552b56b16751f472c8d255b2a3bebb11325c42f923c0`.
- Full match 2 finished at block `12154689`; final [KMS-verified settlement](https://sepolia.etherscan.io/tx/0xf3b6f485cd9654e8e11c019cfe867482af1e83c218c65933635f5ce4514c6d16) emitted `MatchEnded` for pilot `0x784CF42E24714b59cF568962FbD16859AA8e3758`. Public results were `0` (continue) at turn 7 and `1` (winner) at turn 9. Private scan, ammo and health checks passed, and opposing-signer decryption was denied. The local app's `?match=2` debrief independently displayed this winner and turn count without a connected wallet.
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
| `GAME_ADDRESS=0x4b60517FBAF0c945Bc4578E80251c44d99C0316C pnpm smoke:sepolia` | Passed after bytecode and turn-constant checks; match count was 0 before live acceptance.                                                                                                                                                      |
| `node apps/web/scripts/live-match.mjs --run`                                 | Passed from repository root: match 2 completed with two signers, private decryption, ACL denial and public proof-verified victory.                                                                                                             |
| `pnpm audit --prod`                                                          | **Failed:** 4 transitive advisories: 2 high and 2 moderate after a compatible `ws` 8.23.0 convergence override. See security findings.                                                                                                         |

## Measured performance

The latest local official-plugin fixture measured 1,372,986 gas / 1,469,576 estimated HCU for a loadout, 134,683 / 128 for a move, 240,992 / 386,096 for a scan, 599,202 / 1,119,288 for a primary shot and 635,337 / 1,144,288 for a secondary shot. The live match measured roughly 4.13m gas per loadout, 0.66m per move, 0.59m per scan, 2.02m for secondary fire and 1.90m for primary fire. HCU remains plugin-estimated; no live HCU telemetry was available. See [FHE performance](FHE_PERFORMANCE.md) and `local-fhe-metrics.json`.

## Security and correctness findings

1. **Fixed — stale deployment accepted by frontend.** The frontend still targeted the original 45-second contract despite a new deployment record. Its sentinel checked only the budget, which both versions share. The local address/block were corrected and the frontend now requires the 180-second turn constant. The smoke script also compares exact deployed bytecode to the compiled artifact.
2. **Partly fixed — production dependency advisories.** A compatible `ws` 8.23.0 convergence override removed both `ws` advisories. The native audit still reports high advisories in transitive `zod` and `decode-uri-component`, plus moderate advisories in `uuid` and `decode-uri-component`. A direct override of `decode-uri-component` 0.2 to 0.5 would break CommonJS consumers of `query-string` 7, so it was not forced. Reachability in the shipped browser bundle needs review; upgrade owning packages with compatibility tests.
3. **Open — browser-wallet proof.** A full Sepolia match now proves the contract and official Zama Node SDK can encrypt, privately decrypt and settle on the deployed network. The React wallet connector, browser SDK and two-profile flow still need an actual extension-wallet match. This is the primary remaining gameplay UX risk.
4. **Open — transaction timing and finality.** The first live attempt on the replacement contract reached an encrypted attack, but its 600-second settlement window expired before a follow-up claim. The corrected script waited for confirmed pending state and completed match 2 without interruption. The UI still waits for one confirmation, so a chain reorganization remains a residual risk. Precise live phase timings were not recorded.
5. **Open — source publication and human demo.** The source has a local Git commit, but the repository has no remote. There is no recorded real-person three-minute pitch, public playable URL or X announcement. No external security audit is claimed.

No plaintext conversion of opponent secrets, client-supplied combat rolls, Solidity branching on encrypted booleans, or unverified winner path was found in the reviewed contract. This is a code-review observation, not an audit guarantee.

## Improvements ranked by judge impact

1. **Prove the browser-wallet flow.** Use the two funded Sepolia wallets in separate browser profiles to repeat match 2's encrypted loadout, scan, attack, private decryption, KMS settlement and victory path. Record confirmation and decryption latency. The on-chain/Node SDK path is proven; the React wallet flow is not.
2. **Capture the real-person three-minute video from that match.** Show opposing-wallet ACL denial, why hidden strength changes decisions, and the final verified result. Use [demo script](DEMO_SCRIPT.md); do not stage mock combat as live.
3. **Test adverse wallet/network flows on Sepolia.** Disconnect and switch accounts during decryption; retry rejected signatures, pending/replaced transactions and relayer failures. Tune deadlines and transaction guidance from measured behavior.
4. **Triage production dependency advisories.** Check which packages reach the browser and which accept untrusted input; apply compatible upgrades, then rerun audit, tests and build.
5. **Publish reproducible artifacts.** The source is committed locally without `.env.local` or keys. Publish a repository and hosted HTTPS app, verify SDK/WASM assets, and add real links to the submission materials.

The game remains **not submission ready** until browser-wallet play, human demo and public deliverables are complete.
