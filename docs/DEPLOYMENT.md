# Deployment

**Sepolia replacement deployment recorded locally on November 17, 2026.** Contract `0x4b60517FBAF0c945Bc4578E80251c44d99C0316C` at block `12150880`, deployment transaction `0x80f020c49722b33c3b91552b56b16751f472c8d255b2a3bebb11325c42f923c0`. The local frontend environment points to this address and block. Read-only smoke verified exact local bytecode and the 180-second turn constant. No live encrypted match is confirmed.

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
2. Run `pnpm deploy:sepolia`. It validates chain 11155111, deploys and waits two confirmations, writing `packages/contracts/deployment.sepolia.json` with actual address/hash/block.
3. Point `apps/web/.env.local` at the new `address` and `blockNumber` as `VITE_GAME_ADDRESS` and `VITE_DEPLOYMENT_BLOCK`. Use a browser-safe RPC; never put secret-bearing RPC URLs or keys in `VITE_` variables. Injected wallets need no WalletConnect project ID.
4. Restart `pnpm dev` so Vite loads the new environment, then run `GAME_ADDRESS=ACTUAL_ADDRESS pnpm smoke:sepolia` with a working Sepolia RPC. This read-only check compares compiled and deployed bytecode and verifies the game constants; it does not replace a full match.
5. Open the app at http://localhost:5173 in both wallet profiles. Create a **new** match and complete the two-wallet acceptance checklist in TESTING.md. Do not reuse match 2 from the original contract.
6. For hosting, run `pnpm build` and serve `apps/web/dist` over HTTPS with all SDK/WASM chunks. Check encryption and wallet popups on the actual host. Add actual links only after confirmed success.

Contracts are immutable. Changes require a fresh deployment and frontend configuration. No privileged upgrade or settlement operator exists. The UI deliberately disables real gameplay when no deployment is configured.

## Live match 2 observation

Match 2 on the original deployment entered Active with both pilots ready. Turn 1 expired before its action was confirmed. The original contract has a 45-second immutable turn deadline. Match 2 cannot be resumed after its deadline. The replacement is deployed and locally configured; a new match on the replacement is required for full-match acceptance.

The read-only `pnpm --filter @cipherskies/contracts inspect:sepolia` command accepts `GAME_ADDRESS` and `MATCH_ID`, and prints only public match state and events. Match 2 inspection at block 12,150,500 confirmed no action or ending events.
