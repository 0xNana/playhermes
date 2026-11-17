# Implementation plan

1. Verify official SDK, FHEVM, public decryption and testing APIs; pin a compatible toolchain.
2. Implement/test match lifecycle, encrypted budget validation, movement and ACL.
3. Implement/test scans, combat, KMS settlement, stale proofs and timeout liveness.
4. Generate shared ABI/types; implement wallet, encryption, transaction and private-decryption flows.
5. Build landing, hangar, lobby and tactical battlefield with original aircraft art and explicit states.
6. Verify contract suite, component tests, typecheck, production build and browser flows.
7. Add deployment/smoke scripts, CI, security/performance notes and submission assets; record external gates.

The replacement Sepolia deployment is confirmed at `0x4b60517FBAF0c945Bc4578E80251c44d99C0316C`. A two-signer encrypted match completed as match 2, including KMS-verified combat victory. The local app displayed that public result from the contract without a connected wallet. Browser extension wallet play, hosted frontend, public source and real-person demo remain submission gates; see [competition readiness](COMPETITION_READINESS.md).
