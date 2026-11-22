# Hermes arcade release checklist

Season 5 closes December 14, 2026 at 23:59 AOE. The program requires a functioning Sepolia game with contract and frontend code, a working website, clear documentation, a three-minute real-person pitch, and an X thread or article. Use the verified two-pilot challenge as the full round. Weekly settlement and payouts can be verified after the demo is ready. [Official Season 5 rules](https://www.zama.org/post/zama-developer-program-mainnet-season-5-confidential-gaming) · [Submission form](https://forms.zama.org/zama-developer-program-mainnet-season-5-confidential-gaming)

## Arcade evidence

- [x] Arcade practice, deterministic replay, ranked commitments, durable score submission, challenge settlement, and weekly Top 3 implemented.
- [x] Clean Node 24.21.0 frozen-lockfile install passed the four delivery gates, including 34 Solidity tests and 19 Chromium tests. Lint, formatting, ABI comparison, and PostgreSQL 18 integration also passed locally.
- [x] The three-minute real-person pitch and X announcement are drafted. [Pitch](DEMO_SCRIPT.md) · [X draft](X_ANNOUNCEMENT.md)
- [ ] Verify the GitHub Actions run from the repository published for review.
- [ ] Resolve or document the production dependency advisories before release. On November 22, `pnpm audit --prod` reproduced two high and two moderate advisories in the browser wallet dependency graph. [Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) · [decode-uri-component, high](https://github.com/advisories/GHSA-qr28-fpjm-wq7f) · [decode-uri-component, moderate](https://github.com/advisories/GHSA-vcc3-ghjq-m6fr) · [uuid](https://github.com/advisories/GHSA-w5hq-g745-h8pq)
- [x] Deploy the arcade contract on Sepolia and verify the receipt, constructor roles, creation bytecode, and runtime. Configure the worker and frontend contract addresses. [Ranked deployment record](../packages/contracts/deployment.ranked.sepolia.json)
- [x] Publish verified Solidity source. Sourcify confirms exact creation and runtime matches on Sepolia. [Verified Solidity source](https://repo.sourcify.dev/11155111/0x3A971F66cb5559ea4E6F43475140880263726B57)
- [x] Connect the Fly.io worker to the private Supabase schema and deploy the Vercel frontend. Verify the production pages, the same-origin ranked API, and WebGL practice. [Live Hermes](https://playhermes.vercel.app) · [Ranked hosting guide](RANKED_HOSTING.md)
- [x] Run the genuine Node SDK checks against the deployed score and settlement paths. Capture the accepted score and result receipts plus the address-binding and proof-order rejections. [Ranked proof evidence](TESTING.md#hosted-ranked-acceptance-evidence)
- [x] Verify owner access and third-wallet denial in independent Chromium profiles against a real encrypted score. [Browser ACL evidence](TESTING.md#hosted-ranked-acceptance-evidence)
- [x] Verify the isolated paid-reveal contract on Sepolia, including refunds, replay rejection, expiry race, and buyer-only access. [Receipts and ACL evidence](TESTING.md#confirmed-payment-and-acl-receipts)
- [ ] Complete and record a manually flown arcade challenge in two independent wallet extension profiles. Capture both commitments, both score receipts, and the proof-verified outcome.
- [ ] Complete weekly settlement on Sepolia and record the podium and live performance.
- [ ] Publish the source, real-person video, and X thread or article, then submit their verified links.
- [x] Extend the engineering scope to Sepolia demo USDC reveals, ten cosmetic liveries, and weekly Top 3 payouts. [Scope](../AGENTS.md) · [Payment verification](TESTING.md#confirmed-payment-and-acl-receipts)
