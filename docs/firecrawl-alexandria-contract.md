# Alexandria — Single aggregate economic statistic

Status: catalogue contract observed; application execution NOT implemented or verified. This is a release-planning contract, not deployment authority.

Catalogue fingerprint: `cec12749df7b839aa72ba47566def0587e967748a4d52dc7983ac980960dcf76` (observed 2026-11-28 America/New_York).

## Supported request

The following is an example of the discovered Alexandria MCP provider call, not an HTTP endpoint, not an executed request, and not evidence of a result.

```json
{
  "provider": "apps-bea-gov",
  "capability": "economic-statistics/records_get",
  "options": {
    "geo_fips": "00000",
    "line_code": "3",
    "table": "CAINC1",
    "year": "2024"
  }
}
```

Scope: One public aggregate per-capita personal-income statistic for an explicit geography and year; no private idea text or user identifiers. Use only the approved CAINC1 line 3 statistic during initial pilot; validate five-digit geography and four-digit year.

## Evidence mapping

record, publication_id, observed_at_ms, retrieved_at, source_url, last_updated, notes. Preserve units, suppressed or unavailable flags and publication vintage; never substitute zero for missing values.

All outputs are untrusted candidate evidence; authorizing=false, verificationState=UNKNOWN. Record exact provider/capability, observation time where available, source identifier and source URL; distinguish retrieval from publication time. Do not promote a source by provider reputation alone.

## Runtime boundary

Use verified owner session, separate opt-in and daily attempt quota; no idea mutation, financial advice, or automatic scoring. Do not paginate during the pilot.

Do not expose credentials in frontend code. Reject unknown capability IDs, private input, disabled access, missing budget reservation, provider errors, and unrecognized response shapes. Bound responses; no automatic retries after an ambiguous charge. Do not accept third-party data terms programmatically.

## Release blockers

- Confirm the supported standalone application transport and authentication from official documentation; the connected chat MCP is not itself an application runtime credential.
- Confirm provider eligibility, terms and per-call credit cost with the account administrator. No paid call was made for this contract.
- Bind the capability to verified authorization and atomic durable budget; validate against bounded recorded fixtures and authorized staging execution.
- Require exact-head CI, security review including GitGuardian where configured, deployment readback and rollback plan before enabling the feature.

Official integration reference: https://docs.firecrawl.dev/features/alexandria (standalone transport not verified in this review).
