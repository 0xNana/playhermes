# Hermes engineering contract

Build a real confidential two-wallet game. Read `docs/architecture.mdx` and `docs/ranked-play.mdx`.
Use pnpm, TypeScript, Solidity and the official Zama SDK/FHEVM packages. Verify APIs against pinned source. Never import the legacy relayer SDK directly.

- Never expose or persist private scores, wallet keys or permit keys. Public events must not contain secret values.
- Encrypted predicates use FHE operations and select, never Solidity branching. Re-grant ACL on each updated handle.
- Only KMS-verified public result proofs settle ranked results. Bind settlement to the competition and its frozen result. Test replay and timeout races.
- Keep contract ABI generated from compilation. Never invent addresses, transaction hashes, live game data or measured performance.
- Run `pnpm test`, `pnpm typecheck`, `pnpm build`, and `pnpm test:e2e` before delivery; report unavailable external gates honestly.
- After every build attempt, update `internal-docs/implementation.md` when internal docs are supplied. Record what changed, which checks passed or failed, and which gates are still open. Check off milestones only when their acceptance criteria are verified.
- Do not deploy with secrets from files or wallets without the task's authorization. Deployment requires explicitly configured environment variables. Never print secrets.
- Preserve all tests and fix failures. No skipped tests or silent fallbacks from real mode to simulation.
- Scope: Circle Sepolia demo USDC is authorized for snapshot escrow, ten aircraft cosmetics, and weekly Top 3 payouts. Zama testnet cUSDC is authorized for optional Pilot Duel stakes on Sepolia. Protocol staking, mainnet payments, backend custody, and fake video are out of scope. Browser preview is explicitly hypothetical and separate from multiplayer.

Source changes are authorized by the build request. Do not wait for routine design approval.
