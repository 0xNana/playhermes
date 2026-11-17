# Threat model and review

This project has **not received an external security audit**. Local FHEVM uses the official mock infrastructure; it does not prove live network availability or cryptographic implementation security.

## Adversaries and defenses

- Third party or wrong-turn pilot: participant, phase, deadline and owner checks on every action.
- Budget attacker: input proof verification, uint16 sum, per-stat bound and encrypted whole-loadout neutralization. No encrypted condition is treated as a Solidity boolean.
- Underflow/overflow: bounded intermediates, saturated ammo and HP, range validation.
- Unauthorized reader: owner-specific fresh ACL; locks/randomness/damage never granted to players. Tests explicitly attempt opposing-wallet decryption.
- Forged result: KMS verification against current stored handle. Wrong cleartext, malformed proof, stale turn and replay all rejected.
- Griefing/AFK: public deadlines, permissionless timeout/settlement, pending phase cancellation during decryption outages. Cancellation can deny a result when infrastructure is unavailable; no false victory is invented.
- Match contamination: separate mapping keys, unique IDs, once-only readiness and immutable pending result during resolution.
- Browser cross-account exposure: SDK memory-only storage, account+chain keyed provider, disposal of pending sessions, query clearing, current-account checks around async work. Refresh requires decryption again. No localStorage of loadouts or plaintext intel.
- RPC errors: sanitized user messages avoid exposing private input data; no secret logging.

## Assumptions

Ethereum ordering/finality, Zama ciphertext verification/ACL, coprocessor correctness and KMS threshold signatures are trusted per protocol design. Relayer availability affects play; public deadlines bound stalls. Public RPC can censor/delay responses; users may configure another endpoint. A reorg can replace one-confirmation actions; tournament operation should consider more confirmations and longer timers. Client bundle and dependencies must be served securely over HTTPS.

## Residual work

Live two-wallet Sepolia test, wallet-extension account-change tests, browser failure injection coverage, human balance testing and independent security review remain essential. No production-readiness claim should be inferred from green local tests. No funds are accepted by game functions. There is no upgrade/admin emergency role.
