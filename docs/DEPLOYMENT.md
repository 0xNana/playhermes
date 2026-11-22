# Deployment

**Sepolia replacement deployment recorded locally on November 17, 2026.** [Verified contract source](https://sepolia.etherscan.io/address/0x4b60517FBAF0c945Bc4578E80251c44d99C0316C#code) at `0x4b60517FBAF0c945Bc4578E80251c44d99C0316C`, block `12150880`, deployment transaction `0x80f020c49722b33c3b91552b56b16751f472c8d255b2a3bebb11325c42f923c0`. The local frontend environment points to this address and block. Read-only smoke verified exact local bytecode and the 180-second turn constant. A complete two-signer encrypted match finished on this deployment as match 2; browser extension wallet acceptance remains pending.

The tactical contract builds as `HermesTacticalGame`. The explorer hosts the source used to verify the recorded deployment. Its smoke check pins the full on-chain runtime hash and compares the compiled executable, allowing only the source metadata hash to differ.

Use Node 24 LTS and pnpm 11.11.0:

```bash
pnpm install --frozen-lockfile
pnpm compile
pnpm test
pnpm typecheck
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

The complete local match smoke runs in the official Hardhat FHEVM test environment. A bare local RPC alone is not a browser-compatible FHE relayer; the browser currently targets real Sepolia.

1. For a future deployment, copy root `.env.example` to `.env`. Configure `SEPOLIA_RPC_URL`, funded `DEPLOYER_PRIVATE_KEY`, and optionally `ETHERSCAN_API_KEY`. Never commit this file or put secrets in VITE\_ variables.
2. Run `pnpm deploy:sepolia`. It validates chain 11155111, deploys and waits two confirmations, writing the address, block, deployment transaction hash, and runtime code hash to `packages/contracts/deployment.sepolia.json`.
3. Point `apps/web/.env.local` at the new `address` and `blockNumber` as `VITE_GAME_ADDRESS` and `VITE_DEPLOYMENT_BLOCK`. Use a browser-safe RPC; never put secret-bearing RPC URLs or keys in `VITE_` variables. Injected wallets need no WalletConnect project ID.
4. Compile for Sepolia before verification with `pnpm --filter @hermes/contracts exec hardhat compile --network sepolia --force`. The FHEVM plugin uses a separate configuration for local tests. Set `ETHERSCAN_API_KEY` in the ignored root `.env`, then run `pnpm --filter @hermes/contracts verify:sepolia ACTUAL_ADDRESS`. The November 17 verification used Etherscan's V2 API after Hardhat's HTTP client timed out, and Etherscan returned `Pass - Verified`.
5. Restart `pnpm dev` so Vite loads the new environment, then run `GAME_ADDRESS=ACTUAL_ADDRESS pnpm smoke:sepolia` with a working Sepolia RPC. The smoke check verifies game constants and requires an exact runtime match for addresses outside the recorded deployment. Complete a full match for gameplay acceptance.
6. Open the app at http://localhost:5173 in both wallet profiles. Create a **new** match and complete the browser-wallet acceptance checklist in TESTING.md. Existing matches are historical evidence, not reusable for a fresh full-match test.
7. For hosting, run `pnpm build` and serve `apps/web/dist` over HTTPS with all SDK/WASM chunks. Check encryption and wallet popups on the actual host. Add actual links only after confirmed success.

Contracts are immutable. Changes require a fresh deployment and frontend configuration. No privileged upgrade or settlement operator exists. The UI deliberately disables real gameplay when no deployment is configured.

## Original deployment's expired match 2

Match 2 on the original `0x148dcEcD6650cBcA7923Ae73078D36844D3Ec45b` deployment entered Active with both pilots ready. Turn 1 expired before its action was confirmed. That contract has a 45-second immutable turn deadline. This expired match cannot be resumed. Match 2 on the replacement contract is a different match and completed with a KMS-verified combat victory; see [testing](TESTING.md).

The read-only `pnpm --filter @hermes/contracts inspect:sepolia` command accepts `GAME_ADDRESS` and `MATCH_ID`, and prints only public match state and events. Match 2 inspection at block 12,150,500 confirmed no action or ending events.

## Ranked arcade

`HermesRanked` uses an independent deployment and can be configured alongside the tactical game. Ranked participants use EOA wallets for the current EIP-712 flow. The creator uses their wallet to create a challenge for a specific invitee. One signed session gives the configured relayer up to three starts in the Strait Run ruleset for ten minutes. Each run has its own five-minute submission window.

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

Set the frontend's public `VITE_RANKED_CONTRACT_ADDRESS` to the verified contract before building. Serve `/`, `/game`, `/practice`, `/ranked`, and `/tactical` through the SPA and proxy `/api/ranked/*` to the private worker under the same HTTPS origin. Keep the API route ahead of the SPA fallback. With Vite development, set `RANKED_PROXY_TARGET` to the loopback worker URL. Configure the worker's `RANKED_ORIGIN` to match the origin the pilot actually opens, including the Vite port.

Keep the service signers dedicated to this deployment. All workers for the deployment need the same PostgreSQL database so their advisory lock covers nonce assignment and outbox writes. Monitor signer balances, RPC and Zama availability, and time to confirmation against the published deadlines. The outbox retries signed bytes and reconciles the receipt and contract state. It relies on the configured confirmation policy and the RPC fee estimate.

The verifier receives input frames and computes a plaintext score in memory. Only the encrypted input and proof go on-chain. Access to the durable queue is restricted because replay inputs could reveal the score. The worker clears replay inputs and rebroadcast bytes on final job completion, and prunes expired replay inputs. Set the database's backup and WAL retention to the minimum operational window and restrict their access. Keep these payloads, signed authorizations and cookies out of request capture and telemetry.

When both pilots have recorded scores, the challenge freezes its encrypted outcome. Any connected Sepolia wallet can select **Publish verified result** and relay the Zama proof using its own transaction. The contract verifies the proof against the frozen challenge. Spectators can read the finalized winner or draw. Each participant can select **Reveal my score** to decrypt their own score in browser memory.

Open **Weekly leaderboard** at `/ranked?week=latest` to enter the current eight-pilot board or inspect a prior week by ID. Weeks roll over Thursday at 00:00 UTC. The previous board has a five-minute grace window for already committed runs, subject to each run's submission deadline. A ranked session covers weekly and challenge starts under the same attempt limit. Each pilot can reveal their own encrypted weekly best.

After grace ends, any Sepolia wallet can select **Process next ranking step** until the roster is processed, then **Publish verified podium**. The steps retain encrypted standings and can be resumed by another wallet. The finalized board shows only the top three wallets or the occupied subset on a sparse board. Ties go to the earliest committed eligible run that recorded a score. [Local FHE performance](FHE_PERFORMANCE.md#weekly-arcade-leaderboard)

### Configure the Sepolia livery shop

Deploy `HermesCosmeticShop` with the verified ranked contract used by the worker and frontend. Set `SHOP_RANKED_CONTRACT_ADDRESS` to that address and `SHOP_TREASURY_ADDRESS` to the wallet that receives the part of each purchase outside the weekly pool. Run `pnpm --filter @hermes/contracts deploy:cosmetic-shop` with the explicitly configured `RANKED_SEPOLIA_RPC_URL` and `RANKED_DEPLOYER_PRIVATE_KEY`. The script sets each livery to 1 demo USDC and records the address and confirmed transaction hash in `packages/contracts/deployment.cosmetic-shop.sepolia.json`. Verify the shop bytecode and constructor arguments before setting the public `VITE_RANKED_SHOP_CONTRACT_ADDRESS` and rebuilding. Purchases, approvals, allocation and claims use ordinary wallet transactions from `/ranked?shop`. [Circle USDC contract addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses)

At purchase, the pool receives `floor(price / 2)` and the treasury receives the rest. All calculations use the token's six-decimal base units. A pool freezes at the Thursday 00:00 UTC entry cutoff. After the ranked proof finalizes, allocate the frozen pool on the shop page. Each occupied podium slot receives its floor-rounded 50%, 30% or 20% share. Allocation moves the unused shares and rounding dust into the week open at execution. Each winning wallet can claim its fixed award once.

For the database recovery test, set `RANKED_TEST_DATABASE_URL` to a disposable PostgreSQL database and run `pnpm test:integration`. This test uses real PostgreSQL and an injected chain adapter for transport failure and restart scenarios. Contract proof binding and ACL run through the official Hardhat FHEVM fixture. Live two-browser verification has its own acceptance gate. [Arcade Sepolia acceptance](TESTING.md#arcade-sepolia-acceptance)

### Host ranked on Supabase, Fly.io, and Vercel

Use the [ranked hosting guide](RANKED_HOSTING.md) for the selected Supabase project, staged Fly worker image, Vercel setup, and production browser smoke checks.

If ranked service needs to pause, block new requests to `/api/ranked/starts` at the proxy. Keep status and score submission available so committed runs can finish. Keep the existing database and worker through the pending submission windows. If the frontend itself needs rollback, redeploy the prior verified frontend build. On Vercel, clearing both `RANKED_WORKER_URL` and `VITE_RANKED_CONTRACT_ADDRESS` before a rebuild disables ranked entry and keeps practice available.
