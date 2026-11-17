# FHE performance

Measured locally using Solidity 0.8.27, optimizer 200, viaIR and official Hardhat plugin 0.4.2. `pnpm test` regenerates `local-fhe-metrics.json`. HCU is **plugin-estimated operation cost**, not observed live coprocessor telemetry. Gas is receipt gasUsed in the local FHEVM environment, not a Sepolia quote.

| Action    |           Local gas | Estimated total HCU | Estimated critical depth |
| --------- | ------------------: | ------------------: | -----------------------: |
| Loadout   | 1,372,962–1,372,986 |           1,469,576 |                  696,032 |
| Move      |             134,683 |                 128 |                       32 |
| Scan      |             240,992 |             386,096 |                  279,000 |
| Primary   |             599,202 |           1,119,288 |                  671,000 |
| Secondary |             635,337 |           1,144,288 |                  671,000 |

These correspond to the balanced-loadout measurement fixture. Loadout calldata gas varies slightly with the generated proof bytes. Other gas differs (the armor fixture measured 616,302 for engagement). All are below the approximate 5–8m HCU target in the local pricing model. No live Sepolia HCU/latency measurement or production guarantee is claimed.

## Operations and optimization

- Loadout: six proof imports, six widening casts/additions, six bounds comparisons, validity ANDs, budget comparison, six encrypted selects, initialization and ACL grants.
- Movement: public geometry and two trivial encrypted lock/scan resets.
- Scan: encrypted noise addition, two comparisons against public signal, lock and quality selections, owner ACL.
- Engagement: one fresh bounded random, ammo comparison, optional lock AND, ECM comparison, hit AND, attack/defense arithmetic, conditional damage, min/sub saturated HP, selected ammo decrement, private hit select and minimum public death/result selection.
- Settlement: signature verification of one handle, without redoing combat.

Budget accumulation alone uses uint16. All other bounded state uses uint8/bool. Scalar operands are used where possible. There are no encrypted board loops; setup loops over exactly six capabilities. The frontend's 8m FHE transaction gas cap is distinct from HCU.

SDK crypto/WASM and wallet adapters dominate browser bundle size; the build's large-chunk warning is a remaining performance limitation. Measure live encryption, confirmation and decryption latency before submission. The replacement deployment uses 180-second turns, but that setting still needs live measurement.
