# Hermes

Hermes is a browser air-combat game built for Zama Season 5. Fly the 75-second Strait Run mission in solo practice, challenge a friend, or compete for the weekly podium. Ranked scores are encrypted on Ethereum Sepolia, where Zama FHE lets the game publish verified results while keeping exact scores private.

[Play Hermes](https://playhermes.vercel.app/) · [For judges](#for-judges) · [Documentation](docs/index.mdx) · [Contributing](#contributing)

## For judges

1. **Play a round.** Select **Launch practice** and fly Strait Run. Steer with WASD or the arrow keys and fire with Space. Practice needs no wallet. [Launch Solo Practice](https://playhermes.vercel.app/practice)
2. **Inspect a settled duel.** In the public view for Sepolia Duel 11, both pilots show **Score in** and the result names the verified winner. Their exact scores stay private. This recorded round used automated flight inputs. [Open Duel 11](https://playhermes.vercel.app/ranked/duel?challenge=11&chain=11155111&contract=0x3A971F66cb5559ea4E6F43475140880263726B57)
3. **Verify the result on Sepolia.** Compare the duel ID and winner against the settlement transaction. The ranked contract checks the Zama public-decryption proof against that duel's frozen result. [Settlement receipt](https://eth-sepolia.blockscout.com/tx/0x0587ff1cbcf51bcef3121328f32e844f5c896f981fe5ef4da4292c4ee8464a7a) · [Verified contract source](https://eth-sepolia.blockscout.com/address/0x3A971F66cb5559ea4E6F43475140880263726B57?tab=contract) · [Verification guide](docs/verification.mdx)

To fly a ranked round, use two independent wallets on Ethereum Sepolia. Free Pilot Duels have no entry fee. Direct on-chain actions may require testnet ETH for gas. [Two-wallet walkthrough](docs/ranked-play.mdx#pilot-duel) · [Settled optional cUSDC duel](https://playhermes.vercel.app/ranked/duel?challenge=1&chain=11155111&contract=0xAA8b46266BACD600a6F3e580689117572AcAdf2f)

## Screenshots

![Cockpit view of Strait Run Solo Practice with the hull meter, mission timer, and practice score visible](apps/web/public/art/strait-run-flight.webp)

_Strait Run Solo Practice in Golden Hour._ [Watch the gameplay clip](docs/media/strait-run-gameplay.gif)

![Sepolia Duel 11 spectator view showing two submitted scores and a verified winner](docs/media/duel-11-verified-result.webp)

_Public result from Sepolia Duel 11. Spectators see both submissions and the verified winner._

## Game modes

- **Solo Practice.** Fly against five waves of enemies, choose a sky preset, and replay the mission for free without a wallet.
- **Pilot Duel.** Create a duel for a friend's Sepolia wallet and share the invite. Each pilot signs their own flight clearance and flies the same mission independently. Once both scores are in, any connected Sepolia wallet can publish the verified winner or draw.
- **Weekly Challenge.** Set and improve a weekly personal best. The board accepts up to eight pilots per week and publishes a verified Top 3 after submissions close.

**Controls:** WASD or arrow keys to steer, Space to fire, and Escape to pause. The game requires WebGL 2. Free Pilot Duels and the Weekly Challenge have no entry fee. Direct on-chain actions may require Sepolia ETH for gas. Hangar purchases use Sepolia testnet cUSDC. Eligible paid score reveals use Circle Sepolia USDC.

### Optional Pilot Duel stakes

Select **Add a stake** when creating a duel and choose a testnet cUSDC amount per pilot. Both pilots deposit and verify the same amount before takeoff. After the result is published, the winner selects **Claim prize** and **Verify transfer** to collect the full pot. A draw or an expired duel lets each pilot reclaim their deposit. [How to play a staked duel](docs/ranked-play.mdx#optional-duel-stakes) · [Sepolia verification receipts](docs/TESTING.md#live-testnet-cusdc-duels)

Need testnet cUSDC? Use the same Sepolia wallet you’ll play with to mint mock USDC and wrap it into **cUSDC (Mock)**. [cToken Playground](https://playground.chriswilder.xyz/)

### Aircraft hangar

Preview and buy paint, wings, exhausts, and tails for 1–5 cUSDC per part. Confirm payment in your wallet, then select **Verify checkout** to equip your parts. Half of each item’s price funds the weekly cUSDC prize pool. [Aircraft hangar](https://playhermes.vercel.app/shop) · [Gameplay guide](docs/gameplay.mdx#aircraft-hangar)

## Quick start

Use Node.js 24 LTS and pnpm 11.11.0.

```bash
git clone https://github.com/0xNana/playhermes.git
cd playhermes
pnpm install --frozen-lockfile
pnpm compile
pnpm dev
```

At localhost port 5173, select **Practice**, then **Launch practice**. Practice and the local docs need no environment setup. For local competitive play, configure a verified Sepolia deployment and a ranked worker. [Local Hermes](http://localhost:5173) · [Deployment guide](docs/DEPLOYMENT.md#ranked-arcade) · [Environment example](apps/web/.env.example)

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

1. Create a branch and follow the [quick start](#quick-start). Use pnpm with the checked-in lockfile and read the [engineering contract](AGENTS.md) before changing ranked or contract behavior.
2. Run `pnpm test`, `pnpm typecheck`, `pnpm build`, and `pnpm test:e2e` before opening a pull request. For contract changes, regenerate the shared ABIs with `pnpm compile` and include any generated changes.
3. In the pull request, explain what changed, how to reproduce it, and which checks ran. For visible changes, include a screenshot. When verifying a ranked change on Sepolia, link the relevant receipts and report any checks still pending.

Keep credentials in ignored environment files. Report vulnerabilities privately through the process in the [security guide](docs/security.mdx).

## License

Licensing terms are currently unspecified in this repository.
