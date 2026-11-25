# Deployment

## Ranked arcade

For an isolated stake-enabled rollout, deploy the successor with `RANKED_DEPLOY_STAKES=true pnpm deploy:ranked` and the same explicit Sepolia deployment credentials below. The command records the verified transaction and addresses in `packages/contracts/deployment.staked-ranked.sepolia.json`. Point the matching worker and frontend at the successor, then set `RANKED_STAKES_ENABLED=true` on that worker and `VITE_RANKED_STAKES_ENABLED=true` on the frontend. The worker checks both deposits at the confirmed block before queuing a start. The successor uses separate ranked IDs and testnet cUSDC escrow. Keep the currently hosted worker and its contract configuration available for old invites and other in-flight competitions during rollout.

To host both deployments together, leave the primary ranked addresses configured. Add the successor under `RANKED_STAKED_CONTRACT_ADDRESS` on the worker and `VITE_STAKED_RANKED_CONTRACT_ADDRESS` on Vercel. Deploy and check the worker's `/api/staked-ranked/status` before enabling the frontend. The worker keeps duel namespaces and authorization cookies separate. Its queues coordinate the shared signing wallets through a PostgreSQL lock and check for signed transactions across both namespaces before taking a new nonce. Staked invites include the successor address. Free duels, previous invites, Weekly Challenge, and the shop remain on the original route.

Ranked participants use EOA wallets for the current EIP-712 flow. The creator uses their wallet to create a challenge for a specific invitee. One signed session gives the configured relayer up to three starts in the Strait Run ruleset for ten minutes. Each run has its own five-minute submission window.

The ranked contract is deployed on Ethereum Sepolia at `0x3A971F66cb5559ea4E6F43475140880263726B57`. The receipt confirmed in block 12,170,288. Creation bytecode, constructor arguments, and the deployed runtime passed local verification against Sepolia. [Deployment record](../packages/contracts/deployment.ranked.sepolia.json) · [Sepolia receipt](https://sepolia.etherscan.io/tx/0x9f1beceffc533cf6e9b01ada432fa0f7d5f6ca20dc034f938284afcf34ef9019)

Sourcify published the Solidity sources and reports exact matches for the creation and runtime bytecode. [Verified Solidity source](https://repo.sourcify.dev/11155111/0x3A971F66cb5559ea4E6F43475140880263726B57)

Deploy only with explicit authorization and environment configuration. Set `RANKED_SEPOLIA_RPC_URL`, funded `RANKED_DEPLOYER_PRIVATE_KEY`, `RANKED_RELAYER_ADDRESS`, and `RANKED_SCORE_SUBMITTER_ADDRESS`, then run `pnpm deploy:ranked`. Use separate funded service wallets for starting runs and writing scores. The script uses the Sepolia compile profile and records the actual address, role addresses and receipt details in `packages/contracts/deployment.ranked.sepolia.json`.

Verify the ranked address with the Sepolia compile profile. Set `RANKED_CONTRACT_ADDRESS`, `RANKED_SEPOLIA_RPC_URL`, and the two public role addresses for the read-only smoke. It compares the runtime against the compiled artifact at all byte positions outside the compiler-declared immutable slots. It separately checks the role addresses, chain, ruleset, weekly capacity, and typed-data domain.

```bash
pnpm --filter @hermes/contracts exec hardhat compile --network sepolia --force
pnpm smoke:ranked
```

For direct Etherscan verification of a future deployment, set `ETHERSCAN_API_KEY` and point `SEPOLIA_RPC_URL` at the same Sepolia endpoint. Pass the deployed contract address and both constructor roles to Hardhat.

```bash
pnpm --filter @hermes/contracts verify:sepolia \
  "$RANKED_CONTRACT_ADDRESS" "$RANKED_RELAYER_ADDRESS" "$RANKED_SCORE_SUBMITTER_ADDRESS"
```

Run `pnpm ranked:worker` with these server-only environment variables.

| Variable                                | Configuration                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| `RANKED_CONTRACT_ADDRESS`               | Verified HermesRanked Sepolia contract address                                        |
| `RANKED_SEPOLIA_RPC_URL`                | Sepolia JSON-RPC endpoint                                                             |
| `RANKED_RELAYER_KEY`                    | Key for the deployed relayer role                                                     |
| `RANKED_SCORE_SUBMITTER_KEY`            | Key for the separate score-submitter role                                             |
| `RANKED_DATABASE_URL`                   | Dedicated PostgreSQL connection string                                                |
| `RANKED_ORIGIN`                         | Exact HTTPS frontend origin, with HTTP permitted for loopback development             |
| `RANKED_CONFIRMATIONS`                  | Number of confirmations before enabling play or reporting a recorded score, default 2 |
| `RANKED_BIND_ADDRESS` and `RANKED_PORT` | Private listener, default `127.0.0.1:8789`                                            |

For local settings stored in the root `.env`, start the worker from the workspace root with `node --env-file=.env --experimental-strip-types apps/worker/src/main.ts`.

Set the frontend's public `VITE_RANKED_CONTRACT_ADDRESS` to the verified contract before building. Serve `/`, `/game`, `/practice`, `/ranked` through the SPA and proxy `/api/ranked/*` to the private worker under the same HTTPS origin. Keep the API route ahead of the SPA fallback. With Vite development, set `RANKED_PROXY_TARGET` to the loopback worker URL. Configure the worker's `RANKED_ORIGIN` to match the origin the pilot actually opens, including the Vite port.

Keep the service signers dedicated to this deployment. All workers for the deployment need the same PostgreSQL database so their advisory lock covers nonce assignment and outbox writes. Monitor signer balances, RPC and Zama availability, and time to confirmation against the published deadlines. The outbox retries signed bytes and reconciles the receipt and contract state. It relies on the configured confirmation policy and the RPC fee estimate.

The verifier receives input frames and computes a plaintext score in memory. Only the encrypted input and proof go on-chain. Access to the durable queue is restricted because replay inputs could reveal the score. The worker clears replay inputs and rebroadcast bytes on final job completion, and prunes expired replay inputs. Set the database's backup and WAL retention to the minimum operational window and restrict their access. Keep these payloads, signed authorizations and cookies out of request capture and telemetry.

When both pilots have recorded scores, the challenge freezes its encrypted outcome. Any connected Sepolia wallet can select **Publish verified result** and relay the Zama proof using its own transaction. The contract verifies the proof against the frozen challenge. Spectators can read the finalized winner or draw. Each participant can select **Reveal my score** to decrypt their own score in browser memory.

Open **Weekly leaderboard** at `/ranked?week=latest` to enter the current eight-pilot board or inspect a prior week by ID. Weeks roll over Thursday at 00:00 UTC. The previous board has a five-minute grace window for already committed runs, subject to each run's submission deadline. A ranked session covers weekly and challenge starts under the same attempt limit. Each pilot can reveal their own encrypted weekly best.

After grace ends, any Sepolia wallet can select **Continue ranking** until the roster is processed, then **Publish verified podium**. The steps retain encrypted standings and can be resumed by another wallet. The finalized board shows only the top three wallets or the occupied subset on a sparse board. Ties go to the earliest committed eligible run that recorded a score. [Local FHE performance](FHE_PERFORMANCE.md#weekly-arcade-leaderboard)

### Configure the Sepolia aircraft shop

Deploy `HermesCosmeticShop` with the verified ranked contract used by the worker and frontend. Set `SHOP_RANKED_CONTRACT_ADDRESS` to that address and `SHOP_TREASURY_ADDRESS` to the wallet that receives the part of each purchase outside the weekly pool. Run `pnpm --filter @hermes/contracts deploy:cosmetic-shop` with the explicitly configured `RANKED_SEPOLIA_RPC_URL` and `RANKED_DEPLOYER_PRIVATE_KEY`. The script reads the 1–5 USDC price list from the shared catalog and records the hosted shop address and confirmed transaction hash in `packages/contracts/deployment.cosmetic-shop.ranked.sepolia.json`. The isolated payout fixture has its own deployment record. Verify the shop bytecode, constructor arguments, catalog prices, and four-slot `getAircraftBuild` read before setting the production `VITE_RANKED_SHOP_CONTRACT_ADDRESS` and rebuilding. Players open `/shop` from either Pilot Duel or Weekly Challenge and use the same wallet ownership and equipped build in both modes. Purchases, approvals, allocation and claims use ordinary wallet transactions. [Circle USDC contract addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses)

At purchase, the pool receives `floor(price / 2)` and the treasury receives the rest. All calculations use the token's six-decimal base units. A pool freezes at the Thursday 00:00 UTC entry cutoff. After the ranked proof finalizes, allocate the frozen pool on the shop page. Each occupied podium slot receives its floor-rounded 50%, 30% or 20% share. Allocation moves the unused shares and rounding dust into the week open at execution. Each winning wallet can claim its fixed award once.

For the database recovery test, set `RANKED_TEST_DATABASE_URL` to a disposable PostgreSQL database and run `pnpm test:integration`. This test uses real PostgreSQL and an injected chain adapter for transport failure and restart scenarios. Contract proof binding and ACL run through the official Hardhat FHEVM fixture. Live two-browser verification has its own acceptance gate. [Arcade Sepolia acceptance](TESTING.md#arcade-sepolia-acceptance)

### Host ranked on Supabase, Fly.io, and Vercel

Use the [ranked hosting guide](RANKED_HOSTING.md) for the selected Supabase project, staged Fly worker image, Vercel setup, and production browser smoke checks.

If ranked service needs to pause, block new requests to `/api/ranked/starts` at the proxy. Keep status and score submission available so committed runs can finish. Keep the existing database and worker through the pending submission windows. If the frontend itself needs rollback, redeploy the prior verified frontend build. On Vercel, clearing both `RANKED_WORKER_URL` and `VITE_RANKED_CONTRACT_ADDRESS` before a rebuild disables ranked entry and keeps practice available.
