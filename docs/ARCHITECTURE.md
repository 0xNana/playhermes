# Architecture

The Solidity contract is the only rules authority. It stores two aircraft per match, public geometry and phase, plus ACL-protected encrypted state. No server stores keys or resolves combat. The Vite client reads the generated ABI using viem/wagmi, signs with the user's wallet, and uses Zama SDK 3.7.2 for proof-backed encrypted inputs and decryption.

## State machine

`Lobby → Active → AwaitingResult → Active | Finished`. Lobby and AwaitingResult expire into Cancelled; Active expires into an opponent timeout victory. Every successful action advances exactly one turn, except attacks which pause until verified settlement. At 32 actions the match ends in a draw. Anyone may relay a valid settlement proof or trigger an expired timeout. The public result handle is immutable during the pending phase.

## Client lifecycle

RainbowKit supplies connection controls; injected wallets work without a WalletConnect project ID. Match and encrypted handles poll every four seconds and contract events invalidate reads. Public logs are limited to the latest 2,000 blocks. Refresh reconstructs the match from its URL ID; private state must be authorized/decrypted again. Account or chain change remounts the game and SDK, disposes memory storage and clears scoped queries. No decrypted telemetry is stored persistently. Late operations verify the current account before state updates or signatures.

SDK encryption creates six euint8 external handles bound to contract and wallet. The transaction sends handles and proof. Private decryption requests only own fields; locks remain contract-owned. Ordinary writes are simulated; FHE writes use an explicit gas limit because randomness is not supported in eth_call. An RPC/SDK failure is reported as a sanitized recoverable error.

## Versions

- Solidity 0.8.27 (npm solc, Cancun, viaIR and optimizer 200) with @fhevm/solidity 0.11.1.
- Official Hardhat plugin/mock-utils 0.4.2, Hardhat 2.28.6 and ethers 6.16.0, matching the official template's environment.
- Zama SDK/react-sdk 3.7.2, verified against current SDK source and installed types.
- React 19.2.4 / Vite 7.3.1, wagmi 2.19.5 / viem 2.57.2 / RainbowKit 2.2.11 and Query 5.90.21. RainbowKit requires wagmi 2; the SDK supports this adapter.
- pnpm 11.11.0 lockfile and explicit native-build allowlist. Tailwind 4.2.1. Vitest 3.2.4 / Playwright 1.58.2.

The application never directly imports deprecated relayer-sdk. The official Hardhat plugin pulls 0.4.1 transitively; that exception is needed for the supported local test environment. Native browser SDK assets make the bundle substantial. CSS supplies motion, with reduced-motion support.

## Sources consulted

- https://github.com/zama-ai/fhevm-hardhat-template
- https://github.com/zama-ai/fhevm-react-template
- https://github.com/zama-ai/sdk
- https://docs.zama.org/protocol/sdk
- https://docs.zama.org/protocol/solidity-guides/smart-contract/acl
- https://docs.zama.org/protocol/solidity-guides/smart-contract/operations/random

No backend, token economy, custody, upgrade administrator or privileged settlement operator is introduced.

The SDK wagmi adapter emits optional-export warnings for wagmi 3 names during bundling. Its source explicitly selects `getAccount`/`watchAccount` on wagmi 2; the tested browser launch path succeeds. These warnings are retained, not suppressed. Production SDK encryption still requires live Sepolia acceptance.
