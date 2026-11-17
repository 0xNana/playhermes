# Testing

- `pnpm compile`: Solidity and generated ABI.
- `pnpm test`: official FHEVM contract integration tests and Vitest components/rules/session tests.
- `pnpm typecheck`: contracts, deployment scripts, shared and web.
- `pnpm build`: production assets.
- `pnpm test:e2e`: browser launch/hangar/configuration and mobile layout. Requires Playwright Chromium.

The reproducible full-match smoke is **rejects forged and stale victory proofs and completes a real encrypted full match**. It uses two wallets, proof-backed loadouts, movement, actual FHE operations and encrypted randomness, official mock KMS proof generation/verification, forged/stale proof rejection, saturated HP and genuine contract victory. Target ECM is zero in this particular fixture so the success path is reproducible while FHE randomness is still executed. This is local official mock infrastructure, not live threshold cryptography.

ACL cases explicitly request the opponent's handles with the wrong wallet. Performance uses `fhevm.computeTransactionHCU` and receipts, not guessed benchmark numbers.

## Live two-wallet acceptance — pending

1. Configure verified Sepolia deployment. Connect two distinct funded wallets in separate browser profiles.
2. Create/share/join, choose different private loadouts, encrypt both and start. Record public match/transaction IDs.
3. Decrypt each pilot's own fields. Request opponent handles with the wrong wallet and confirm ACL denial without logging secrets.
4. Move alternately; confirm both views synchronize and unauthorized/out-of-turn actions revert.
5. Scan and privately decrypt quality. Move the opponent to invalidate locks.
6. Fire both weapons, relay each public KMS result, check private ammo/HP and public minimal result.
7. Finish with verified victory. Retry an old proof and confirm rejection. Refresh and verify recovery.
8. Start another match, let one pilot expire, resolve timeout.
9. Switch/disconnect while decryption is pending: no old private telemetry may appear. Reconnect and explicitly reauthorize.
10. Test wrong chain, rejected signatures, RPC/encryption/decryption failures and transaction replacement. Record timings and recovery.

Real-wallet browser E2E and comprehensive failure injection are not claimed by the local smoke suite. Human balance and keyboard/screen-reader reviews remain required.

## Client test boundaries

Client lifecycle tests inject wallet/RPC/SDK failures to exercise UI state, duplicate-click prevention and late-result rejection. They do not substitute mocked encryption for the security tests: cryptographic permission and combat behavior are tested separately with the official FHEVM plugin. The isolated `apps/web/test-fixtures` battlefield is explicitly labeled test-only, is not part of the production build, and tests presentation/action controls only.

If Playwright Chromium cannot download but Google Chrome is installed, use `PLAYWRIGHT_CHANNEL=chrome pnpm test:e2e`. This environment used that command. Desktop landing/hangar screenshots were visually inspected. The refresh regression test caught and fixed a BigInt custom-query-key crash.

## Latest verification status

Solidity compilation, production build, lint and workspace typecheck passed during agent execution. The latest executed contract suite passed 18 cases and frontend suite passed 14 cases.

On November 16, 2026, the user reported that all browser tests passed after running `PLAYWRIGHT_CHANNEL=chrome pnpm test:e2e` following the battlefield fixture-path correction. The suite contains eight tests covering interface navigation, refresh recovery, responsive layouts and battlefield presentation/action controls. This browser result is user-reported.

On November 17, 2026, the replacement Sepolia deployment at `0x4b60517FBAF0c945Bc4578E80251c44d99C0316C` passed an agent-run read-only smoke check, including exact bytecode and 180-second turn verification. Its match count was zero at that check. The agent-run Chrome browser suite passed 8/8, contract tests passed 18/18, and frontend tests passed 14/14. A live two-wallet encrypted browser match remains pending.

## Live match 2 observation

Both wallets joined and committed encrypted loadouts, and the contract entered Active. A pending first action did not advance turn 1 before the 45-second deadline. A 180-second replacement was compiled, tested and deployed on November 17. No scan, attack or verified victory was confirmed in match 2.

A direct read from Sepolia at block 12,150,500 found match 2 in Active status, turn 1, active pilot 0, with its deadline expired, no Action events and no MatchEnded event. This confirms the first action had not changed on-chain match state as of that block.

The 180-second revision compiled successfully. Contract tests passed 18/18, frontend tests passed 14/14, workspace typecheck, lint, formatting and the production build completed. The new deployment has not yet hosted a confirmed encrypted browser match.
