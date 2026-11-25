# Hermes

Hermes is a browser air-combat game built for Zama Season 5. Fly the 75-second Strait Run mission in solo practice, challenge a friend, or compete for the weekly podium. Ranked scores are encrypted on Ethereum Sepolia, where Zama FHE lets the game publish verified results while keeping exact scores private.

[Play Hermes](https://playhermes.vercel.app/) · [Documentation](docs/index.mdx) · [Verified Sepolia duel](https://playhermes.vercel.app/ranked/duel?challenge=11&chain=11155111&contract=0x3A971F66cb5559ea4E6F43475140880263726B57)

![Strait Run gameplay showing the pilot banking past enemy aircraft while the score stays private](docs/media/strait-run-gameplay.gif)

_Agent-flown gameplay from Sepolia Duel #11._

## Game modes

- **Solo Practice.** Fly against five waves of enemies, choose a sky preset, and replay the mission for free without a wallet.
- **Pilot Duel.** Create a duel for a friend's Sepolia wallet and share the invite. Each pilot flies the same mission independently. After both scores confirm, either pilot can publish the verified winner or draw.
- **Weekly Challenge.** Set and improve a weekly personal best. The board accepts up to eight pilots per week and publishes a verified Top 3 after submissions close.

**Controls:** WASD or arrow keys to steer, Space to fire, and Escape to pause. The game requires WebGL 2. Competitive entry is free. Direct on-chain actions may require Sepolia ETH for gas. Optional cosmetic purchases and paid score reveals use Sepolia demo USDC on compatible deployments.

## Quick start

Use Node.js 24 LTS and pnpm 11.11.0.

```bash
git clone https://github.com/0xNana/playhermes.git
cd playhermes
pnpm install --frozen-lockfile
pnpm compile
pnpm dev
```

Open [http://localhost:5173](http://localhost:5173), select **Play Now**, and launch practice. Practice and the local docs need no environment setup. For local competitive play, configure a verified Sepolia deployment and a ranked worker. See the [deployment guide](docs/DEPLOYMENT.md#ranked-arcade) and [environment example](apps/web/.env.example).

## Development commands

| Command                 | Purpose                                                |
| ----------------------- | ------------------------------------------------------ |
| `pnpm dev`              | Start the web development server                       |
| `pnpm compile`          | Compile Solidity and regenerate the shared ABIs        |
| `pnpm test`             | Run the workspace test suites                          |
| `pnpm typecheck`        | Check workspace TypeScript                             |
| `pnpm lint`             | Run ESLint                                             |
| `pnpm format:check`     | Check formatting                                       |
| `pnpm build`            | Compile the contracts and build the production web app |
| `pnpm test:e2e`         | Run the Playwright browser tests                       |
| `pnpm test:integration` | Test the ranked worker against a disposable database   |

Install the browser with `pnpm exec playwright install chromium` before running E2E tests. Set `RANKED_TEST_DATABASE_URL` to a disposable PostgreSQL database for integration tests. See the [verification guide](docs/verification.mdx) for local and Sepolia checks.

## Architecture and privacy

The browser and worker share a deterministic flight simulation. For ranked play, a pilot signs a limited authorization, confirms a run on Sepolia, and flies from that run's seed. The trusted worker receives the recorded controls, replays the flight, and submits an encrypted score. PostgreSQL tracks pending submissions across worker restarts. Replay establishes what the submitted inputs achieved, and those inputs can be automated.

Exact scores and personal bests are encrypted on-chain. A pilot can decrypt their own score. The replay worker derives the score in memory and can retain bounded inputs temporarily for retries. Participation, deadlines, and proof-verified competition results are public. Eligible paid reveals grant a buyer access to one snapshot with the score owner's approval. [Privacy and FHE](docs/privacy-and-fhe.mdx)

| Path                  | Responsibility                                               |
| --------------------- | ------------------------------------------------------------ |
| `apps/web`            | React and Three.js game, wallet UI, and public documentation |
| `apps/worker`         | Ranked API, replay verification, and PostgreSQL job queue    |
| `packages/simulation` | Shared flight rules and replay format                        |
| `packages/contracts`  | Solidity contracts, Hardhat tests, and deployment scripts    |
| `packages/shared`     | Generated contract ABIs and ranked interfaces                |
| `docs`                | Public documentation and deployment guides                   |

[Architecture guide](docs/architecture.mdx) · [Sepolia contracts](docs/smart-contracts.mdx) · [Deployment](docs/DEPLOYMENT.md)

## Contributing

Use pnpm with the checked-in lockfile. Run the checks above before opening a pull request and describe how you verified the change. Regenerate ABIs with `pnpm compile` when contract interfaces change. Keep credentials in ignored environment files. For private vulnerability reporting, see the [security guide](docs/security.mdx).

## License

Licensing terms are currently unspecified in this repository.
