# THINK-TANK documentation

Repository documentation for the deterministic founder interview and Idea Record prototype. This index does not establish provider-backed AI, production persistence, billing, or deployment.

This is a navigation aid for existing repository documents, not evidence of a running system or authorization to publish. Verify source and current provider state separately.

## CI verification

The access-boundary source job first checks script syntax, then runs `npm run test:unit`. That suite includes the access-boundary contract, public-access docs, and live-origin policy tests through `tests/scripts/*.test.js`; do not run them twice in the same job. Static build, storage and domain checks, Playwright, and the separate live configuration audit remain in place. A passing source job is not production evidence.
