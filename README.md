# Hermes

Hermes is a browser air-combat game for Zama Season 5. Fly Strait Run solo or challenge another pilot to beat your score on the same mission. Ranked scores stay encrypted on Sepolia, and Zama verifies the winner or draw without revealing the exact scores.

## Play on Sepolia

Start with free practice, then connect a Sepolia browser wallet to create a ranked challenge. Send the invite to a second pilot. Each pilot confirms a commitment, flies the same 75-second mission, and submits the recorded controls. After both encrypted scores confirm, select **Publish verified result** to post the winner or draw. [Hermes](https://hermes-nu-azure.vercel.app) · [Ranked challenges](https://hermes-nu-azure.vercel.app/ranked)

A completed Sepolia challenge is available to spectators. Week 2969 closes entries on November 26 at 00:00 UTC and accepts existing runs' scores until 00:05 UTC. The receipt log tracks the separate live payout and paid reveal checks. [Verified challenge](https://hermes-nu-azure.vercel.app/ranked?challenge=2) · [Current verification status](implementation.md#current-status)

## Play locally

Use Node 24 LTS and pnpm 11.11.0.

```bash
pnpm install --frozen-lockfile
pnpm compile
pnpm dev
```

Open `http://localhost:5173` and select **Play Now** to enter `/game`. Select **Launch practice** for the free 75-second mission or **Play ranked** to use a Sepolia wallet. Use WASD or the arrow keys to steer, Space to fire, and Escape to pause. The flight scene requires WebGL 2.

**Ranked challenges** use `/ranked`. An invited pilot and the creator confirm separate commitments on Sepolia and fly the same seeded mission asynchronously. **Weekly leaderboard** uses `/ranked?week=latest` and publishes a proof-verified Top 3 after the entry and score cutoffs. These routes require a configured arcade contract and PostgreSQL worker. [Ranked setup and deployment](docs/DEPLOYMENT.md#ranked-arcade)

## What stays private

| State                                                    | Who can access it                                                                                                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mission, commitment, deadlines, and whether a run scored | Public                                                                                                                                                             |
| Exact run scores and weekly personal bests               | The pilot's wallet can decrypt its own results. On the isolated escrow deployment, owner consent can grant the buyer permanent access to a single closed snapshot. |
| Challenge result and weekly Top 3                        | Public after the corresponding proof is verified on-chain                                                                                                          |
| Replay input frames and the derived plaintext score      | The trusted worker receives input frames and computes the score in memory. It stores bounded replay inputs temporarily for retry and submits an encrypted score.   |

The browser and worker use the same fixed-tick TypeScript simulation. Every ranked flight starts from a confirmed commitment, and the worker recomputes the score from the recorded inputs. This verifies what the inputs achieved. The verifier is trusted to submit that result. Replay can verify automated inputs as well as human inputs.

The pilot signs a short-lived EIP-712 authorization covering the ruleset, relayer, expiry, and maximum attempts. A separate score-submitter wallet encrypts scores. KMS-signed public result proofs are tied to the exact challenge or weekly snapshot. The PostgreSQL outbox makes start and score submissions recoverable after refresh or worker restart.

## Verify

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Set `RANKED_TEST_DATABASE_URL` to a disposable PostgreSQL database and use `pnpm test:integration` for the durable queue integration. GitHub Actions provisions its own PostgreSQL service. The browser regression suite uses a dedicated loopback port, 4175 by default. Set `PLAYWRIGHT_PORT` to override it. [Evidence and open release gates](docs/SUBMISSION_CHECKLIST.md)

## Repository

| Path                  | Role                                                                     |
| --------------------- | ------------------------------------------------------------------------ |
| `apps/web`            | React and Three.js arcade, ranked lobby, and wallet-bound score access   |
| `apps/worker`         | Replay verification, authenticated ranked API, durable transaction queue |
| `packages/simulation` | Shared mission simulation and canonical replay                           |
| `packages/contracts`  | Solidity, official Hardhat FHEVM fixtures, and deployment scripts        |
| `packages/shared`     | Generated contract ABIs and shared ranked interfaces                     |

The tactical game and radar drill are available at `/tactical`. Existing `/?match=…` invites open the tactical match path. [Tactical deployment evidence](docs/COMPETITION_READINESS.md)
