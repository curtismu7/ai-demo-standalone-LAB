# Review remediation: live mode ownership, Reset and truthful brain labels

**Date:** 2026-12-05

**Tier:** 2 — colleague-facing demo; publish as a draft only after exact-head review
**Scope:** corrections to `final-ui/convert`; the original conversion and immutable shared snapshots remain intact.

## Finding and acceptance criteria

1. The header's `/api/info` result must own the dashboard mode as well as the badge and modal. Switching Mock → Real → Mock without a route change must use the selected send API, clear the old session immediately, and prevent a delayed earlier response from entering the replacement session.
2. Header Reset must immediately invalidate an in-flight turn, share duplicate clicks into one request, disable new dashboard changes while pending, and clear the transcript/evidence/observability only after success. A refused/failed Reset must disclose that the dashboard was not cleared and retain completed evidence. A delayed pre-Reset answer must never be appended in either case. An already-open, body-portaled Demo controls dialog must be inert too, retaining its brain/evidence values without writing preferences while Reset is pending; it must accept settings again after the result. The observability route must ignore a delayed pre-Reset `/api/runs` response after its replacement effect has loaded the emptied workspace. Production mode replacement and Reset/Observability cases collect browser console and page errors rather than relying on dashboard-only checks.
3. A configured LangGraph sidecar that fails and executes the deterministic fallback must display **Scripted**, not the selected configuration. Missing or malformed execution metadata must display **Unknown (execution not reported)**, never an inferred LangGraph success.

## Regression and verification plan

- Exercise the old/new API selection and stale-response race at the shared `App` boundary and in production Chromium with delayed same-origin stub responses.
- Exercise repeated Reset, a failed request followed by a successful retry, a delayed pre-Reset response, the separate observability route, and disabled/inert pending controls.
- Prove the server's actual fallback carries `brain: "scripted"` at both response levels; do not infer it from `brainAvailable` or local Quick Config.
- Prove the added tests fail against `5838da44e722e35a4846a252bea830fd399e38f1` without product fixes, then pass with the remediation. Run the complete Node 26 server/web/script suites, production build and full production Chromium E2E. Inspect the new mode-switch and fallback screenshots, zero outbound-request guards and console/page errors.
- Save evidence outside the repo. Commit only the scoped app, test and record changes, then independently review that exact commit. No publication, merge, deployment, Real/tenant/model/sidecar, shared/meta/submodule or Docker action is implied by local success.

## Unhappy paths and boundaries

- No promise is cancelled at the network layer; its result is discarded by a per-dashboard-session generation. A selected new session remains usable while the old one settles.
- A failed Reset can invalidate work already in flight but must not falsely claim it erased server or completed client evidence.
- No change to shared chat bytes, server-side network permits, credential handling, actual sidecar behavior or live Real functionality. All Real-shaped browser responses are same-origin stubs, not live-model proof.
- The Air was unreachable by SSH when verification resumed; local Node 26.8.2 is the permitted fallback and must be labelled as such.
