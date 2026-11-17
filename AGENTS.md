# CipherSkies engineering contract

Build a real confidential two-wallet game; read `docs/PLAN.md` and `docs/SPEC.md`.
Use pnpm, TypeScript, Solidity and the official Zama SDK/FHEVM packages. Verify APIs against pinned source. Never import the legacy relayer SDK directly.

- Never expose or persist private loadouts, decrypted intel, wallet keys or permit keys. Public events must not contain secret values.
- Encrypted predicates use FHE operations and select, never Solidity branching. Re-grant ACL on each updated handle.
- Only KMS-verified public result proofs settle combat. Bind settlement to match and turn. Test replay and timeout races.
- Keep contract ABI generated from compilation. Never invent addresses, transaction hashes, live game data or measured performance.
- Run `pnpm test`, `pnpm typecheck`, `pnpm build`, and `pnpm test:e2e` before delivery; report unavailable external gates honestly.
- Do not deploy with secrets from files or wallets without the task's authorization. Deployment requires explicitly configured environment variables. Never print secrets.
- Preserve all tests and fix failures. No skipped tests or silent fallbacks from real mode to simulation.
- Scope: no staking, tokens, payments, backend custody, or fake video. Browser preview is explicitly hypothetical and separate from multiplayer.

Source changes are authorized by the build request. Do not wait for routine design approval.
