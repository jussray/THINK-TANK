# THINK-TANK

## Current evidence snapshot — 2026-12-20

**Application-code commit audited:** `328fe9b757539a52cc40ba9bd764589360330d46`. The status update is documentation-only; the live front-door binding mismatch remains.

- **Verified on this main:** the interview-loop Playwright suite passed 56 tests, covering the local-first deterministic Idea Record flow, recovery, import/export, capability-policy behavior and mobile layout. This is browser proof for the tested application slice, not proof of hosted accounts, provider AI, billing or cross-device sync.
- **Access configuration: PARTIALLY VERIFIED; deployed binding gate FAILED.** The read-only configuration audit confirmed the intended public bypass, owner-only origin policy and service binding. The deployed front-door version check failed because version 10 lacks the required `FIRECRAWL_RESEARCH_BUDGET` binding.
- **Runtime drift confirmed:** current source declares the Firecrawl research binding, while the 100%-traffic front-door Worker version 10 (deployed 2026-12-13) does not contain it. Both `TT_FIRECRAWL_ENABLED` and `TT_EXA_ENABLED` are false in that serving version. Provider-backed research is therefore **not launched**.
- **Deployment: HELD.** The manual cutover workflow requires exact-current-main authority and explicit cutover confirmation. Do not create bindings, alter shared Access policies, or deploy around that workflow.
- **Verified product boundary remains V0:** deterministic local-first interview, Idea Record persistence/recovery, portable import/export and heuristic analysis. External provider execution, hosted account persistence, team, billing and API access are not verified.

The [Playwright proof](https://github.com/jussray/THINK-TANK/actions/runs/50637660109) and [Access boundary audit](https://github.com/jussray/THINK-TANK/actions/runs/50637660069) must be read together: a green product browser suite does not erase the failed deployed-binding gate. Re-read the live Worker version, binding inventory, Access policy and exact main before changing this snapshot.


Think Tank interviews a founder's idea, challenges the answers, scores a fixed rubric, synthesizes a durable Idea Record, and preserves versions for later pivots.

## Current verified product boundary

V0 proves one deterministic, local-first end-to-end loop:

1. Enter an idea.
2. Answer four interviewer questions.
3. Persist answers into one Idea Record.
4. Run deterministic Critic, Scorecard, Synthesizer, and Matchmaker passes over that shared record.
5. Save a version receipt.
6. Reload and recover the record from browser storage, including an in-progress interview.
7. Export the Idea Record as a versioned JSON artifact.
8. Import a valid Think Tank export into another browser session, including resuming an in-progress interview.
9. Continue the same Idea Record through later pivots without replacing its identity.

The deterministic role logic is intentionally **not** presented as production AI. The scorecard is a structured heuristic based on founder-provided answers, not external market validation or proof of demand.

Provider-backed agents, server-side persistence, authentication, billing, Team, and API access remain outside the verified V0 slice until separately implemented and proved.

## Interview recovery and staged account/AI implementation

The local interview records answers before computing the final assessment. If an interruption leaves all four answers saved but no completed assessment, reopening the record offers **Finish assessment**. This action reuses the recorded answers and Idea Record identity instead of starting a new idea or adding a fifth answer. Concurrent submissions are guarded in the page controller. Regression coverage is in `tests/interview.spec.js`; exact-head browser execution is required before claiming the recovery path is verified.

The account API and private idea-vault code are present in `worker/secure-api.mjs`. The staged founder-only AI interview and synthesis gateway requires an authenticated owner, explicit consent, server-side model credentials, and the AI rate-limit binding. These are source implementations, not evidence of live account sessions, cross-device recovery, provider execution, or a production cost ceiling. Keep external AI disabled until the authorization and spend gates are satisfied. The local heuristic remains available without an external provider.

The supplied December 1 design export is a design reference, not an executable production baseline. The functional prototype adds a version-bound validation checklist and founder-reported evidence notes to the existing Idea Record. Evidence coverage counts distinct categories, never modifies the heuristic score, and never claims independent verification. Prior assessment plans remain portable when pivoting. These source changes require exact-head tests and visual review. Keep the existing approved cinematic design contract and actual Idea Record workflow; do not substitute mock scores, sample companies, decorative controls, or the exported design runtime for working application behavior.

## Capability truth

The interview page (`index.html`) checks its browser actions against one project-owned capability policy. The other pages (`workspace.html`, `landing.html`) do not load that policy, so it is not a platform-wide gate.

Currently enabled and proved:

- read and edit the local Idea Record;
- run the deterministic analysis;
- export a portable Idea Record;
- import a valid portable Idea Record.

Currently disabled and **not** claimed as implemented:

- external research execution;
- provider-backed agent execution;
- team-member invitation;
- billing management;
- terminal decision approval.

Human authority and runtime capability are separate concepts. A future approval or provider connection must not make a capability true until the corresponding product path is implemented and proved.

## Why portability matters

An Idea Record is project-owned state, not a provider artifact. The `think-tank-export-v1` JSON envelope gives the founder a manual recovery and transfer path even if a future hosting, auth, database, or AI provider changes.

Import is fail-closed: unknown formats and structurally invalid Idea Records are refused rather than silently becoming canonical state.

## Run locally

```bash
npm install
npm run serve
```

Open `http://127.0.0.1:4173`.

## Runtime identity manifest

Every inspected static build produces `_site/version.json` as `ThinkTankRuntimeManifestV1`. It records non-secret runtime identity including:

- the exact source commit SHA;
- runtime environment label;
- deterministic engine and rubric versions;
- Idea Record schema version;
- local capability profile and snapshot;
- `package.json` fingerprint and dependency-lock presence/fingerprint;
- the exact packaged file list;
- a non-secret manifest fingerprint.

- a `sha256` of every packaged file's contents.

`npm run check:runtime-manifest` independently recomputes those values — including re-hashing the packaged bytes of each served file — and fails if the packaged artifact does not match the expected source subject.

This content binding is what makes the manifest an attestation of the *served application* rather than of its own metadata. `tests/scripts/gate-mutation.test.js` proves the check fails on a tampered artifact; a gate that has never been shown to fail is not evidence.

Direct dev dependency versions are pinned, but this repository does **not** currently commit a `package-lock.json`. The manifest exposes that fact instead of hiding it. Transitive fresh-install reproducibility therefore remains unproved until a trustworthy lockfile is generated and verified.

## Verified offline continuity artifact

Build the inspected static artifact:

```bash
npm run build:static
npm run check:runtime-manifest
```

The current V0 artifact can also be opened directly from `_site/index.html` with no local server. CI proves this path in Chromium with the network disabled: the founder can complete the deterministic interview, persist and recover the Idea Record across reload, and export portable JSON.

This is a **Chromium-tested deterministic continuity guarantee**, not a claim that every browser treats `file://` storage identically. It also does not make provider-backed AI, server sync, auth, billing, or public deployment available offline.

## Verify with Playwright

```bash
npx playwright install chromium
npm run test:e2e
npm run build:static
npm run check:runtime-manifest
npm run test:e2e:file
npm run test:e2e:artifact
```

The proof chain covers:

- exact checked-out source identity;
- storage and domain boundaries;
- deterministic golden tests and capability-policy tests;
- the full founder interview;
- interrupted-interview recovery;
- stable Idea Record identity across pivots;
- deterministic Critic, Scorecard, Synthesizer, and Matchmaker output;
- browser persistence across reload;
- portable JSON export, restore, and in-progress resume;
- refusal of malformed or unknown imported state;
- refusal of corrupt stored state as canonical product state;
- truthful capability policy in the browser;
- inspected artifact secret/path checks;
- runtime-manifest identity verification;
- offline `file://` execution from the packaged `_site` artifact in Chromium;
- served packaged-runtime Playwright;
- mobile layout without horizontal overflow.

## Public deployment boundary

**Canonical public entrance:** https://thinktank.jussco.company/ is served by the dedicated `think-tank-public-front-door` Cloudflare Worker. https://www.thinktank.jussco.company/ redirects permanently to the canonical hostname, preserving paths and queries.

The public product surface is limited to the welcome page, account entry, required presentation assets and release metadata. `workspace.html` is private and requires a verified account session, as do the interview, onboarding and app code. The public front-door Worker verifies sessions before forwarding protected assets to the `think-tank` Worker through an internal Cloudflare service binding. Private responses are not cached or indexed. This is the intended source contract, not a live-deployment claim.

**Protected origin:** https://thinktank-app.jussco.company/ reaches the separate `think-tank` Worker. A read-only audit on 2026-11-24 first observed a shared `Login` policy with `non_identity` → `linked_app_token` (issued for `sekret-backend`), not the One-time PIN rule seen on 2026-11-13. That shared policy is referenced by six Workers, so it must not be edited globally.

**Applied on 2026-11-24:** An application-specific `Allow` policy named `Think Tank origin - owner mailboxes` was created using three existing authorized owner identities, then the application was updated to reference **only** that policy. A fresh Cloudflare API read confirmed that the protected Worker destination was unchanged and that Think Tank **no longer references the shared `Login` policy**. The six-app reusable `Login` policy itself remained unchanged. These are observed configuration results, **not** authorized/unauthorized user-session or production-browser proof.


**Intentional public bypass:** Cloudflare's Access application `think-tank-public-front-door - Public Only` currently uses `Bypass` → `Everyone`. Cloudflare documents that a public Worker may require exactly this Worker-level bypass when account-wide Worker Access is enabled. Security Insights flagged it as `access_policy_insecure` (Critical) on 2026-11-11, even though the founder-approved product boundary requires anonymous entry. **Do not replace the public bypass with an owner-only rule, remove it, or archive the finding as repaired without checking account-wide Access settings and independently verifying public/private flows.** The Security Insights finding remains active; a renewed classification attempt on 2026-11-24 returned HTTP 401 (missing Security Insights write permission). No finding was archived, dismissed, or marked repaired.

**Single deployment owner:** `wrangler.jsonc` binds only `thinktank-app.jussco.company/*`, never either public hostname. The public Worker, route/binding mapping, and WWW redirect are managed in Cloudflare separately from Workers Builds. Cloudflare is the sole publication path; the GitHub Pages workflow was removed. `.github/workflows/deploy-worker.yml` is manual-only and must not compete with Workers Builds. `.github/workflows/verify-live.yml` provides the separate exact-source, live-artifact proof (it requires an authorized Access session for the protected origin).

**Historical live proof, not current verification:** On 2026-10-28, the public hostname served 29/29 hashed files matching the inspected source artifact, a browser journey through `workspace.html` completed without an Access wall, and the protected origin challenged for Access. These receipts do not establish live reachability or private-owner authorization on 2026-11-13; both require a fresh independent check.

**2026-11-24 live anonymous browser witness:** Cloudflare Browser Rendering ran Playwright against the production public hostname at a 390 × 844 mobile viewport. The homepage, interview (`/index.html`), workspace (`/workspace.html`), sign-in (`/signin.html`), and `/version.json` returned HTTP 200 without a Cloudflare Access wall or horizontal viewport overflow. The protected origin presented a Cloudflare Access sign-in page instead of the app. The public runtime manifest reported SHA `9ee418840401e1ecb96c618386815bd3b49883c2`, matching the inspected GitHub `main` SHA at the time; it declared 33 hashed files. This is a genuine anonymous browser and manifest identity witness, **not** authorized-owner sign-in proof, unauthorized authenticated identity proof, or independent 33-file byte-for-byte verification.

**2026-11-25 production asset attestation:** Cloudflare Browser Rendering fetched all 33 files listed by the public `version.json`, bound to GitHub `main` SHA `9ee418840401e1ecb96c618386815bd3b49883c2`. Twenty-four network responses matched their declared SHA-256 hashes as returned. Six HTML responses contained exactly one injected Cloudflare Web Analytics beacon each; removing only that identified insertion restored their declared hashes. Three CSS response bodies showed reversible character-encoding conversion in the browser-testing response; reversing it restored their declared hashes. No unexplained file-content differences remained. **This is 33/33 source-content parity after explicitly attributed transformations, not 33/33 raw HTTP byte parity.** Cloudflare zone Auto Minify (CSS/HTML/JS) was observed off. No Cloudflare production setting was changed.

The branch's `scripts/edge-asset-attestation.mjs` makes the live Node verifier accept **only** a narrow, validated Cloudflare Web Analytics HTML insertion, recording the number of normalized files. It does not normalize CSS, unknown scripts, altered page content, or forged manifests. Unexpected differences fail closed. This source change has its own tests and must pass exact-head CI before any merge. The Cloudflare Security Insights finding classification remains blocked by permission, separately from source-byte proof.

**2026-11-25 independent policy-test receipt:** Cloudflare Access policy-test `572e68bf095918b2b532000d7635da252842c8fb2559373e14766b35ebea526f` evaluated the current application-specific `Think Tank origin - owner mailboxes` Allow policy against three existing Access users. The test finished `complete`: **1 allowed, 2 blocked, 0 errors (100% processed)**. This is a simulated authorization-policy evaluation, **not** successful interactive owner login or a completed unauthorized-identity browser denial. A scoped read of the Think Tank origin Access authentication logs beginning `2026-11-25T00:00:00Z` returned zero events; no real session can be attested from that window. No user identifiers or owner email addresses are published in this receipt.

**Security Insights permission boundary:** The intentional `Bypass → Everyone` front-door application remains flagged Critical. An attempt on 2026-11-25 to classify the policy as `accept_risk` returned HTTP 401 and `You need write permissions to change the insight classification`. The original finding therefore remains active. Do not mark it fixed or alter the founder-approved public-bypass rule simply to clear the alert. Classification requires a separately authorized Cloudflare Security Insights write scope.

## Cloudflare Access drift verification (read-only)

`scripts/access-boundary-contract.mjs` defines the observed public-front-door, private-origin, owner-selector, and service-binding configuration requirements. `npm run test:unit` runs its local regression tests. The separate `scripts/verify-access-boundary.mjs` reads Cloudflare's API and refuses to certify an unexpected policy; it **never writes** to Cloudflare, prints no owner email addresses, and cannot demonstrate successful user login.

`.github/workflows/access-boundary-audit.yml` runs the source contract, full unit suite, runtime artifact checks, and storage/domain constraints automatically on pushes and PRs. Its independent production-account API inspection runs on trusted `main` pushes and on `workflow_dispatch` and requires the GitHub Secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_ACCESS_READ_TOKEN`. Grant that token Access Applications & Policies **read**, plus Workers Scripts **read**, not edit or deploy. Missing secrets must fail the manual audit, not silently pass.

Read-only local invocation (after providing secrets via an approved secure environment, never a committed file):

```bash
node scripts/verify-access-boundary.mjs
```

The configuration audit is not a replacement for signed-out public-browser, authorized owner, unauthorized visitor, source-SHA, or runtime-asset verification.

### Owner sign-in evidence gate (not yet completed)

`scripts/verify-owner-login-witness.mjs` is a **read-only** follow-up for the outstanding real-owner authentication gate. It checks Cloudflare Access authentication events from the previous 24 hours for the **private Think Tank origin application only**, compares successful Access login identities against the application's current three-email Allow policy, rejects an approved non-owner, fails closed on absent or incomplete evidence, and prints counts only. It never requests a founder password, reads browser cookies, sends emails, or writes Cloudflare policies.

After this branch becomes available in the default-branch GitHub workflow, the founder can sign in independently through `https://thinktank-app.jussco.company/` using an already-authorized Cloudflare identity and then manually dispatch `.github/workflows/access-boundary-audit.yml` with `verify_owner_login=true`. The manual workflow requires `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_ACCESS_READ_TOKEN` GitHub secrets; the API token also needs **Access: Audit Logs Read**. Missing credentials, missing owner login evidence, or an unexpected allowed user must fail, not silently pass. The PR source contract never reads account data; trusted main pushes may run the read-only configuration audit.

**Evidence distinction:** A successful owner login event establishes that Cloudflare Access accepted an owner identity. It does **not** establish that the protected Think Tank application completed an authenticated browser journey. That further real-browser check still needs an interactive owner session. A completed three-user Access policy simulation (one allowed, two blocked) is separate and does not substitute for this witness.

## Acquire readiness

Current source is closer to a transferable software asset, but it must **not** be described as Acquire-ready yet.

Acquire's current pre-revenue SaaS guidance expects a publicly deployed, functional product with user signup/login, working core features, clear positioning, and transferable assets. Think Tank still lacks verified public deployment and account-backed durable persistence/authentication.

See [`docs/BUYER_TRANSFER.md`](docs/BUYER_TRANSFER.md) for the transfer boundary and remaining gates.

## Project sovereignty

Read [`docs/PROJECT_SOVEREIGNTY.md`](docs/PROJECT_SOVEREIGNTY.md). External providers are adapters, not product identity. Critical state must keep a project-owned recovery/export path.


## Protected edge candidate adoption gate

The separate December 1 edge candidate proposes ecosystem adapters, a disclosure filter, Access JWT verification, D1 durable jobs and signed receipts. Its reported 20 tests use synthetic providers and SQLite test doubles, not live service contracts or Cloudflare runtime proof. Keep the authenticated customer workspace and owner-only protected origin distinct. The candidate source must be inspected before adoption; do not substitute proposed endpoints for actual provider contracts or replace the current public front door. Review the canonical Sauce Guard and actual provider contracts, then stage the candidate in a separately approved Worker with isolated storage. Keep provider credentials server-side and integration disabled until reviewed contracts, consent, idempotency and runtime checks are confirmed.

Existing external AI requests now require explicit consent bound to the exact saved vault revision. Stale or absent revision consent fails closed before a provider call; the UI refuses an AI response whose idea ID or source revision does not match the request. This is a bounded disclosure safeguard, not the full canonical Sauce Guard or durable ecosystem orchestration. Retention, cancellation, receipts, key rotation, monitoring and live readback remain adoption gates.


## Durable AI execution receipts — candidate, not production proof

The founder-only AI gateway now requires the internal `AI_RECEIPTS` Durable Object namespace and an explicitly configured `THINK_TANK_AI_DAILY_MAX` integer string (1–100). Without both, the capability remains unavailable. A transaction reserves one exact idea/revision/action/answer fingerprint and consumes one UTC-day request allowance before any external call. Duplicate requests, including uncertain outcomes, are refused. There are no automatic provider retries; a stuck or uncertain reservation requires explicit operational review. This deliberately favors avoiding duplicate charges over automatic recovery. A request-count ceiling is not a dollar budget.

The receipt stores an opaque receipt ID, action, revision, timestamps and lifecycle status, not raw idea content, model output or credentials. Successful responses include a non-authorizing execution receipt. These receipts are local execution records, not cryptographic signatures, provider-native readback, FCR ingestion, market validation or deployment proof. The existing Supabase vault, identity checks, revision consent and owner-only AI enablement remain intact. The new Durable Object migration and runtime binding must be verified before activation. Never enable paid provider calls without separately approved spending authority. No live provider call or migration was performed for this change.

Tests: `node --test revival/ai/ai-receipts.test.mjs` uses an in-memory transaction fixture; the existing unit suite includes gateway integration fixtures. Exact-head CI and real Cloudflare storage behavior are independent release gates.


The AI gateway rejects credential-shaped text and oversized or malformed interview fields before reserving durable budget or making an external provider call. It inspects the idea and interview text eligible for model transmission, rejects rather than silently edits it, and does not echo rejected text. This is a conservative heuristic, not comprehensive secret detection or adoption of canonical Sauce Guard.

The same-origin, authenticated founder-only `POST /api/ai/receipt` recovers the exact request's reserved, completed, or uncertain ledger state using its idea ID, revision, action and optional interview answer. It remains available when provider execution is disabled, never calls a model or reserves budget, and returns only non-authorizing receipt metadata. The vault offers a lookup after a failed or lost response. A missing receipt is not proof that a provider was never contacted; a completed receipt does not recover the draft or prove provider billing. No automatic retry is introduced. Focused ledger tests use in-memory storage; production Durable Object and authenticated browser proof remain separate gates.

Supabase authentication and vault requests reject upstream redirects. The front-door regression fixture covers failure without forwarding an authenticated request to a different destination. This is source-level protection; no real credential or upstream redirect was used for the test fixture.


### Think Tank social account entry

Social sign-in is disabled by default. The public front-door Worker checks both an explicit `THINK_TANK_GOOGLE_AUTH_ENABLED=true` or `THINK_TANK_APPLE_AUTH_ENABLED=true` binding and the corresponding enabled provider in Supabase Auth settings. Configure the providers in the authorized Supabase project first; register its provider callback URL with Google/Apple and allow the exact application callback `https://thinktank.jussco.company/api/auth/oauth/callback` in Supabase URL configuration. Keep provider credentials in the provider/Supabase configuration, never in browser code. Review provider-specific requirements before activation.

The Worker initiates PKCE via same-origin POST, stores the verifier in a ten-minute Secure HttpOnly cookie, exchanges the code server-side, and only creates existing session cookies after verified-user lookup. No tokens are returned to client JavaScript. Failed or unconfigured social entry leaves email account entry available; it never opens an anonymous workspace. Provider settings, a real controlled test account, and exact live deployment verification remain required before claiming social login works in production.


### Public front-door release preflight

The existing Workers Builds integration deploys the static origin from main, not the secure public front door. CI bundles the latter with Wrangler dry-run and never promotes it. The manual Access Boundary workflow also runs `scripts/verify-frontdoor-version.mjs` using the read-only Cloudflare token. It compares the 100% active version's reported bindings with current script settings and fails closed on missing, changed, split or unsupported configuration. This checks provider metadata, not actual authentication behavior. If the provider exposes inconsistent version metadata, resolve that discrepancy and verify the public API independently before promoting any front-door version. Never deploy the legacy redirect configuration or overwrite live bindings to silence the guard. Social providers remain disabled until their shared Supabase configuration and real controlled login are verified. The source and production deployment approvals are separate.


### Code scanning release gate

The CodeQL workflow scans JavaScript and TypeScript on pull requests targeting main and pushes to main, using pinned actions and scoped security-event upload permission. A successful scan and uploaded analysis are required evidence, not a substitute for reviewing reported alerts. GitHub's Governance ruleset remains unchanged. If repository default setup is already enabled, reconcile the scanning configuration through an authorized administrator before activating advanced setup; do not disable protection to merge.


## Firecrawl market research — disabled pilot

The PR adds a same-origin `POST /api/research/market` Worker route. It requires a verified account session, a server-configured owner allowlist, explicit consent and an enumerated public topic (`retail`, `education`, `productivity`, `entertainment` or `accessibility`). Private idea text is not accepted. A SQLite Durable Object reserves one global attempt per UTC day before the provider call; this is not a per-user credit ledger. Returned candidates are untrusted, `UNKNOWN`, non-authorizing and do not mutate the Idea Record.

The front-door Worker configuration defaults `TT_FIRECRAWL_ENABLED` to `false`. Activation requires the server-held `FIRECRAWL_API_KEY`, server-configured `TT_FIRECRAWL_OWNER_IDS`, and the `FIRECRAWL_RESEARCH_BUDGET` Durable Object binding and migration. ChatGPT plugin authentication does not supply an application credential. Do not put credentials or account identifiers in source, browser storage or client requests. Keep the pilot disabled until authorized staging verification, approved budget, deployment readback and explicit activation approval. The production Worker inspection on 2026-12-01 returned no Firecrawl bindings or secret names.

The dedicated provider CI runs the provider, research seam, budget pilot and front-door regression tests. On predecessor head `27fcaf09bbacf9697cf44bd6ddd8c0c3b0c3e809`, GitHub reported all four returned PR workflows successful, including the expanded provider contract. That receipt is historical after any head change and does not establish live execution, deployment or approval. Run the same contract against the new head before merge.

Supabase authentication and vault requests reject upstream redirects. The front-door regression fixture covers failure without forwarding an authenticated request to a different destination. This is source-level protection; no real credential or upstream redirect was used for the test fixture.

The private vault checks authenticated `GET /api/research/status` to expose only configured owner research controls. The user explicitly selects a catalog topic and consents before POST; no private idea fields are submitted. Results are displayed as plain text unverified candidates without changing the Idea Record. Status never calls the provider or consumes budget. UI browser proof and activation remain pending.

## Exa public research adapter (candidate only)

The isolated `revival/ai/exa-research.mjs` adapter uses Exa's documented POST search endpoint (https://exa.ai/docs/reference/search), fixed public topic and government-domain allowlists, moderation, a verified tenant principal and host-provided atomic budget reservation. It emits only candidate source references with UNKNOWN verification, never idea mutations or authorization. It does not expose a public route or call Exa from the browser. The host must supply a trusted fetcher and separate provider configuration. No actual credentials, provider access, paid requests, or production wiring are included. The dedicated research contract CI runs mocked response tests; authorized staging, durable quota integration, safety review, exact-head CI, and production approval remain release gates.

### Exa authenticated pilot route (disabled candidate)

`GET /api/research/exa/status` is authenticated and returns only owner-eligible status and approved topics. `POST /api/research/exa` requires the verified session, same-origin JSON, a separately configured `TT_EXA_OWNER_IDS` allowlist, explicit consent, and a successful atomic reservation. The single-account pilot derives its owner scope from the verified account; no claimed tenant or identity is accepted from the browser or sent to Exa. It uses the existing budget Durable Object class with a distinct `global-exa-research-v1` object (one attempt/day globally), not the Firecrawl quota. `TT_EXA_ENABLED=false` is checked in; no API key or owner identifier is provided. This is not a general multi-tenant connector, UI integration, live verification, or authorization to enable the provider. Provider-specific credit approval and release proof remain required.

### Exa private-vault UI candidate

The signed-in cloud vault discovers Firecrawl and Exa independently through same-origin status endpoints. It renders only enabled provider controls with server-approved catalog topics, asks for explicit provider-specific confirmation, submits only topic and consent, rejects unexpected evidence, and clears research controls on sign-out. The UI does not enable a provider, store its results in idea records, retry failed paid requests, or expose credentials. DOM-fixture coverage is not live browser or production proof.
