# Pilot briefing

1. Both pilots choose a public class and privately spend up to 24 points. Each of armor, stealth, ECM, power, primary ammo and secondary ammo accepts 0–8. Health starts at 24. Commit once; no resupply or changes after readiness.
2. Create/share/join, then launch after both encrypted loadouts are committed. The creator starts at C06, the challenger at J07, both at altitude 1.
3. Each turn choose exactly one move, scan or engagement. Finish in 180 seconds (transaction inclusion time). A 32-action cap ends indecisive games in a draw. The 8–15 minute match duration is a design target, not a measured promise.

## Classes

Interceptor: +2 attack power. Spectre: +2 radar signal. Classes and selection are public. Private allocation determines the tradeoffs. High ECM reduces hit chance but leaves fewer points for ammo, damage, stealth or armor. Zero-ammo loadouts are legal but strategically weak.

## Geometry

Manhattan distance is |dx| + |dy| + |altitude difference|. Move exactly one cardinal square OR one altitude band. Bands are 0, 1, 2. Never occupy the enemy's exact square and altitude. Facing is chosen on movement and is cosmetic, not an attack bonus. No diagonal moves. Movement invalidates both pilots' locks and current scan-quality fields. Knowledge already learned cannot be erased from a player's memory.

## Radar

Range ≤8. Noise = target stealth + ECM. Signal = 16 − distance + Spectre bonus. Quality is strong (2) when noise + 4 < signal, weak (1) when noise < signal, otherwise no contact (0). Weak or strong grants a contract-owned lock. Only the scanner decrypts quality. Scanning consumes the turn; the opponent may maneuver to break the lock.

## Engagement

Primary range ≤4. Secondary range ≤6 and requires an encrypted lock. Every attempt draws a fresh encrypted uniform roll 0–15. A hit requires ammunition, roll ≥ target ECM, and a lock for secondary. Primary base damage is 3, secondary 6; add Interceptor's 2 and private power, subtract armor, with minimum successful damage 1. HP saturates at zero. Existing ammo decrements by one even when a secondary lock is absent; zero ammo stays zero. Failed private prerequisites spend the turn and cause no damage. Both shot types clear the attacker's lock.

Exact damage is never revealed to the attacker. The attacker can privately learn hit/miss; the target can learn its own updated HP. Public action type, range and timing remain visible. Range affects weapon eligibility and radar signal, not an additional hit roll penalty.

Each shot requires a second, permissionless Verify outcome transaction. The only public encrypted result is 0 (continue), 1 (creator wins) or 2 (challenger wins); KMS signatures are checked by the contract. No subsequent action is possible until settlement.

## Liveness

Active turn expiry awards victory to the other pilot. Lobby expiry after 10 minutes cancels. Pending-result expiry after 10 minutes cancels without declaring a winner if no proof is relayed. The deadline is strict: actions at the deadline are legal, timeout only after it. A new match always uses a new ID.

Balance is initial and needs human playtesting, especially 180-second wallet latency, scan-countermove interactions and the 32-turn draw cap. No ranked rating depends on this untested balance.
