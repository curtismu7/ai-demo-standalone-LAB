# Provenance

Files copied from other repositories into this one, with their licences and the
changes made here. THE COPY RULE (this repo's README): reuse means copy into
this repo, never reference another repo at run time.

## Final UI shared packages — AI-DEMO-Standalone (MIT)

The conversion's authoritative shared-package snapshot is `da1b968c1eb3b4824cc2a685fb261a6a5669a052`. It covers the vendored `agent-run`, `diagram-kit`, `evidence`, `error-boundary`, `floating-dialog`, `json`, `mode-modal`, run-observability core, `hop-detail`, and `standalone-ui.css` files. The owner-approved 2026-12-06 accessibility exception edits only `evidence/MovieReel.jsx`, `evidence/SequenceView.jsx` and their local tests for WCAG 2.5.3 Label in Name: text-size controls retain their visible marks in their accessible names; composite rows and frames derive their names from all visible evidence instead of a partial `aria-label`. Their local hashes are re-pinned in `evidence/evidence.sha256`; no visual styling or interaction changes and no shared-source changes were made. All other evidence bytes remain canonical. Their paths follow the respective shared package's vendoring instructions; run-observability's `runObservability.js` is `server/src/runObservability.js`, and hop-detail is `server/src/hop-detail/`. The latter retains a path-adjusted executing test under `server/test/`, whose four-import derivation and canonical hashes are asserted by `server/test/hopDetail.pin.test.js`.

Two later snapshots are explicit exceptions:

- `shared/top-menu` from `73f992b7d971e52b5e147508ea59f8b65bcfceec` supplies only #913's A−/A+ accessible-name change. Its README is unrelated prose and remains at the base snapshot. No shelf-fetching or later menu change is included.
- `shared/chat-agent` from `fe4b2756a74386d3e316bf89d4aa7b30dc217b96` supplies `ChatPanel.jsx`, its CSS/test/pin, and `server/src/chatAgent.js`. The SDK lockfile basis is `1b5dd6697570d921ff0c8a323f9c365c9e30326b`.

`web/src/components/JsonPane.jsx` is a lab-owned re-export adapter; the canonical implementation is `web/src/json/JsonPane.jsx`. The shared `evidence/lanes.js` and actor labels are unchanged even where PingFederate versus PingOne needs owner confirmation. The canonical run-observability italic declaration also remains unchanged; app-owned presentation applies normal text.

The exact 113-file comparison against those immutable commits is saved outside the repository at `evidence/vendored-comparison-final.json` alongside the conversion evidence. It reports zero failures. `scripts/standalone-ui.css` is the immutable CI comparison snapshot and is byte-identical to `web/src/styles/standalone-ui.css`; both have SHA-256 `726e22dd272f34dfcc47cadbafc5a2a00cc832132d52068baee9fe6f68708797`.

## Dependencies added for those pinned imports

- `motion@14.14.0`, MIT, web workspace: required by the agent-run animation contract.
- `@anthropic-ai/sdk@1.17.0`, Apache-2.0, server workspace only: required by the shared Real chat loop.

Both are installed, npm-registry packages compatible with the existing Node 26 runtime. The production dependency audit has zero vulnerabilities. Development-only transitive advisories are disclosed in README and the conversion record; no live model or tenant call was used to test them.

## `brain/` — copied from AI-DEMO2 `langchain_agent/` (MIT)

AI-DEMO2's `langchain_agent/` directory carries the MIT licence notice of its
origin project; the files below were copied on 2026-11-12 from
`curtismu7/AI-DEMO2@origin/main` and adapted for this lab. Nothing imports or
fetches from AI-DEMO2 at run time; the `no-ai-demo2` gate (`scripts/no-ai-demo2.test.mjs`)
enforces that.

| File here | From there | Change |
|---|---|---|
| `brain/src/agui/event_types.py` | `langchain_agent/src/agui/event_types.py` | none (byte copy) |
| `brain/src/agui/emitter.py` | `langchain_agent/src/agui/emitter.py` | none (byte copy) |
| `brain/src/agui/sse_transport.py` | `langchain_agent/src/agui/sse_transport.py` | none (byte copy) |
| `brain/src/agui/bff_tool_adapter.py` | `langchain_agent/src/agui/bff_tool_adapter.py` | header note; allowed hosts are this lab's service names (the source's AI-DEMO2 hosts removed); `build_bff_tools` gained `extra_tools`/`bff_internal_secret` parameters; the dev-default shared secret removed (this lab passes its per-boot secret explicitly) |
| `brain/src/agui_run_handler.py` | `langchain_agent/src/api/agui_run_handler.py` | header note; metrics import stubbed; the default tool URL is this lab's route; the processor call is `BrainProcessor.process_run` (no per-run provider override, no vertical flavor, no user identity) |
| `brain/src/message_processor.py` | `langchain_agent/src/api/message_processor.py` | ONLY the BFF-tool branch: the streaming core (`astream_events` text/tool routing), the deterministic policy-denial fallback, the no-visible-output guard and the pre-model token trim; the MCP graph path, guardrails, Opik, Helix and per-run provider overrides are cut; the system prompt is this lab's own |
| `brain/src/llm_factory.py` | `langchain_agent/src/agent/llm_factory.py` | cut to the llamacpp provider only; the URL comes from this lab's `AIDEMO_BRAIN_URL` (empty default = no model call); model default gpt-oss-20b |
| `brain/src/metrics.py` | `langchain_agent/src/metrics.py` | reduced to in-process counters (no OpenTelemetry/Prometheus in this lab) |
| `brain/tests/test_brain.py` | pattern from the spike (see below) | new |

New code written for this lab (not copied): `brain/src/engine_tools.py` (the lab
tool-route client), `brain/src/app.py` (entrypoint), `brain/Dockerfile`,
`brain/README.md`, `server/src/brain.js`, the tool route in `server/src/app.js`,
and the tests around them.

## CI waiver (owner decision 2026-11-10)

The lab is Node-26-only, but the brain sidecar is literal Python (LangChain/LangGraph,
owner-confirmed Option A). Its CI job (`brain`) runs on a GitHub-hosted runner with
pinned Python 3.12 and pinned package versions; it executes the sidecar's pytest suite
with a scripted tool-calling ChatModel — no live LLM, no network.
