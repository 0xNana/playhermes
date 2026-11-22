# Three-minute Hermes arcade pitch

Record a real presenter using two independent browser extension wallets on the hosted Sepolia arcade. Capture both pilots' commitments, flights, encrypted submissions, and the verified result. Label cuts across flights and confirmation waits. The challenge is the complete round shown in the submission. [Zama submission requirements](https://forms.zama.org/zama-developer-program-mainnet-season-5-confidential-gaming)

| Time      | Presenter                                                                                                                                                                                                                       | Capture                                                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:22 | “This is Hermes. Strait Run is a 75-second air-combat mission. You can jump straight into practice or invite another pilot to fly the same course.”                                                                             | Presenter, launch the arcade, and show targeting and flight controls.                                                                                |
| 0:22–0:48 | “For this challenge, each pilot authorizes a limited number of starts. We each wait for a Sepolia commitment before launching. Both flights use the same mission seed and rules.”                                               | Split screen for the two wallets, challenge ID, authorization limits, and both confirmed commitments.                                                |
| 0:48–1:31 | “You score by shooting accurately and surviving. We fly asynchronously, so neither player can watch the other’s score as a target to beat.”                                                                                     | Alternate between the two genuine runs. Show hit feedback, a near miss, and the first encrypted score receipt.                                       |
| 1:31–2:07 | “The browser sends the recorded controls. Our verifier replays the mission, computes the score, and encrypts it for the contract. The verifier sees the score during replay. On-chain observers see that a score was recorded.” | Both confirmed score jobs and then the public challenge view with no exact scores displayed.                                                         |
| 2:07–2:39 | “With both entries locked, Zama compares the encrypted scores. I relay the signed result, and the contract checks it against this challenge. The public result is the winner or draw. Each pilot can reveal their own score.”   | Actual result transaction, public winner or draw, then brief owner-only reveal with that pilot’s consent. Keep the other pilot’s exact score hidden. |
| 2:39–3:00 | Close with the verified challenge. If the paid reveal has passed live verification, show how the owner grants one buyer access to one closed score.                                                                             | Use the paid-reveal receipt and buyer view with consent, or close on the public result and presenter.                                                |

Use the actual app URL, challenge ID, and receipt links. Review the recording for browser notifications, private RPC URLs, wallet credentials, and unrelated private data before publishing. Weekly standings can appear as a brief progress shot labeled **Entries open** while the week is open. Add the podium or payout only after its Sepolia receipt confirms.

## Tactical demo script

Record a real person speaking. No synthetic voice or presenter; do not present a local mock run as Sepolia.

Start on the lobby to show both opponent choices. Use **Play Hermes bot** for the judge's solo walkthrough once the worker is hosted. Show the moment you decide whether to break its lock by moving or risk staying in range to fire. Use the two human wallet profiles for the direct ACL denial demonstration.

| Time      | Spoken point                                                                                                                    | Shot                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 0:00–0:20 | “What if you could see your enemy but never know their strength? Visible aircraft. Invisible capabilities. Verifiable combat.”  | Presenter, then real battlefield                      |
| 0:20–0:45 | “Two pilots encrypt private loadouts. Armor, stealth, ammunition and power share a finite budget.”                              | Two profiles, match ID and confirmed commitments      |
| 0:45–1:15 | “A public ciphertext isn't public information. My wallet decrypts my aircraft; the opponent's request is denied.”               | Own decrypt and genuine opposing-wallet ACL rejection |
| 1:15–1:50 | “Scanning costs a turn and reveals private intelligence. My rival can move to break the lock.”                                  | Real scan, private reveal and movement                |
| 1:50–2:20 | “The contract checks encrypted ammo and defenses and draws a fresh encrypted random roll. Neither player supplies the outcome.” | Real attack, private hit/HP and settlement proof      |
| 2:20–2:45 | “Only the minimum result is public. The winner requires a proof checked onchain.”                                               | Genuine final result and verification transaction     |
| 2:45–3:00 | “A transparent chain gives away the enemy's strength. Here you must position, investigate and take risks.”                      | Hypothetical comparison, presenter close              |

## Shot and recording checklist

- Complete live acceptance first, and retain actual match/transaction links.
- Two funded wallets; preflight RPC/relayer; close secret-bearing tabs and notifications.
- Capture readable 1920×1080 footage with network and match ID visible.
- Prepare genuine ACL denial without exposing private keys or unrelated data.
- Capture actual combat/settlement. Label time cuts honestly; never fabricate results.
- Real human face/voice, microphone check, under three minutes.
- Review for keys, seed phrases and private RPC URLs before upload.
- Test video/repository/game links in an incognito browser.

No video has been generated or claimed.
