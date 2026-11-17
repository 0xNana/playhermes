# Confidentiality design

## Data and authorization

| Data                                                         | Visibility                                                |
| ------------------------------------------------------------ | --------------------------------------------------------- |
| Pilots, class, geometry, facing, turn, deadline, action kind | Public                                                    |
| Armor, stealth, ECM, power, ammo, current HP                 | Contract + owning pilot                                   |
| Scan quality and last hit bit                                | Contract + acting pilot                                   |
| Target-lock boolean, random rolls, intermediate damage       | Contract only                                             |
| Continue/winner code for each attack                         | Publicly decryptable; proof verified for state transition |

All external inputs use `FHE.fromExternal` and its proof verification. Six uint8 inputs can total 1530, so budget accumulation uses euint16. Each input is checked ≤8 and total ≤24. Encrypted validity selects either every valid input or the weak fallback (zero armor/stealth/ECM/power, one round per weapon). There is no secret-dependent branch or validity event. Malformed input proofs revert normally. Reusing a valid loadout proof is not a victory replay: the input is still checked and commitment is once per participant/match.

Fresh state handles receive allowThis and allow(owner). targetLock intentionally receives no player ACL. All handles can be inspected in storage; secrecy comes from protocol ACL and encryption, not Solidity private getters. ACL rights are historical and cannot erase intel already learned. Players should never authorize the opponent's ciphertexts.

## Safe arithmetic

Validated stats ≤8; noise ≤16; noise+4 ≤20; attack ≤16. Damage computes max(attack, armor+1)−armor. HP subtracts min(HP, damage). Ammo subtracts a selected 0/1 only when nonzero. Invalid 255 inputs are never admitted into combat arithmetic. Public coordinates are bounded before movement arithmetic.

## Settlement

An engagement freezes the match and creates a fresh encrypted result derived from target HP. Only that result is publicly decryptable. claimWin uses the pending handle plus ABI-encoded claimed result and verifies KMS signatures through `FHE.checkSignatures`. The stored handle binds the proof to this calculation; match ID/status/pendingTurn prevent reuse on later turns. Incorrect winner codes are rejected. Anyone can relay the proof, so an attacker cannot withhold it to monopolize settlement.

## Leakage and limits

Fixed initial HP is known, but subsequent exact damage is hidden from the attacker. Revealing exact damage was deliberately removed because it discloses armor and permits HP reconstruction. The defender knows its HP delta and can infer constraints on attacker power; radar deliberately reveals a coarse inequality on stealth+ECM. Repeated observations provide legitimate tactical inference. FHE does not hide public geometry, transaction timing, action selection, gas, wallet addresses, class or match participation. Cryptography does not protect a compromised wallet/browser or information voluntarily shared by a pilot.
