# Hermes bot

Choose **Play Hermes bot** to reserve the second seat for the bot's public wallet. Commit your loadout to call it in, wait for both pilots to be ready, then launch. **Create match with invite** uses the existing human flow. Both paths use the same Sepolia contract, turn clock, FHE armor and ammo, encrypted rolls, and KMS proof verification.

The bot approaches from outside weapon range. It trades turns to scan at range and uses a secondary shot when its own scan confirms a lock. Change position or altitude to break locks, or move inside primary range to put pressure on it. The bot varies its airframe and encrypted point allocation every match. Its decisions use public geometry and its own ammo and scan quality. The worker never asks for the human pilot's handles or signs with the human wallet.

If a private read fails, the bot can maneuver or use a primary round that it can prove remains from its own minimum starting ammo and the number of turns already played. Secondary fire requires a current decrypted scan.

## Run the bot

1. Fund a dedicated wallet with Sepolia test ETH. Set its `HERMES_BOT_PRIVATE_KEY` in the ignored root `.env`. Set `GAME_ADDRESS`, `SEPOLIA_RPC_URL`, and `HERMES_BOT_FROM_BLOCK` using the target deployment. Use the same discovery start block after restarts to recover earlier matches. The worker can also read an ignored env file named by `HERMES_BOT_ENV`.
2. Run `pnpm bot`. The service prints its public wallet address and status port after checking the deployment. Only one service should sign from this wallet.
3. Set `VITE_HERMES_BOT_ADDRESS` and `VITE_HERMES_BOT_STATUS_URL` in `apps/web/.env.local`. Use `http://localhost:4180/status` locally. Restart Vite. For hosted play, run the bot under a process supervisor and expose `GET /status` on HTTPS through your reverse proxy. Use that HTTPS URL in the frontend build. The status endpoint reports public identifiers and availability; it cannot trigger transactions.

The worker plays one match at a time. It only joins lobbies reserved for its wallet after the human loadout is committed. It waits for the human to launch, settles both pilots' shots when KMS returns the signed result, and handles expired active turns. If the bot goes offline during a match, a player can still relay a valid proof or resolve the timeout from the UI. Default fee cap is 5 gwei and the service keeps a 0.005 Sepolia ETH reserve. Fund the dedicated wallet with a bounded budget and monitor fees, RPC, and relayer availability. Public logs contain transaction hashes and operational phases.

For a one-match local preview, run `pnpm bot --preview` with the two Sepolia test wallets already configured in `apps/web/.env.local`. The worker serves status on loopback, uses `PLAYER_TWO` as the bot, and only accepts a new match from `PLAYER_ONE`. Set the public bot address and status URL in the frontend as above, then connect `PLAYER_ONE` in your browser wallet. The preview waits up to 30 minutes for the first eligible lobby.

## Verify a real match

Use two distinct Sepolia test wallets in the ignored `apps/web/.env.local`. `pnpm bot:smoke` checks the configured deployment and public balances. `pnpm bot:smoke --run` spends testnet gas to play one match: `PLAYER_ONE` drives a scripted human pilot and `PLAYER_TWO` runs the actual worker restricted to that match ID. The run verifies a bot turn and a decisive on-chain combat result. It does not start or advertise a public bot service.

If the smoke runner stops, use `pnpm bot:smoke --resume=MATCH_ID` before the current deadline. The runner checks that both wallet roles match and recovers ammo use from confirmed public actions.

## Sepolia evidence

Match **3** completed in a controlled live run on November 18, 2026. Hermes bot joined the reserved seat, encrypted and committed its loadout, moved, scanned, fired and relayed signed results. The contract awarded the bot a combat win on turn **12**. The [final settlement transaction](https://sepolia.etherscan.io/tx/0x321f1b3ff0b9f2249b28880e36c023bbfc1a1c9c7b8c138ce02c139a80734aa5) emitted `MatchEnded` with reason `0`. The smoke runner resumed the same match after wallet and stale RPC reads interrupted the first attempts. A repeat test from a browser wallet and a publicly hosted bot worker remain pending.
