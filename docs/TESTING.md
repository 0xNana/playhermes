# Testing

- `pnpm compile`: Solidity and generated ABI.
- `pnpm test`: official FHEVM contract integration tests and Vitest components/rules/session tests.
- `pnpm typecheck`: contracts, deployment scripts, shared and web.
- `pnpm build`: production assets.
- `pnpm test:e2e`: browser launch/hangar/configuration and mobile layout. Requires Playwright Chromium.

The reproducible full-match smoke is **rejects forged and stale victory proofs and completes a real encrypted full match**. It uses two wallets, proof-backed loadouts, movement, actual FHE operations and encrypted randomness, official mock KMS proof generation/verification, forged/stale proof rejection, saturated HP and genuine contract victory. Target ECM is zero in this particular fixture so the success path is reproducible while FHE randomness is still executed. This is local official mock infrastructure, not live threshold cryptography.

ACL cases explicitly request the opponent's handles with the wrong wallet. Performance uses `fhevm.computeTransactionHCU` and receipts, not guessed benchmark numbers.

## Live browser-wallet acceptance — pending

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

On November 17, 2026, the replacement Sepolia deployment at `0x4b60517FBAF0c945Bc4578E80251c44d99C0316C` passed an agent-run read-only smoke check, including exact bytecode and 180-second turn verification. After the UI polish, the agent-run Chrome browser suite passed 10/10, contract tests passed 18/18, and frontend tests passed 14/14; typecheck, lint, formatting and production build also passed. The added browser cases verify keyboard radar navigation and spectator restrictions. A controlled full match using two funded independent signers and the official Zama Node SDK subsequently completed on Sepolia as match **2**. It confirmed encrypted loadout proofs, movement, private scan, secondary and primary attack, KMS-signed result settlement, private health/ammo/intelligence decryption, opposing-signer ACL denial, and a public winner at turn 9. The final settlement transaction is `0xf3b6f485cd9654e8e11c019cfe867482af1e83c218c65933635f5ce4514c6d16`. This is a real contract/SDK flow, but does not test browser extension wallets. A two-browser wallet match remains pending.

## Original deployment's expired match 2

Both wallets joined and committed encrypted loadouts on the original 45-second deployment, and that contract entered Active. A pending first action did not advance turn 1 before the deadline. No scan, attack or verified victory was confirmed in this original-deployment match 2. A 180-second replacement was compiled, tested and deployed on November 17; its separate match 2 completed as described below.

A direct read from Sepolia at block 12,150,500 found match 2 in Active status, turn 1, active pilot 0, with its deadline expired, no Action events and no MatchEnded event. This confirms the first action had not changed on-chain match state as of that block.

The 180-second revision compiled successfully. Contract tests passed 18/18, frontend tests passed 14/14, workspace typecheck, lint, formatting and the production build completed. The new deployment has hosted a confirmed encrypted Node SDK match; browser-wallet acceptance remains open.

## Live match evidence

Match 2 on the replacement contract finished at block `12154689` with status `Finished`, winner `0x784CF42E24714b59cF568962FbD16859AA8e3758`, and `turn = 9`. Independent public event reads found `ResultVerified` with result `0` at turn 7 (`0x1e66a916885a2ddcadd70f5b42f78e9ecf3431a2f0287e6334f9ebcb3cbe3365`) and result `1` at turn 9 (`0xf3b6f485cd9654e8e11c019cfe867482af1e83c218c65933635f5ce4514c6d16`). The latter transaction also emitted `MatchEnded` with reason `0` (combat), not timeout.

The acceptance script is `apps/web/scripts/live-match.mjs`. It loads two Sepolia test-wallet keys only in Node from the ignored `apps/web/.env.local`; neither values nor private loadouts are printed. From the repository root, run `node apps/web/scripts/live-match.mjs` for read-only signer checks and SDK encryption without transactions, or add `--run` to create and play the controlled match using testnet gas. Never put production-wallet keys in this file. The first attempt, match 1, reached encrypted engagement but its settlement window expired before a follow-up claim; that failed claim reverted. The corrected script waits for the pending state before KMS decryption, and match 2 completed. These controlled loadouts deliberately guarantee a short result and are not a balance-playtest fixture.

## Arcade Sepolia acceptance

Use the verified ranked address and deployed frontend from the ranked runbook. Open the hosted app in two independent browser profiles with funded test wallets. Check `/practice`, WebGL 2, the ranked API status, and the browser SDK assets before committing a ranked run.

1. Create a challenge with one pilot and open the invite in the second profile. Authorize a ranked session in each profile. Capture both confirmed commitment receipts and verify that the mission seed and ruleset match.
2. Fly the two missions and submit their recorded inputs. Reload one browser while its job is pending and restart the worker against the same database during another pending job. Verify that the recorded status recovers and that each run accepts one score.
3. Verify a valid score after the start authorization expires and before the run deadline. Exercise incorrect sender and contract proof bindings on your own configured deployment. Record the observed rejections and the accepted score receipt.
4. After both scores lock, request the ordered Zama proof and select **Publish verified result**. Capture the final transaction and verify that the public view shows only the challenge result. Verify that each pilot can reveal their own score and that an unrelated wallet cannot decrypt either score.
5. Close a real weekly board after grace, process the roster, and publish its verified Top 3. Record the live step costs separately from Hardhat estimates. Use a full eight-pilot roster for the performance gate.

Record the tested source revision, contract address, hosted URL, challenge or week ID, and relevant receipt links. The PostgreSQL fixture and the local Hardhat KMS mock establish local coverage. The live acceptance log requires genuine Sepolia transactions and browser wallet evidence.

### Ranked recovery checks

- With a disposable PostgreSQL instance, run `pnpm test:integration`. The fixture exercises an interrupted broadcast, reloading the session from a replacement worker, and replay upload after the start authorization expires. It also checks that `/api/ranked/status?challengeId=1` recovers the selected challenge's jobs after 50 unrelated jobs, while `/api/ranked/status?weekId=99` returns the selected week's jobs. Both lookups use the session cookie to scope results to the pilot.
- Roll out the worker before the frontend for this change. In the hosted lobby, create a challenge, reload the confirmed invite URL, and reconnect the pilot. Verify that the challenge stays selected and its existing jobs reappear.
- The cutoff fixture queues two scores before the deadline. The worker leaves the first pending while its on-chain record waits for confirmations, confirms it once the record reaches the configured confirmation depth, and expires the queued score that missed the cutoff. A fresh upload at the cutoff returns `RUN_CLOSED`. Run the equivalent live cases before checking off the Sepolia recovery milestone.
- For the live authorization check, use two distinct challenges for one pilot. Confirm the second start late enough in the ten-minute session that its five-minute run window extends beyond the authorization expiry. Fly and submit during that overlap. Record both commitment receipts, the authorization expiry, the confirmed run deadline, and the score receipt's block time. At block `12178883`, the four existing challenge commitments used separate authorizations and all four scores were recorded before their respective start authorizations expired. [Sepolia block](https://sepolia.etherscan.io/block/12178883)
- At Sepolia block `12178873`, the deployed contract reported week `2969` as its first and current board, with zero registered pilots and zero scores. Entries close November 26, 2026 at 00:00 UTC and score grace ends at 00:05 UTC. The eight-pilot gate requires eight recorded scores before grace ends and genuine settlement receipts after grace. [Sepolia block](https://sepolia.etherscan.io/block/12178873)

### Ranked proof binding on Sepolia

1. Run the [deployment smoke](DEPLOYMENT.md#ranked-arcade) to confirm the RPC, bytecode, and public roles. Keep the RPC and ranked deployment settings exported in the terminal. Set `RANKED_OTHER_CONTRACT_ADDRESS` to a distinct Sepolia FHE test contract you control. Open an unscored challenge run and call the Node SDK check with its run ID before submitting the replay. It fixes all three calls to the same Sepolia block and requires the FHE verifier's signature error for each bad binding.

   ```bash
   pnpm --filter @hermes/worker check:proofs score "$RUN_ID"
   ```

2. Submit the real replay through the browser and worker. Record the successful score transaction and confirm the run's new nonzero score handle. The command above exercises the deployed verifier with `eth_call`. The worker transaction establishes that the live score was recorded.
3. After both pilots score, use a challenge awaiting proof and another challenge with public outcome handles. Before publishing the target result, run the ordered proof check. It verifies the SDK's exact `uint8 outcome, uint256 context` bytes and checks the deployed settlement path for altered outcomes, reversed proof order, and proofs for a different challenge. Then publish the valid result through the browser and capture the confirmed settlement receipt.

   ```bash
   pnpm --filter @hermes/worker check:proofs outcome "$CHALLENGE_ID" "$OTHER_CHALLENGE_ID"
   ```

   To repeat the read-only check after settlement, append the Sepolia block number at which the target was awaiting proof and both challenges had public outcome handles. Use an RPC that serves state at that block.

4. Verify private decryption from two independent browser profiles connected to Sepolia. Use the run owner's wallet in one profile and a wallet that belongs to neither pilot in the other. Verify **Reveal my score** in the hosted game as the owner and confirm that the unrelated wallet sees no score. Start local Vite with `pnpm --filter @hermes/web exec vite --host 127.0.0.1` and the same `VITE_RANKED_CONTRACT_ADDRESS`. Open it in both profiles and run the browser SDK probe below in each profile's console using the same confirmed run ID. The probe checks actual owner decryption and the SDK's explicit ACL denial for the unrelated wallet. It returns only a pass message.

   ```js
   const { checkRankedScoreAccess } =
     await import("/test-fixtures/ranked-acl.ts");
   await checkRankedScoreAccess(BigInt(prompt("Confirmed run ID")), "owner");
   // In the independent profile, import the same probe and use "third".
   ```

Record the public run and challenge IDs, proof-check block numbers, score and settlement receipts, and the two wallet access results. Keep decrypted scores and signing material out of console output, screenshots, and the release record.

### Hosted ranked acceptance evidence

On November 20, 2026, two independent Chromium profiles established real EIP-712 ranked sessions through the production Vercel rewrite. The bootstrap and session cookies had `Secure`, `HttpOnly`, `SameSite=Strict`, and `Path=/`. The API rejected a foreign origin and rejected a copied signature in a profile without its bootstrap cookie. A funded test creator and an independent in-memory test wallet used the Fly worker for commitments and scores. The inputs were generated by the canonical flight simulation. The confirmed Sepolia transactions and KMS calls exercised the real deployment. [Hosted Hermes](https://hermes-nu-azure.vercel.app/ranked) · [Verified ranked contract](https://eth-sepolia.blockscout.com/address/0x3A971F66cb5559ea4E6F43475140880263726B57?tab=contract)

The genuine Node SDK's score check passed for run 2 at Sepolia block `12177881`. The official verifier accepted the correct `euint16` proof and returned `InvalidSigner` for the wrong-sender and wrong-contract calls. The worker later recorded both encrypted scores for challenge 1. The score transactions used the configured score-submitter address and carried the run ID, encrypted handle, and proof. [Challenge 1 creation](https://sepolia.etherscan.io/tx/0x8d2bbdd4b4dcdc0fce5dffadc6e25cf16828bc6f705ca3d22a54a0a6bf9490bb)

| Challenge | Run | Pilot   | Commitment                                                                                                    | Encrypted score                                                                                               |
| --------- | --- | ------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 1         | 1   | Invited | [Receipt](https://sepolia.etherscan.io/tx/0x443622733cbe48c28f7fd51f8b19f1ff9674d6de3e5094b772c9a61df316513e) | [Receipt](https://sepolia.etherscan.io/tx/0x2423a3724f78b6217d09aa8c4d7cb1afa422ebebe4d0a02f8a62bbd63e057f44) |
| 1         | 2   | Creator | [Receipt](https://sepolia.etherscan.io/tx/0xf579686d3323d86ab02d578cf8ba68f6614e5a4f4183cc1ecc99a5643ff0c13d) | [Receipt](https://sepolia.etherscan.io/tx/0x31e8b9d61638e9fd5d5d8e36fc85c4234aa9ea7e869955e78449d877146edb75) |
| 2         | 3   | Creator | [Receipt](https://sepolia.etherscan.io/tx/0xfbef3428c759b3d799bc125af5a2928c533530bd0ec09d07d8b6a2fce9d46864) | [Receipt](https://sepolia.etherscan.io/tx/0x173005ee3903d69e5982bbb81d177f5f27ddc6a09f3eca87e65719545eb31d0b) |
| 2         | 4   | Invited | [Receipt](https://sepolia.etherscan.io/tx/0xc4bc1a36badc78b371ec20782a3e8f7d1699af372884f9f368ba8349e8a0c2da) | [Receipt](https://sepolia.etherscan.io/tx/0x95863fc3febfc550670f0b0f8f36eb1278007ca68b666ce14d888e8f6c71ca02) |

The invited pilot scored first in challenge 1, and the creator scored first in challenge 2. Challenge 2 also verified idempotent duplicate commitment and replay requests and cross-pilot submission rejection. The genuine Node SDK produced both settlement proofs. Resubmitting the accepted proof to either finalized challenge reverted with `ResultNotPending`. [Challenge 2 creation](https://sepolia.etherscan.io/tx/0xbae5a3178a18e32bbac1e111e0a11e3aaf9ee70f212771726ff63edab7457c2f)

- Challenge 1 settled as a draw in block `12177917`. [Settlement receipt](https://sepolia.etherscan.io/tx/0xe0624c9797c1070f201c8abfab08106766ff82578ca65a0223c3df4061eddd90)
- Challenge 2 settled with a winner in block `12177919`. [Settlement receipt](https://sepolia.etherscan.io/tx/0xf9826a85068a7216ee590647b9e6eddb9b6a15a28ec7cec1cc9dbacb70b5971c)

The corrected proof checker replayed the read-only acceptance check against block `12177916`, where challenge 1 was awaiting proof. The ordered `uint8 outcome, uint256 context` bytes passed. Reversed order, an altered outcome, and signatures from challenge 2 returned `KMSInvalidSigner`. The complete challenge 2 payload returned `InvalidChallengeResult`.

For run 2, the pinned Node SDK returned the owner score and an explicit `NotEntitledError` to an unrelated wallet. Direct on-chain reads confirmed the owner grant and that the score handle was nonpublic. The 3.7.2 browser adapter returned a KMS signer mismatch during permit preparation. The 3.8.0 browser SDK and React SDK passed the same test in two independent Chromium profiles with scripted Sepolia wallets. The wallet signatures and decrypted values stayed in memory during the checks. [Zama 3.8.0 release](https://github.com/zama-ai/sdk/releases/tag/v3.8.0)

Vercel deployment `dpl_H7eNMaHiRfWFGfgLaQs2fMHtiDbv` passed the production browser check. On challenge 1, the owner connected, selected **Reveal my score**, and confirmed that hiding and refreshing left the score hidden. The independent unrelated wallet connected and saw no reveal control or score. The local browser SDK probe verified explicit denial for that wallet against the same handle. Manual flights in extension wallets remain open. [Hosted challenge 1](https://hermes-nu-azure.vercel.app/ranked?challenge=1) · [Vercel deployment](https://vercel.com/0xelegant/hermes/H7eNMaHiRfWFGfgLaQs2fMHtiDbv)

### Live ranked recovery on Sepolia

On November 21, 2026, the updated worker and frontend were rolled out to Fly and Vercel. The live acceptance used a configured Sepolia test wallet, the hosted browser and API, and canonical replay inputs. The pilot used one EIP-712 authorization expiring at 06:49:36 UTC to commit runs 5, 6, and 7 in separate challenges. The contract reported three uses of that authorization. [Run 5 commitment](https://sepolia.etherscan.io/tx/0xd7c8b9e9c6d84d480b32589ecde10913496a2f78c2da828cdb42df5e4913bad1) · [Run 6 commitment](https://sepolia.etherscan.io/tx/0xb19f574f19fba6331fa1fc00353092aa1a883fe66e392c9bbab3bcc54de15874) · [Run 7 commitment](https://sepolia.etherscan.io/tx/0x68796cbae7f9d607407c00430f4d77089bb5e2db5353a9f56598af023c3883d0)

Run 5 reached its exact score deadline at 06:44:48 UTC in block `12180214`. The hosted API responded with HTTP 409 `RUN_CLOSED`. The contract's read-only score call returned `RunExpired` at that block and reached input validation at the preceding block. [Cutoff block](https://sepolia.etherscan.io/block/12180214)

Run 6's replay upload got HTTP 202 after the authorization expired. The browser reloaded and recovered the same pending job after Fly machine `80e9d0eb190668` restarted. The job missed its run deadline because an idle backend on the Supabase session pooler retained the worker's session-level advisory lock after shutdown. After the targeted stale connection was closed, the job moved to expired and the worker cleared its replay payload. The regression test now resets the first worker's transaction on a still-open PostgreSQL connection and verifies another worker can claim the queue. The worker holds its advisory lock inside the transaction and commits signed outbox bytes before broadcasting.

On the replacement Fly worker, run 8's replay was queued against a head block timestamp of 07:02:12 UTC, 24 seconds before the deadline. The worker marked the job expired after block `12180296` reached the cutoff. The contract showed no recorded score. [Run 8 commitment](https://sepolia.etherscan.io/tx/0xa6ca18b7f9feef19c5e31b0d674b506365727e5e947a66050e7aadfe9af4b309) · [Cutoff block](https://sepolia.etherscan.io/block/12180296)

Runs 8 and 9 used the same start authorization, which expired at 07:07:24 UTC. The deployed contract reported two uses. After the public RPC interrupted the test harness, it established a fresh browser session for the same pilot and resumed run 9 through the configured RPC. The hosted API accepted the replay after the original start authorization expired. The test restarted the same Fly machine while the score job was pending and reloaded the browser. The challenge stayed selected and the browser recovered the same pending job. [Run 9 commitment](https://sepolia.etherscan.io/tx/0xf950d60ec3ec100cf9326910c5c7a7e3109d8b64a1236b691ad66e1ce2ff4c68)

Run 9's encrypted score was recorded at 07:09:12 UTC in block `12180324`, before the 07:10:36 UTC run deadline. The browser showed **Score recorded on Sepolia** at the configured confirmation depth. Submitting the same replay again returned the existing confirmed job. The worker cleared the replay and signed outbox data when it completed. [Run 9 score receipt](https://sepolia.etherscan.io/tx/0xd8e84846fbfcced0537c8eb5c8b54c0fa49c74823fdb8865e6c7ae121a164a84) · [Fly machine](https://fly.io/apps/buoyant-wind-745/machines/80e9d0eb190668) · [Vercel deployment](https://vercel.com/0xelegant/hermes/GYQectNNLLU6LmHhR3US17YqAU4A)

### Live weekly settlement on Sepolia

Week 2969 closes entries November 26, 2026 at 00:00 UTC and score grace ends at 00:05 UTC. A read-only call to `advanceWeek(2969, 0)` at block `12180367` returned `WeeklyStillOpen`. The board must reach its score deadline in a Sepolia block before settlement can begin. [Hosted board](https://hermes-nu-azure.vercel.app/ranked?week=2969) · [Cutoff guard observation](https://sepolia.etherscan.io/block/12180367)

On November 21, 2026, eight independent in-memory test wallets used the hosted ranked API to commit and submit deterministic mission replays. Each score receipt had a matching weekly commitment and a pilot-specific encrypted best. At block `12180390` the confirmed board had eight entrants, eight scored pilots, and a ranking cursor of zero. Chrome independently showed **8 / 8** participants and **8** scored with the podium unpublished. [Full roster block](https://sepolia.etherscan.io/block/12180390)

| Run | Commitment receipt                                                                                            | Encrypted score receipt                                                                                       | Score recording gas |
| --- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------: |
| 10  | [Sepolia](https://sepolia.etherscan.io/tx/0xbc599e7f89f05289d64e89846efa16b7fc6cba9266cdaacacd5ac51b70268693) | [Sepolia](https://sepolia.etherscan.io/tx/0x5ee19ccef236e39aec625ea09d67b49e55ca01bdf93de98a37438499522d92bf) |           1,283,778 |
| 11  | [Sepolia](https://sepolia.etherscan.io/tx/0x8ee9e03aa5603387a3e0c6971fc0e4955b6398ff462186768ddceed18180bfd4) | [Sepolia](https://sepolia.etherscan.io/tx/0x751c2b93e9bf0a93e4683eee6884ad950e86ee95d25f2ea580f80668ccb07649) |           1,185,862 |
| 12  | [Sepolia](https://sepolia.etherscan.io/tx/0x40dc670e7fe2ce4ff91c9733a5f0cc38c875c42b4567fc23ebebcb2af7b0312f) | [Sepolia](https://sepolia.etherscan.io/tx/0xeff7e9172265a073f47c85de968632e7c11920d8afe19a827a2dbca2152b4cef) |           1,185,870 |
| 13  | [Sepolia](https://sepolia.etherscan.io/tx/0x6ae03347ef1b4c25c192a66643ae824378fac2ac590f0ab6fb56b1203909ceb6) | [Sepolia](https://sepolia.etherscan.io/tx/0x46dc13b3c91b54a84a172092ce14f17e3d54b128a7c565092857cfca02cb62c7) |           1,185,874 |
| 14  | [Sepolia](https://sepolia.etherscan.io/tx/0x8d2b2a660dc3ed722a31b04e58563263297aea8921f0e4d6015e21270da3c155) | [Sepolia](https://sepolia.etherscan.io/tx/0x74c8eefc359f649b8a1bb41e69f3ebd751d32389d718600b0fc04444dcc39c46) |           1,185,850 |
| 15  | [Sepolia](https://sepolia.etherscan.io/tx/0xcfe4ee0af93b5e4684144a8f00a3924c5b47b2ad5d72990228aec266e34b2422) | [Sepolia](https://sepolia.etherscan.io/tx/0x57be71d3699c77fb71c29fb50734214c3484cc741d3f22b5e829309c016acd07) |           1,185,846 |
| 16  | [Sepolia](https://sepolia.etherscan.io/tx/0xe74fa566453c6d3f1dc31cdb1edb3f2c4e38ec4759350fcb37c4f3aa61595d8a) | [Sepolia](https://sepolia.etherscan.io/tx/0x7de7ce6a1174db13840f03efc312a5acd77198a64f7b6addbabd396aeba084f5) |           1,185,862 |
| 17  | [Sepolia](https://sepolia.etherscan.io/tx/0x073e7dabd78a4fa2b57bd8e30db3f0770574af6eb9127ed5ca4d052b02197773) | [Sepolia](https://sepolia.etherscan.io/tx/0x480cd15a86e881ce549f141ff2532949db6643b7b1031b94c2ec38f99b5489fc) |           1,185,874 |

Export the configured `RANKED_SEPOLIA_RPC_URL` and `RANKED_CONTRACT_ADDRESS` for the public evidence check.

```bash
pnpm --filter @hermes/worker check:weekly 2969
```

After score grace, provide a funded Sepolia test wallet through `RANKED_WEEKLY_SETTLEMENT_KEY` in the execution environment and run the settlement command. It requires eight scored pilots, advances the on-chain cursor, checks the genuine ordered Zama proof against the week context, and publishes the result. Save the JSON lines for each confirmed ranking and proof receipt. They contain transaction hashes, actual receipt gas, and the HCU configuration at each receipt block. If settlement is interrupted, rerun from the on-chain cursor and retain the evidence from the earlier invocation.

```bash
pnpm --filter @hermes/worker check:weekly 2969 --settle
```

Verify the **Verified Top 3** on the hosted board and add its proof receipt and ranking costs to the acceptance log. [Configured HCU ceilings](FHE_PERFORMANCE.md#weekly-arcade-leaderboard)

### Paid score reveal on Sepolia

The isolated escrow contract uses Circle demo USDC at `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` and charges `1000000` base units for each reveal. The deployment uses ranked run IDs scoped to its own address. Set the public `VITE_RANKED_ESCROW_CONTRACT_ADDRESS` from the verified deployment record, then open `/ranked?reveal`. The page reads eligibility, token configuration, deadlines, balances, and request status directly from Sepolia. It uses the connected wallet for each ERC-20 approval and escrow transaction. [Escrow deployment record](../packages/contracts/deployment.ranked-escrow.sepolia.json) · [Circle testnet registry](https://developers.circle.com/stablecoins/usdc-contract-addresses)

Two challenges on the isolated escrow contract at `0xa0ca7319ac8f6a1d051eab0f457fbd248d151829` recorded encrypted scores from controlled mission replays and finalized with genuine Zama proofs. Snapshots 1 and 3 belong to the same owner and have distinct handles. Before cutoff, a read-only `openReveal` returned `CompetitionNotSettled` for each snapshot. The full payment matrix can begin once Sepolia reaches **November 22, 2026 at 00:15:00 UTC**. [Confirmed deployment](https://sepolia.etherscan.io/tx/0x8950765454c31d634298c1f11998a2fd60b055f22d6d40122aff6869fb39d847)

| Snapshot | Score receipt                                                                                                  | Competition proof receipt                                                                                         | Submission cutoff (UTC)       |
| -------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1        | [Recorded](https://sepolia.etherscan.io/tx/0x456e8a42fd2af5a478468e1184bee6b88a05654e478a64ed346972af99a5d225) | [Challenge 1](https://sepolia.etherscan.io/tx/0x6a80a423f0368778d37655518e240108f566e3890a5c3711a1290c05308f0d6d) | November 22, 2026 at 00:11:12 |
| 3        | [Recorded](https://sepolia.etherscan.io/tx/0x36d7d3ba4034e5a3dc482168137f8e38bc863477036609cd45d486d7e0d52cd7) | [Challenge 2](https://sepolia.etherscan.io/tx/0xf829a8abc0d22654347be3e97652f4c23fe7880c7ab290bf3f6c4397f5156ee2) | November 22, 2026 at 00:15:00 |

At block `12181756`, the live ACL allowed the owner and escrow contract on both handles, denied the buyer and an unrelated wallet, and kept both handles private. The official Node SDK returned `NotEntitledError` for the buyer and the unrelated wallet on snapshot 1 before payment. At a 390 px viewport, Chromium read the live consent desk and displayed the snapshot, owner, connected buyer, price and expiry with approval and opening disabled before cutoff. [ACL observation block](https://sepolia.etherscan.io/block/12181756)

The live checker repeated the read-only preflight against block `12183817`. Both calls to open a reveal returned `CompetitionNotSettled`, the SDK denied the funded buyer on both snapshots, and it denied a third wallet on snapshot 1. Its write mode stopped before broadcasting because the later cutoff had yet to pass. [Preflight observation block](https://sepolia.etherscan.io/block/12183817)

1. After both fixture competitions close, open snapshot 1 as the buyer. Review the buyer, owner, price and expiry, approve exactly 1 demo USDC, and submit a separate **Open reveal request** transaction. Share the resulting request link with the owner. Confirm the buyer cannot decrypt the pending snapshot.
2. Accept as the owner before expiry. Confirm the token goes directly to the owner and the buyer can reveal the purchased snapshot. Verify ACL denial for an unrelated wallet, for public decryption, and for the buyer against the second snapshot from the same owner. Keep all plaintext scores and credentials out of the acceptance log.
3. Open a request for snapshot 3 and decline it as the owner. Confirm the buyer alone can claim the escrow and that the refund leaves the snapshot private. Open another request for snapshot 3 with a short expiry, let the cutoff pass, and have the buyer refund it. Check late acceptance, early refunds, and duplicate settlement through read-only calls where applicable. Verify the half-open boundary from block timestamps and match every accepted transfer to exactly one escrowed payment.

Record the demo USDC receipt and final request state for each path. For every accepted request, verify the original competition and weekly standings remain intact. The escrow sends accepted funds directly to the score owner.

To record the receipts through the test wallets, supply `RANKED_SEPOLIA_RPC_URL`, `RANKED_ESCROW_OWNER_PRIVATE_KEY` and `RANKED_ESCROW_BUYER_PRIVATE_KEY` in the execution environment. The owner of both fixture snapshots is `0x784CF42E24714b59cF568962FbD16859AA8e3758`. The verified preflight buyer is `0x52F016116508986c6ef2419266075cD7C4C01434`. Run the checker modes sequentially and retain their public JSON output. Each write mode waits for two confirmations. The replay and expiry modes include deliberately reverted Sepolia transactions. When resuming an unfinished request, use its `opened-request` ID as the second argument and check receipts from the first attempt before retrying.

```bash
pnpm --filter @hermes/worker check:escrow --check
pnpm --filter @hermes/worker check:escrow --accept
pnpm --filter @hermes/worker check:escrow --decline
pnpm --filter @hermes/worker check:escrow --expire
```

#### Confirmed payment and ACL receipts

On November 22, 2026 the test buyer approved exactly **1 demo USDC** and opened request 1 for snapshot 1. The buyer received an explicit SDK denial while the request was pending. The owner accepted before expiry within the separate approval and opening flow. The receipt transferred exactly **1 demo USDC** directly from escrow to the owner. The official SDK then decrypted snapshot 1 with the buyer's wallet and denied both the same buyer on snapshot 3 and an unrelated wallet on snapshot 1. Host ACL reads confirmed that both snapshots remained nonpublic. [Approval](https://sepolia.etherscan.io/tx/0x1285592f890b66dc2c4993602d78f6785353c661f37d0a4a654692c120a7634e) · [Open request 1](https://sepolia.etherscan.io/tx/0xee6cf087f34b795e7e64b11b0bfe77b34eba4198d1f7850ca78338d116f0335b) · [Accept request 1](https://sepolia.etherscan.io/tx/0x0d2d5101d34ea1ec8a6f2036231f79803bda338cc92031b16f563c3ba2b2c72a)

The repeated owner acceptance reverted. The buyer's refund attempt also reverted after expiry, and the live ACL still allowed the buyer on the purchased handle. [Duplicate acceptance](https://sepolia.etherscan.io/tx/0x3341c3030bd3da2a0564c82848087ab94c72489214ca4cb710d10c17a1d57267) · [Refund after acceptance](https://sepolia.etherscan.io/tx/0xa0624879b63e2f575095cc3ff92eee5a7eda84daaff77a75cbc3789697d35d89)

Chromium loaded accepted request 1 in the consent desk at a 390 px viewport. An injected test wallet signed a decryption permit scoped to the escrow contract using the actual Sepolia buyer. The official browser SDK showed the purchased score. Hiding it and reloading cleared the display. The full approval-to-reveal browser-extension walkthrough is a separate acceptance item.

For snapshot 3, the owner declined request 2 and the buyer reclaimed the full **1 demo USDC**. The SDK still denied the buyer access to snapshot 3. A third-wallet refund simulation returned `NotRevealBuyer`, and the repeated buyer refund reverted on Sepolia. The original competition and shop pool were unchanged. [Approval](https://sepolia.etherscan.io/tx/0xc463183da0a4e58c0af1dbacc59f57d9d21ec66ff8d5d80911fc56017926518e) · [Open request 2](https://sepolia.etherscan.io/tx/0x4eab24f4ddf1d9e054c732321485498af1d3642966865ffb448f94eb20bb0401) · [Decline](https://sepolia.etherscan.io/tx/0x85f2a884c7c2ac71c8d90b3b1ac9ef563d50397a14af32495c4056f1ecb832a6) · [Refund](https://sepolia.etherscan.io/tx/0x05cf7345a3a6519a945e030b665a16e157d0033ed029b22afdbb02472c8b328d) · [Duplicate refund](https://sepolia.etherscan.io/tx/0x98c879f631f86976924c023bb39af8bbc3b5c443a1cf9d5ceb8e1c0f583e7c8b)

Request 3 for snapshot 3 expired at **00:43:00 UTC**. A call at block 12185367, twelve seconds before expiry, accepted the owner's simulation and rejected the buyer's refund simulation. At block 12185368, exactly at expiry, the results reversed. The live late acceptance and buyer refund raced in the same block, 12185371. Acceptance reverted and the buyer reclaimed the full **1 demo USDC**. The repeated refund reverted and the SDK still denied the buyer on snapshot 3. The competition results and weekly shop pool were unchanged across the three settlement paths. The live checker resumed the funded request after the first cutoff lookup stopped. [Approval](https://sepolia.etherscan.io/tx/0x7f993bcaf838a74c0774c138580473c261558c20c20f32bbb9a6cd219c20c989) · [Open request 3](https://sepolia.etherscan.io/tx/0x38967de39e010b85ab17df763a5952f273e1f58df3a427600e2b6abfcfc61159) · [Exact cutoff block](https://sepolia.etherscan.io/block/12185368) · [Reverted acceptance](https://sepolia.etherscan.io/tx/0x69bc629b7a0587f4de29f82d1e9aead6a984a94b4f7224273629823221f9cb42) · [Expiry refund](https://sepolia.etherscan.io/tx/0x8c211177495b972fdf9e00b50e460189701830de62bc4af3df7389643fc98c87) · [Duplicate refund](https://sepolia.etherscan.io/tx/0x002fbb2fe44a92822cbb7d7fa2d4f0ac753591f56e55306285470204d8a94276)

### Weekly shop payouts on Sepolia

The payout fixture uses the isolated ranked escrow successor and its shop at `0xB398c187Bab4D20a39764622D64158dD28D49C70`. The active eight-pilot weekly board uses one-time test wallets, so the fixture uses a project-controlled pilot whose wallet can sign the eventual claim. On November 21, 2026, the pilot used the isolated board to record an encrypted replay score as run 5. The confirmed board had one participant and one score. [Shop deployment record](../packages/contracts/deployment.cosmetic-shop.sepolia.json) · [Deployment receipt](https://sepolia.etherscan.io/tx/0x9027b269a48e5d9717335ca91d4a491d7da11455e59870c8803ddd0cddba1fe2) · [Weekly commitment](https://sepolia.etherscan.io/tx/0x1e10f23f5540be1b2419884a2d70b125347b0d562e1f2a53a012a43203bdedcc) · [Encrypted score](https://sepolia.etherscan.io/tx/0x2fefd27ba3b17ad52420a3384a1f912c32d0b2021b1bd052d47f9ae3157855ad)

The shop runtime matched the compiled artifact after accounting for constructor immutables. At block 12181932, read-only calls rejected allocation with `WeekStillOpen` and rejected the premature claim with `PrizeUnavailable`. An exact approval was followed by a separate wallet purchase of Signal Red. The purchase made the wallet the owner, equipped the livery, and consumed the allowance. Its logs and adjacent-block balances showed 1,000,000 base units debited from the buyer, 500,000 left in week 2969’s pool, and 500,000 paid to the treasury. The shop's token balance matched unallocated funds, outstanding prizes remained zero, and the escrow token balance was unchanged. A repeat purchase simulation returned `CosmeticAlreadyOwned`. [Pre-cutoff block](https://sepolia.etherscan.io/block/12181932) · [Approval receipt](https://sepolia.etherscan.io/tx/0x17b733285e4e94f4f626f2accda323ec76632c1831a1c7ac1fc4b220f2e4e459) · [Purchase receipt](https://sepolia.etherscan.io/tx/0x54c7bf253a26dca73a7dcd44f878203b9537fff03c981a510c6902b84b79aff2)

At a 390 px viewport, local Chrome read the Sepolia shop through the public RPC. It showed 0.5 demo USDC in week 2969 and Signal Red equipped for the buyer. Allocation and claim controls were unavailable while the period was open. The browser used a read-only wallet fixture. The actual approval and purchase used the funded test wallet above.

Week 2969 closes entries on November 26 at 00:00 UTC and ends score grace at 00:05 UTC. For wallet verification, set `VITE_RANKED_CONTRACT_ADDRESS` and `VITE_RANKED_SHOP_CONTRACT_ADDRESS` to the respective `ranked` and `address` values in the linked shop deployment record before starting local Vite. Use `/ranked?week=2969` to process the roster and publish the verified podium after grace. On `/ranked?shop`, select week 2969 and allocate the verified prizes. Claim from the podium wallet and record the proof, allocation, and claim receipts. Verify a repeat claim returns `PrizeUnavailable` and repeat allocation returns `WeekAlreadyAllocated`. The funded amount for week 2969 must match its closing balance. The unused amount must appear in the week open at the allocation receipt, and the remaining shop token balance must equal unallocated funds plus outstanding prizes. If the fixture closes with 0.5 demo USDC and one occupied slot, expect a 0.25 demo USDC prize and 0.25 carried forward.
