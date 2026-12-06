# Final UI conversion: ai-demo-standalone-LAB

Date: 2026-12-05

Tier: 2 — colleagues may use this demo; publication still requires independent review and owner approval.

Classification: conversational agent run · AirGuard Airlines story · Sequence default · Flow disabled · no shared Story overlay in this conversion.

## Implemented behavior

1. **Shared shell and palette.** The shared TopMenu, ModeModal, one-row responsive header and immutable `standalone-ui.css` are loaded. View supplies theme and text size, including A−/A+ accessible names. The Real/Mock modal reports the actual selected mode. Reset, Help, Shelf, return links, presenter controls and the vertical selector remain.
2. **Agent run is first.** The shared agent-run layout puts the vendored ChatPanel on the left and evidence on the right. Sequence is the default; Movie reel, Topology and Tokens remain explicit views. Flow is not offered. Existing section hashes, Use Cases, Observability, Guide, Welcome and Airline routes remain.
3. **No scenario or evidence fork.** Typed prompts and shared starters use the existing interpreter and scenario executor. Successful results append the same run to the transcript, plan, chain map, token/product/talk-track panels, Sequence views and decision observability. Redirect, unknown and HTTP/error replies do not invent or replace successful runs. HITL, CIBA, A2A, obligations, receipts, raw evidence, Quick Config and optional Real exchange/sign-in stay lab-owned integrations around the shared run view.
4. **One Real/Mock adapter.** `chatResult.js` handles scripted/LangGraph responses and shared Real `{reply,steps}` responses. A nested tool `steps[].run` is accepted, and nested `source.obs` is preferred over an outer observation. `chatHistory.js` reproduces the pinned panel's failed-message filter, newest-40 bound and `{role,text}` mapping at the custom `onSend` boundary, without duplicating the current message.
5. **Offline Mock and scoped integrations.** Deterministic Mock makes no model or non-loopback network call. Netguard records zero Mock attempts across chat and reset. Existing configured PingOne and explicitly configured loopback LangGraph sidecar routes remain scoped permits. AsyncLocalStorage permits `api.anthropic.com` only for a configured Real turn, never for a concurrent Mock request or unrelated task. Optional LangGraph never falls back to Anthropic.
6. **Key-optional Real chat.** `AIDEMOLAB_ANTHROPIC_API_KEY` and `AIDEMOLAB_AGENT_MODEL` are empty in `.env.example` and Compose defaults. Compose forwards them only to the lab, not the brain sidecar. The key is never returned, logged or traced. Missing configuration returns `503 agent_not_configured`; server limits are 2,000 message characters, 40 history messages / 12 kB, six tool calls and eight model calls per turn. No live key, model or tenant was used.
7. **Composer boundary.** The pinned panel disables Send and its input during a pending turn, so duplicate turns cannot start. It has no controlled next-turn-draft API. Literal typing of a second draft while a request is pending is not preserved/supported; a host-side draft adapter would otherwise write only to the DOM rather than the panel's React state. No pinned bytes were changed. The existing busy guard is tested, and this limitation is explicitly not presented as full busy-draft preservation.
8. **App-owned presentation only.** `final-ui.css` normalizes the run-observability missing-chain text to regular type and repairs the legacy chain-map collision inside shared evidence composition. Canonical `lanes.js`, actor labels and run-observability source bytes are unchanged.
9. **Product-name question left open.** Run-observability names PingFederate in the IdP lane while the generic shared actor mapping suggests PingOne. Optional sign-in supports either provider. This conversion preserves those labels and flags the difference; it does not silently decide a provider.
10. **Provenance.** Ordinary shared files are at `da1b968c1eb3b4824cc2a685fb261a6a5669a052`; only #913 TopMenu labels use `73f992b7d971e52b5e147508ea59f8b65bcfceec`; chat uses `fe4b2756a74386d3e316bf89d4aa7b30dc217b96`; the SDK lockfile basis is `1b5dd6697570d921ff0c8a323f9c365c9e30326b`. The unrelated TopMenu README remains at the base. No #865/#868/#874/#887/#888/#893/#902/#918 or later shared change is included. `scripts/standalone-ui.css` pins CI comparison to the same immutable snapshot.

## Dependencies and security review

- `motion@14.14.0` (MIT) is used only by the pinned agent-run animation contract.
- `@anthropic-ai/sdk@1.17.0` (Apache-2.0) is in the server workspace only and used by shared Real chat.
- Both are maintained npm-registry releases compatible with Node 26. `npm audit --omit=dev` reports zero production vulnerabilities. The full development graph retains one moderate, one high and two critical transitive tooling advisories; these are disclosed rather than suppressed. Their audit report is saved outside the repository.
- The AI variables stay empty by default. No new credential was created; there is therefore no new Bitwarden item to save.

## Verification evidence

The final uncommitted gate produced the following verified results; the unchanged staged tree is then committed for review. Intermediate logs and screenshots are outside the repository under the sibling `evidence/` directory. The MacBook Air remained unreachable (`air-test` exit 3 after SSH timeout), so heavy checks ran locally under Node `26.8.2`; this is a deliberate local fallback, not a claimed Air run.

- Complete suites under Node 26: **208 server + 684 web (47 files) + 34 script tests, zero failures** (`evidence/full-tests-final-2.log`), including the previously unselected `.mjs` suites. Production Vite build: **724 modules, exit 0** (`build-final-2.log`); content and talk-track generation validate.
- Production Chromium: **164 PASS lines, 0 FAIL** (`e2e-final-2.log`) against isolated Mock: isolated `HOME`, `STANDALONE_ENV=/nonexistent/none`, no inherited AI key, a free loopback port, and `/api/info` confirmation. Any off-origin request fails the walk. The run covers typed and starter prompts, canonical Real-shaped request history through loopback stubs, busy/double-Send protection, redirects, old routes, dialogs, keyboard/focus, responsive resizing, dark/light and axe checks. Stubbed Real-shaped responses are not a live model verification.
- Final screenshots at 1600×950 and 375×812 in light and dark are saved and inspected outside the repo. The browser engine is Chromium only; this is not a manual screen-reader or cross-browser audit.
- Immutable source comparison: **113 vendored files, zero failures**. Runtime stylesheet and CI snapshot SHA-256: `726e22dd272f34dfcc47cadbafc5a2a00cc832132d52068baee9fe6f68708797`.
- Canonical hop-detail hashes remain: catalog `e571d0a26994d84a7f05e49bf35036014d4d254933fed0409af220f0014d24a1`, implementation `2d4f72c6a66dfa80f830d38e0c4a8353d08b275492b951316253bfe5a5e5acca`, test `5d709f7bb4cca73cdbf0f10741e180906f6cdadd50b807e71395898e9a3f2dd8`. The relocated executing test adjusts exactly four fixture/import paths and is asserted to derive from those canonical bytes.

## Residual findings and scope

- `check-css.sh` reports the canonical `web/src/run-observability/run-observability.css:86` italic declaration. The app-owned override renders it normal, but the vendored finding remains visible and is not suppressed.
- The generic, unscoped pattern report retains advisory P9/P10/P11/H1/T4/T5/S1/V1/C1 findings and one compact-page T2 finding across the five views. These include inherited lab CSS tokens, optional-dialog button heuristics and pinned-component declarations; they are not erased by app CSS. The chain-map repair is limited to app-owned composition CSS. The report is saved as `evidence/ui-patterns-final.json` for reviewer classification, not represented as a zero-finding scan.
- Scoped to the actual product/app delta, `git diff --cached --check` has no defects. `git diff --cached --check origin/main` reports only the canonical `web/src/agent-run/AgentColumn.jsx` terminal blank line required for byte identity; it is not removed. This is the only full-delta whitespace exception, verified from the staged index.
- Generic strict conformance reports missing shared GatewayTrace and the deferred-k8s advisory. This lab does not call an MCP Privilege gateway, so the GatewayTrace heuristic does not describe a missing product integration. The owner's deferred-k8s decision remains; no manifest or deployment was added. The mutable-main `check-drift.sh` also reports its expected canonical-stylesheet differences, the pre-existing README title not ending in LAB, and the same canonical italic; its output is evidence, not a claimed pass. `evidence/doctor-final-free.log` shows every doctor probe passing, including free port 7810.
- Literal next-turn draft editing during a pending shared ChatPanel request remains unsupported, as described above. Fixing it requires a reviewed canonical ChatPanel change and re-vendor, not a DOM-writing lab fork.
- No live Real chat, exchange, sign-in, tenant, Docker, hosted deployment or owner-configured LangGraph verification was performed. The deterministic executor and loopback-sidecar interface are tested with stubs, without claiming a live LangGraph run.
- Independent review is still required on the exact committed head. No push, PR, merge, deployment or shared/meta/submodule action is authorization for this local conversion.

## Reviewer's scrutiny list

1. Chat result normalization: nested `steps[].run` and `source.obs`, append-only successful snapshots, and no evidence changes for errors/redirects/unknown text.
2. Canonical history and pending-send behavior at the pinned onSend boundary; no duplicated current prompt, failed history, double sends or pretend draft preservation.
3. Async-local model permit isolation and retention of existing configured PingOne/loopback-sidecar permits; zero outbound Mock attempts.
4. Reset, route/mode changes, stale responses, HITL/CIBA/A2A, old hashes and evidence/observability retention.
5. Exact immutable snapshots, pins, relocated hop-detail test derivation, stylesheet checksum, and only the permitted app-owned adapters/CSS.
6. Responsive and keyboard composition, host-owned focus proxy and prefill bridge, legacy chain-map CSS, and actual screenshot/axe artifacts rather than test claims alone.
