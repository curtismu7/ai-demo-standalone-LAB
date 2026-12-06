# Spec: ai-demo-standalone final UI conversion

Date: 2026-12-05

Tier: 2 — colleagues may use this demo
Classification: conversational agent run; AirGuard Airlines business story; no shared Story package or recorder in scope until inspection completes.

## What and for whom

Convert the existing one-page assistant and its three-part policy story into the shared final-UI agent-run experience for presenters and evaluators. Keep every existing route, scenario, redirect, human-in-the-loop beat, A2A hand-off, raw evidence panel, observability page, optional Real exchange and owner-configured local LangGraph sidecar. “Agent run” becomes the first/default route; all old hashes continue to open their existing content. The default evidence view is Sequence; Flow remains disabled.

The custom assistant moves to the vendored shared `ChatPanel` and `chatAgent` through one ask path. Its deterministic Mock interpreter continues to select the existing scenarios and redirects. A Real-shaped `{reply, steps:[{kind:"tool",run:{...}}]}` response must be normalised into the same result path, including the evidence and decision-log refresh. Optional local LangGraph remains an opt-in sidecar for its existing intended audience, never a substitute for the shared chat.

## Non-negotiable provenance and safety

- All shared packages already used by the lab and added `agent-run` are byte-for-byte at `da1b968c1eb3b4824cc2a685fb261a6a5669a052`, with only the #913 TopMenu A−/A+ label change. No #865/#868/#874/#887/#888/#893/#902/#918 or later shared changes.
- `shared/chat-agent` is the sole later shared-package exception: commit `fe4b2756a74386d3e316bf89d4aa7b30dc217b96`; its workspace root lockfile basis is `1b5dd6697570d921ff0c8a323f9c365c9e30326b`. No meta GitHub workflow delta. Add checksums and tests against the carried copies.
- Pin the lab’s stylesheet comparison to a snapshot file in the repo, not shared `main`.
- Preserve run-observability’s canonical italic byte. Any visual normalisation is app-owned regular text, disclosed with advisory type/side-stripe findings; `check-css.sh` is advice only, not a claimed or blocking gate.
- Preserve vendored actor names. The IdP lane names PingFederate while the shared actor mapping suggests PingOne: **flag for owner confirmation; do not change `lanes.js` or RunObservability.**
- Mock chat makes no model/network calls. Real chat may enable the Anthropic origin only during its turn, with server limits of 2,000 message characters, 40 history messages, six tool calls and eight model calls. The Real key is optional; absent means `503 agent_not_configured`. The key is never returned, logged or traced. Existing PingOne and explicitly configured loopback sidecar integrations retain scoped network permits.
- Dependencies, only where the pinned imports require them: `motion@14.14.0` (agent-run animation contract), `@xyflow/react` already present, and the Anthropic SDK for shared Real chat. Check their licences, compatibility, provenance and advisories before installation. No model call or Real verification will be performed in this change.

## Function inventory and destination

| Existing surface | Destination |
|---|---|
| Dashboard typed assistant and scenario chips | Shared conversational agent column inside the shared agent-run chassis |
| Existing scenario execution and 11 outcome chips | Existing server scenario engine via one chat tool |
| Guide/redirect responses | Same chat, labelled redirect reply; no fabricated run/evidence |
| Evidence views, Quick Config and long run panels | Shared evidence column slots; preserve existing named panels and selected-view controls |
| HITL/CIBA approval cards, hand-offs and receipt | Lab-owned slots; never over the run drawing |
| Use Cases, Observability, Guide, Welcome, Airline routes | Existing routes after Agent run, with old hashes and links intact |
| TopMenu, vertical selector, VerifyMark, Shelf, ReturnLink, help and reset | Shared header slots with one responsive View menu and shared ModeModal |
| Optional local assistant brain | Existing opt-in sidecar and scoped outbound route, with shared conversation UI |
| Optional Real token exchange/sign-in | Existing owner configuration and behaviour; no Real execution/testing |

No existing test identifiers are preserved solely through compatibility aliases: tests and browser scripts will move to their canonical current identifiers. Deployment, tenant/Real data paths and shared/meta/submodule edits are outside this change.

## Acceptance criteria

1. Fresh load selects Agent run; every old tab/hash and Shelf/return link reaches its intended surface. Sequence is default; Sequence and Movie reel never display together, and Flow is unavailable.
2. Agent and evidence use the pinned shared components and revealed-hop slicing. The five views’ new API-call/fold/full-screen behaviours are supplied by the pinned shared components rather than local forks.
3. Every accepted chat turn updates turns, evidence and the decision log from the same actual run, including Real-shaped tool-step results and repeated/error turns. Redirect/unknown/error messages cannot create successful evidence.
4. Mock produces zero non-loopback attempts across initialisation, chat and reset. Existing configured PingOne/Real paths and loopback LangGraph remain possible only through scoped permits. Key handling and server-side input/tool/model limits are tested with dependency injection rather than a model call.
5. Existing HITL outcomes, refusal labels, evidence data and genuine optional LangGraph functionality survive. Reset cancels/stales in-flight results and clears chat history. Reduced motion shows the final evidence immediately.
6. TopMenu is single-row at desktop width and a phone sheet below 600px, including the vertical selector. View provides System/Light/Dark and A−/A+; the OS listener cannot override an explicit choice. Resize while the menu/popover is open retains usable navigation. Escape restores focus; dialogs retain their label/focus trap; Reset and full-screen/Escape do not trap focus.
7. No horizontal overflow at 1600, 1280, 900, 768 and 375, light/dark, at 200% text size where supported; long names wrap. Sufficient contrast and accessible names are verified with keyboard and axe on the composed page.
8. Drift is no worse than baseline. Vendored files match their declared snapshot hashes. Complete tests, production build and production Chromium pass under Node 26. Screenshots at 1600x950 and 375x812 in both themes are inspected outside the repo.
9. README/CLAUDE/conversion record describe the actual resulting behaviour, disclosed dependencies/advisories and all parked items. Only this lab’s status-file row changes.

## Unhappy paths and regression tests

- Empty, unknown and too-long chat input; old/large histories; busy/double Send; failed HTTP responses; `agent_not_configured`; missing or malformed tool output; a tool result only in `steps[].run`; stale response after Reset/route/mode change.
- Valid permitted, refused, held, step-up, CIBA, redirect and A2A responses cannot be converted to invented ALLOWED/REAL labels. No secret appears in the browser, logs, run record or traces.
- The prompt picker Arrow/Escape/Enter semantics, prompt history, dismissal/focus loop, phone navigation and orientation changes retain keyboard access.
- Before/after screenshots and the baseline test/e2e outcomes are recorded before production changes. Each implementation regression has a failing-first commit or captured failing run.

## Definition of done and stop

The committed head is locally green (unit/integration/scripts, production build and production isolated-Mock Chromium walk), all provenance checks pass against the named immutable snapshots, visual and keyboard evidence has been inspected, and the exact diff plus SHA-256 is saved under the designated scratch directory. Then stop for independent review: no push, PR, deploy, Docker action or merge until the main session returns CLEAN. Any unable-to-run check is an explicit outstanding finding, not silently marked complete.
