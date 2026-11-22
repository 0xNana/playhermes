# FHE performance

Measured locally using Solidity 0.8.27, optimizer 200, viaIR and official Hardhat plugin 0.4.2. `pnpm test` regenerates `local-fhe-metrics.json`. HCU is **plugin-estimated operation cost**, not observed live coprocessor telemetry. Gas is receipt gasUsed in the local FHEVM environment, not a Sepolia quote.

| Action    |           Local gas | Estimated total HCU | Estimated critical depth |
| --------- | ------------------: | ------------------: | -----------------------: |
| Loadout   | 1,372,962–1,372,986 |           1,469,576 |                  696,032 |
| Move      |             134,683 |                 128 |                       32 |
| Scan      |             240,992 |             386,096 |                  279,000 |
| Primary   |             599,202 |           1,119,288 |                  671,000 |
| Secondary |             635,337 |           1,144,288 |                  671,000 |

These correspond to the balanced-loadout measurement fixture. Loadout calldata gas varies slightly with the generated proof bytes. Other gas differs (the armor fixture measured 616,302 for engagement). All are below the approximate 5–8m HCU target in the local pricing model. No live Sepolia HCU telemetry or production guarantee is claimed.

## Observed Sepolia gas

A controlled full encrypted match completed on the replacement deployment on November 17, 2026. These values are transaction receipt `gasUsed`, not HCU or estimates:

| Action                                   |  Observed Sepolia gas |
| ---------------------------------------- | --------------------: |
| Encrypted loadout (two pilots)           | 4,126,193 / 4,128,334 |
| Move (four turns)                        |       657,847–657,994 |
| Scan (three turns)                       |       586,528–588,668 |
| Secondary attack                         |             2,017,064 |
| Primary attack                           |             1,901,243 |
| KMS proof settlement (continue / winner) |     377,322 / 391,936 |

The roughly 4.13m-gas live loadout is substantially above the local 1.37m-gas fixture. The frontend's 8m FHE transaction gas cap covered the live actions. Live wall-clock latency was not instrumented precisely; future acceptance should record timestamps per phase.

## Operations and optimization

- Loadout: six proof imports, six widening casts/additions, six bounds comparisons, validity ANDs, budget comparison, six encrypted selects, initialization and ACL grants.
- Movement: public geometry and two trivial encrypted lock/scan resets.
- Scan: encrypted noise addition, two comparisons against public signal, lock and quality selections, owner ACL.
- Engagement: one fresh bounded random, ammo comparison, optional lock AND, ECM comparison, hit AND, attack/defense arithmetic, conditional damage, min/sub saturated HP, selected ammo decrement, private hit select and minimum public death/result selection.
- Settlement: signature verification of one handle, without redoing combat.

Budget accumulation alone uses uint16. All other bounded state uses uint8/bool. Scalar operands are used where possible. There are no encrypted board loops; setup loops over exactly six capabilities. The frontend's 8m FHE transaction gas cap is distinct from HCU.

SDK crypto/WASM and wallet adapters dominate browser bundle size; the build's large-chunk warning is a remaining performance limitation. Measure live encryption, confirmation and decryption latency before submission. The replacement deployment uses 180-second turns, but that setting still needs live measurement.

## Weekly arcade leaderboard

The eight-pilot fixture in `packages/contracts/test/HermesWeekly.ts` recorded a peak of 671,960 gas per ranking step. The official Hardhat FHEVM plugin estimated a peak of 968,480 global HCU and 583,032 HCU depth across those steps. These are local fixture measurements. Each step processes one roster slot and persists encrypted standings so another wallet can continue after interruption. [Zama HCU guide](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu)

At Sepolia block `12180364`, the executor used `HCULimit v0.5.0` at `0xa10998783c8CF88D886Bc30307e631D6686F0A22`. Its public getters returned a maximum of 20,000,000 HCU per transaction, a maximum depth of 5,000,000 HCU per transaction, and a global block cap of 281,474,976,710,655 HCU. These are configured ceilings. The settlement command reads them again at each receipt block and records the actual `gasUsed`. Week 2969 can start settlement at 00:05 UTC on November 26, 2026. [Verified limiter implementation](https://eth-sepolia.blockscout.com/api/v2/smart-contracts/0xCd9dC3DD488d8f1bB846A6966D20ecdC507Ed79E) · [Limit observation block](https://sepolia.etherscan.io/block/12180364)
