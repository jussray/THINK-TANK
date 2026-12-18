# Think Tank — JussPay billing contract (fail-closed)

Status: **paid enrollment CLOSED.** No checkout, no prices advertised, no card
collection until every gate below is verified live. Stripe is the rail inside
JussPay; Think Tank never integrates Stripe directly.

## Contract
- Entitlement source: JussPay service binding (`JUSSPAY`) already consumed by
  `front-door/worker.mjs`; inactive entitlement denies paid capability (402),
  wrong-product/unavailable denies closed (503). Covered by
  `tests/frontdoor.test.mjs`.
- Capability policy: `billing.manage` stays `false` in the runtime manifest
  until a live sandbox checkout + entitlement + revocation proof exists.
- Plans (Free / Pro / Team) and prices publish only after: JussPay sandbox
  offer created, checkout proof, webhook/receipt proof, cross-account
  isolation proof (two real accounts), Terms + Privacy live.
- Free-tier limits enforce server-side only after accounts + usage counters
  are verified; never client-side claims.
- Landing truth guard: `tests/landing.spec.js` forbids price/unlimited/API
  claims while gated; `tests/contracts/pricing-truth.test.js` pins the gated
  pricing copy and the absence of checkout links.
