# Hermes | Codex build brief

Build **Hermes**, a browser-based arcade aircraft shooter for Zama Developer Program Season 5. Players fly a short mission against AI aircraft or challenge another human to beat them on the same mission. Runs play off-chain. Ranked runs are committed on-chain before play, and verified scores are encrypted and recorded on Sepolia. Zama determines winners and rankings without publishing exact scores. A pilot can choose to sell a specific closed score reveal for 1 USDC.

Implement, run, test, and fix the game in the current repository. Inspect the repo and its instructions first. If the repo contains work from CipherSkies, preserve unrelated work and adapt only code that serves Hermes. This brief supersedes the earlier turn-based grid specification. Use Three.js and React with TypeScript for the browser client, a shared deterministic simulation, a server-side verifier and transaction worker, and Solidity contracts using the current compatible Zama SDK and FHEVM packages. Start from the official Zama tooling supported by the installed versions.

## Gameplay

- **Bot practice.** Give a new player immediate access to a free practice mission against AI aircraft. Practice needs no wallet and earns no ranked score or payout.
- **Ranked mission.** Fly a 60–90 second mission using the same seed, ruleset, and equipment as the other entrants in that competition. Reward piloting, shooting accuracy, and survival. Use the same deterministic rules in the browser and verifier. Start with one polished mission and one aircraft.
- **Human challenge.** Generate an invite link. Both humans fly the same mission asynchronously. Keep the opponent’s score hidden while entries are open, then compare the finalized scores in FHE. Publish the winner or draw once both scores are recorded and entries are locked. Give incomplete challenges a clear expiry.
- **Play again.** After a run ends, let the player leave the results screen while the worker processes it. Preserve the job status across a refresh and show recorded results when they arrive. A later run still needs its own confirmed commitment before ranked scoring begins.

## Three.js flight scene

- Use a third-person chase camera behind the aircraft. Build one compact forward-flight mission with a bounded steering area, readable enemy waves, projectile trails, and immediate hit feedback. Aircraft banking, camera easing, and particles follow the simulation state as visual effects. Keep the camera and controls easy to read through the whole run.
- Use Three.js `WebGLRenderer` for the flight scene and React for menus, the HUD, wallet controls, and results. Detect WebGL 2 support before starting a mission and show a clear status if it is unavailable. Use lightweight aircraft meshes and effects so the demo is responsive on desktop browsers.
- Run aircraft movement, AI, projectiles, hit detection, and scoring in a renderer-independent TypeScript simulation at a fixed tick rate. Use seeded randomness and deterministic integer or fixed-point gameplay math. Advance the browser scene from the simulation snapshots and interpolate visuals between ticks. The headless Node verifier replays the same tick-indexed inputs against the same simulation. Frame rate, camera motion, and visual effects have zero influence on the verified score.

## Ranked runs and worker signing

Use delegation **only for starting ranked runs and logging verified scores**.

1. The player signs one short-lived EIP-712 ranked-session authorization. Bind it to the Hermes contract and chain, the player, the authorized relayer, the allowed competition or ruleset, a unique session nonce, an expiry, and a maximum number of attempts. Show those limits at signing. The contract enforces them.
2. When the player presses Play, an authenticated request queues a start transaction. The worker pays gas from a service wallet. The contract creates a unique run scoped to that player and competition, consumes an attempt exactly once, and records the mission seed reference or commitment, ruleset, and run submission deadline. Enable ranked play after the commitment confirms. The game itself runs off-chain.
3. The browser submits bounded, tick-indexed inputs. The verifier replays them using the registered mission and ruleset, derives the canonical score, encrypts it, and submits it using a restricted score-submitter identity. Verify how the installed Zama version binds encrypted input proofs to the submitting address and contract. Use that binding and grant decryption access to the recorded pilot. Accept a single score per committed run. An otherwise valid run remains eligible through its run deadline if the session expires after the run starts.
4. Use durable jobs keyed by run ID and operation. Reconcile transaction receipts with on-chain state before retrying. Expose pending, confirmed, and recoverable failure states in the UI. Keep signing keys server-side. Session authorization grants no authority to make or accept score-access requests, pay for items, or spend a player’s tokens. Any settlement transaction uses its own permissionless or restricted contract path without player delegation.

Document the trust model. Zama protects the scores on-chain and computes comparisons. The Hermes verifier sees raw scores while replaying runs and is trusted to submit the verified result. A valid encrypted input proof alone does not establish gameplay integrity. Avoid plaintext scores in public calldata, events, telemetry, or public replay files. Replay verification checks the result of supplied inputs and does not establish that a human generated them.

## Encrypted leaderboard and private score access

- Record encrypted run scores and update each pilot’s encrypted weekly best as runs arrive. Owners may decrypt their own results in the browser. Keep exact scores hidden from all other wallets by default. During ranked play, show the weekly deadline and participation without exposing provisional placement. After close, show the final placing and payouts while the scores stay encrypted.
- Compare using FHE and publish only the intended winner or placement output. Freeze eligible entries before computing standings and verify any Zama public-decryption proof against the correct challenge or weekly snapshot before finalizing. A score handle must never become publicly decryptable. Start with a bounded demo leaderboard and Top 3. Measure FHE cost on the target environment. If settlement exceeds supported limits, use bounded steps with encrypted intermediate standings and resumable progress.
- A buyer can escrow **1 USDC** for one closed score snapshot. The owner chooses to accept or decline. Acceptance pays the owner and grants only the buyer’s wallet permission to decrypt that snapshot in the same transaction. Decline or expiry enables a refund. Bind each request to buyer, owner, snapshot, price, and expiry. Enforce one settlement and keep ownership and decryption scope explicit. Access to a snapshot stays with that wallet, and the buyer can share the plaintext after viewing it.
- Score requests and approvals use normal wallet authorization. Use a clearly labeled Sepolia demo token for purchases and reveals. Configure its decimals and address for the selected test deployment.

## Shop and weekly prize pool

- Make ranked play free and standardize equipment. Start the shop with ten aircraft liveries that fund the weekly prize pool. Armor and special ammunition are candidates for casual play.
- Route **50% of eligible shop purchases** to the current weekly prize pool when they settle. Paid score reveals go to the pilot and are outside the shop pool. Weekly prizes use fixed shares by rank so payouts do not expose score values or score ratios.
- Use **Top 3 at 50% / 30% / 20% of the pool** for the Sepolia demo. Keep Top 10 as a later expansion. For the demo, break weekly score ties by the earlier first eligible commitment and define how unused slots and rounding dust roll forward. Close entries at the published cutoff and leave a published grace period for already-started runs. Enforce one payout per winner and period.

## Delivery order and acceptance checks

1. **Playable game.** Ship a Three.js flight scene, keyboard controls, readable targets and shots, immediate bot practice, a short mission, an end screen, and an enjoyable retry loop. Confirm that the same seed, ruleset, and tick-indexed inputs produce the same score in the browser and headless verifier, including when the browser renders at different frame rates.
2. **Ranked loop.** Complete an actual two-wallet asynchronous challenge with the official Zama integration. Prove that a one-time authorization can start multiple in-scope runs without extra wallet prompts, that a score can post after session expiry but within its own deadline, and that duplicate, expired, or cross-player attempts fail. Verify status recovery after refresh and worker restart.
3. **Confidential results.** Test encrypted personal bests, a verified challenge winner and draw, and a third wallet’s inability to decrypt private results. Close a demo leaderboard and verify final placement and payout eligibility without public plaintext scores. Test stale or mismatched settlement proofs, ties, and scoring cutoffs.
4. **Payments and consent.** On Sepolia, demonstrate escrow, approval with wallet-specific ACL access, and refund on decline or expiry. Show that the score grant does not include other runs. Verify that an eligible test-token purchase funds the weekly pool and that a payout cannot be claimed twice.
5. **Submission.** Deliver the game, Solidity contracts, verifier and worker, tests, deployment instructions, and a README explaining what is private, what is public, and where the verifier is trusted. Provide actual Sepolia deployment details and a browser URL when available. Prepare a three-minute real-person demo script and an X announcement draft. The demo should show two pilots flying, a winner posted with both scores hidden, one authorized paid reveal, and the weekly pool if implemented. Report the build and tests actually run and any incomplete gates or deployment prerequisites.

Prioritize the full human challenge and paid-reveal demo before expanding the shop or leaderboard. Real-time PvP and mainnet payments are outside this build.

## Implementation references

- [Three.js WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer)
- [Zama Season 5 official announcement](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming)
- [Zama SDK](https://github.com/zama-ai/sdk)
- [Zama Hardhat template](https://github.com/zama-ai/fhevm-hardhat-template)
- [Zama encrypted inputs](https://docs.zama.org/protocol/solidity-guides/smart-contract/inputs)
- [Zama access control](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl)
- [Zama FHE computation limits](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu)
