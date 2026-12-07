# AI Demo Standalone

Tier: Demo.
Repo: https://github.com/curtismu7/ai-demo-standalone-LAB
Catalog id: D128. Port: 7810.

A mock of the AI-DEMO2 dashboard as one standalone app. It carries the dashboard's whole use-case catalog (87 use cases in 8 tracks) and runs them against one mock policy decision point (PDP). Unless the owner configures the optional Real exchange or Sign in, nothing calls a real identity provider, gateway or tenant: the PDP, the directory and every token are mock values, labelled as such.

## What it does today

One decision engine answers every wired use case. A call is checked in four stages, in order (`server/src/pdp.js`, `hitl.js`):

1. **Token.** `sub` present, not expired, `aud` is this app's audience. A missing bearer is a real `401` with `WWW-Authenticate`, before anything else.
2. **Gateway.** The `act` chain is validated: the actor must be on the actor allow-list (`demo-agent`), and a token whose audience names an upstream MCP server (`mcp-weather.internal`, `mcp-portfolio.internal`) is refused.
3. **Policy.** The directory is read on EVERY decision. The user must be in the `privileged` group (regardless of the token's scopes); the premium-only tools (`create_wire_transfer`, `approve_large_transfer`) need the `premiumTier` group; the amount must fit the tier ceiling (Standard $2000, Premium $50000).
4. **Obligation layer (HITL).** A call the policy would permit can still be PAUSED instead of decided. Amount bands and approval tools return an OBLIGATION (HTTP `202`), not a denial: the agent pauses, a human resolves a challenge, and a receipt re-evaluates the same call. Details in the next section.

Each answer carries the teaching layer: a per-stage narrative, a one-sentence lesson, which Ping product plays which role (PingFederate as IdP, PingGateway as gateway, PingOne Authorize as PDP, all stand-ins), and the "tech proof": mock request and response text for every hop with a W3C `traceparent`.

### HITL obligations (UC7, UC8, UC22)

| Obligation | Raised by | The human must | The receipt carries |
| --- | --- | --- | --- |
| `CONFIRM` | amount >= $250 | consent (no MFA at this band) | `ConsentGiven: true`, `MfaVerified: false` |
| `STEP_UP` | amount >= $500 | consent and MFA (the mock OTP is `123123`) | `ConsentGiven: true`, `MfaVerified: true` |
| `HITL_CONSENT` | the tools `create_transfer`, `create_wire_transfer`, `approve_large_transfer`, at any amount | consent. An approval is never an MFA | `HitlApproved: true` |
| `CIBA` | the tool `move_money` (an agent-initiated action with no browser) | approve out-of-band on their device (mock `auth_req_id`) | `CibaApproved: true` |

**Challenges and receipts are issued by the server.** `POST /api/challenge` stores the challenge in the workspace; `POST /api/challenge/answer` looks it up by `challengeId` and checks the answer against the stored copy (editing `needs` or the band in transit changes nothing; a challenge the server never issued answers `challenge_unknown`). A challenge lasts 5 minutes and can be answered once (`challenge_spent`). Answering issues a receipt into the same per-workspace store (bounded, 5-minute TTL) bound to the user, the tool, the obligation and the amount: `HitlApproved`, `CibaApproved`, or `ConsentGiven` with `MfaVerified`. `MfaVerified` is `true` only on a STEP_UP receipt, after the OTP was verified; a CONFIRM receipt carries `MfaVerified: false`.

Presenting a receipt to `POST /api/authorize` in `receipt` re-evaluates the SAME call to `PERMIT` and **consumes** it: a receipt permits one call. The server looks the receipt up by `receiptId` and compares the call with what it stored, never with the copy in the request. A receipt that was not issued in this workspace, is already spent, is older than 5 minutes, or does not match the call's user, tool, amount (a missing amount only matches a missing amount) or obligation leaves the call paused: the answer is still `202` `OBLIGATION` (an obligation is a pause, never a denial), and `receiptCheck` in the response names the refusal (`receipt_not_found`, `receipt_spent`, `receipt_expired`, `receipt_user_mismatch`, `receipt_tool_mismatch`, `receipt_amount_mismatch`, `receipt_obligation_mismatch`). A refused attempt does not burn a genuine receipt. Reset clears the workspace's challenges and receipts.

The bands are checked after the policy, and there is no separate hard-deny band above them: the tier ceilings ($2000 Standard, $50000 Premium) are the hard limits, and the policy denies before the obligation layer runs.

### A2A hand-off (UC2, UC2.5, UC2.6, UC2.7)

Two chained RFC 8693 exchanges build a nested act chain: exchange #1 makes the generalist agent act for the user (`act={generalist}`), exchange #2 hands off to a specialist (`act={specialist, act:{generalist}}`) with the scope narrowed to what the generalist held (UC2, UC2.5). The A2A gateway routes the call only when the SPECIALIST is in the Agent Card registry (seeded: `portfolio-specialist`, `wire-specialist`; UC2.6, and you can register or revoke one live per workspace). A plain `act={agent}` token is refused (`chain_not_nested`), a token without the scope is refused (`scope_narrowed_away`), and a call with no bearer is a real `401` (UC2.7). The web page has an A2A panel for this; it is not one of the scenario chips.

### What is wired, and what is not

Stage 2 is shipped. **Wired:** the foundations and controls scenarios, HITL (UC7, UC8, UC22) and the A2A hand-off (UC2, UC2.5, UC2.6, UC2.7). **Not wired:** the **attacks** (11), **learn** (23), **tools** (8), **nhi** (2) and **demo** (8) tracks are catalog entries only: each has its one-liner, buyer story, business value, product roles and expected outcome from the dashboard's own config, and the app does not run them. Use cases in foundations, controls and hitl that are not one of the scenarios below, or the A2A panel, are catalog entries too.

| Track | Use cases |
| --- | --- |
| foundations | 15 |
| learn | 23 |
| controls | 16 |
| hitl | 4 |
| demo | 8 |
| attacks | 11 |
| tools | 8 |
| nhi | 2 |

**Real integrations are optional and owner-configured.** The Mock / Real toggle follows rule 19 (`POST /api/mode` with exactly `{ "source": "mock" | "real" }`, `409` when the Real exchange is not configured), and `GET /api/info` reports `realAvailable` when `AIDEMOLAB_REAL_URL`, `AIDEMOLAB_REAL_CLIENT_ID` and `AIDEMOLAB_REAL_CLIENT_SECRET` are all present. The catalog and Mock PDP remain the data path. The separate Real exchange and sign-in panels are opt-in; Real chat has its own key-optional configuration below. Nothing has been verified against a live tenant in this conversion.

## Direction

The default story is **PingAir Airlines**, a fictional airline (vertical id `airlines`, host `pingair`; the earlier id `airline` still works as an alias, and an unknown id falls back to it). The default page is the **Customer dashboard**: an airline agent you ask in plain words (PingAir Miles balance, refunds, a loyalty statement, airport lounge hours), a token-chain panel and the evidence behind each answer, with this app's 87-use-case catalog and mock PDP behind it. The Airline page is the booking desk (fares, itineraries). The AI-DEMO2 design mocks (`demo_api_ui/design/`) are a read-only visual reference; nothing is imported from AI-DEMO2.

One thing is left as it came from the AI-DEMO2 catalog on purpose: the tool and use-case ids (`get_balance`, `create_transfer`, `create_wire_transfer`, `show_mortgage`, `get_branch_hours`, the scopes `accounts:read` and `transfers:write`) and the dollar tier ceilings. The text around them is airline wording (the premium refund payout, the loyalty statement, the PingAir Miles balance); the ids are protocol and catalog names and are not renamed.

## The eleven live scenarios

| # | Use case | Track | Result | What it teaches |
| --- | --- | --- | --- | --- |
| 1 | UC1 consent mints `act={agent}`; the balance read permits | foundations | PERMIT | One consent, one delegated token: `sub` is the user, `act` names the actor |
| 2 | UC9 not in the required group | controls | DENY (policy) | Groups are read on every decision; scopes cannot override them |
| 3 | UC9A flip the directory entry | controls | DENY (policy) | Revoke `privileged` and the SAME call denies, with no code change |
| 4 | UC21 Standard tier cannot invoke the premium wire | controls | DENY (policy) | Premium-only tools are listed in policy, never implied by scopes |
| 5 | UC21 promote to Premium | controls | OBLIGATION `HITL_CONSENT` | The tool unlocks, then the HITL layer pauses it: bands stack with groups |
| 6 | UC21 $60000 exceeds even the Premium ceiling | controls | DENY (policy) | Tiers cap amounts |
| 7 | UC6 an unknown agent is refused at the gateway | foundations | DENY (gateway) | The actor allow-list runs before any policy |
| 8 | UC32 a token aimed at an upstream MCP is refused | controls | DENY (gateway) | An audience is a destination |
| 9 | UC7 MFA step-up ($600) | hitl | OBLIGATION `STEP_UP` | The agent pauses; the human completes MFA; the receipt re-evaluates the call |
| 10 | UC8 HITL approval (`create_transfer`, $100) | hitl | OBLIGATION `HITL_CONSENT` | Approval tools always pause; an approval is never an MFA |
| 11 | UC22 CIBA (`move_money`) | hitl | OBLIGATION `CIBA` | An agent has no browser: approval happens out-of-band on the user's device |

The seeded directory has three users: `demoUser` (`privileged`, Standard), `premiumUser` (`privileged`, `premiumTier`, Premium) and `jane` (no groups, Standard). One airline cast (`airlines`, PingAir Airlines) fills the brand wording from `server/src/brand/airlineBrand.js`; the vertical selector was removed in P1, so `?vertical=` accepts `airlines` and its alias `airline`, and any other value (a saved `finance` or `retail`) falls back to PingAir Airlines. `customer.config.json` can still override the brand, agent id, client id and host. To use the shared PingAir Cast when you have an older customer override, copy `customer.config.example.json` over `customer.config.json`, or delete your `customer.config.json`; then restart the lab mock.

## Final UI and conversational agent

The default route is **Agent run**: a labelled sample-prompt dropdown fills the vendored shared `ChatPanel` without auto-sending; Send / Enter drives the existing scenario executor. The standard agent component is a normal full-width section above the Sequence evidence, never a narrow or sticky sidebar. Sequence is the default view; Movie reel, Topology and Tokens are explicit views, and Flow is not enabled. The lab-owned plan, execution chain, token cards, product cast, talk track, Real exchange panel and run observability remain available around the shared run view. Use Cases, Observability, Guide, Welcome and Airline retain their routes, and old dashboard section hashes still resolve.

- **Mock chat is deterministic.** Typed prompts and selected sample prompts use the existing interpreter and executor. Redirect and unknown replies make no run. A successful result appends its actual evidence and observability record. No model or non-loopback network call is made; the optional loopback LangGraph planner remains a separate opt-in and never falls back to Anthropic.
- **Real chat is key-optional.** `AIDEMOLAB_ANTHROPIC_API_KEY` and `AIDEMOLAB_AGENT_MODEL` belong in this lab's `.env` and are empty in `.env.example` and Compose by default. The key is write-only: it is never returned, logged or traced. Without the key, Real chat answers `503 agent_not_configured`; Mock continues to work. The Anthropic origin is permitted only in the async-local scope of a configured Real turn. The server limits are 2,000 message characters, 40 history messages (12 kB), six tool calls and eight model calls per turn. No live model call was made during this conversion.
- **Pinned panel behavior.** The shared composer disables its input and Send while one request is pending, preventing duplicate turns. It has no next-turn draft API: draft text typed before Send becomes that sent turn; typing a separate draft during the pending request is not supported without a canonical component change. The lab leaves those vendored bytes unchanged.
- **IdP naming to confirm.** The shared observability lane names PingFederate, while the generic shared actor mapping suggests PingOne and the optional sign-in supports either provider. The conversion preserves those vendored labels; it does not assert a new provider configuration.

Shared-package provenance and integrity pins are recorded in [`docs/PROVENANCE.md`](docs/PROVENANCE.md). The conversion’s verification limits and residual advisories are in [`docs/FINAL-UI-CONVERSION.md`](docs/FINAL-UI-CONVERSION.md).

## Run it

- `./scripts/run.sh`: host-run on port 7810 (Node >= 26), installs and builds if needed, runs the doctor, starts the server.
- Docker (OrbStack): `HOST_PORT=7810 docker compose up --build -d`, published on `127.0.0.1` only.
- Through the shared lab-proxy: `https://local.ping-devops.com:8443/ai-demo-standalone/`.
- Tests: `npm ci && npm test && npm run build`. Real counts from a local run on 2026-11-28 (Node 26): **201 server tests, 273 web tests (24 files) and 29 root packaging tests, 503 in all**, all passing.

## Run from a clone

Prerequisites: Node 26 or newer. Docker (OrbStack) only if you use the Docker form. Mock needs no tenant, credentials or settings.

```
git clone https://github.com/curtismu7/ai-demo-standalone-LAB.git
cd ai-demo-standalone-LAB
npm ci
npm run build
npm run doctor
npm start
```

Open http://127.0.0.1:7810/ (the server serves the built page). `GET /api/health` answers `demo-health/1`.

## Ports, and what to do if the port is taken

ai-demo-standalone-LAB has ONE port, **7810**, taken from the packed range 7800-7999 (it first used 7710, which diagram-prove-lab already holds). The server refuses any other port on purpose (`npm run doctor` says so), and Docker publishes it on `127.0.0.1:7810` only.

If 7810 is taken:

1. Find what is using it: `lsof -iTCP:7810 -sTCP:LISTEN -n -P`.
2. If it is an old copy of this app (`npm start`), stop that process: `kill <PID>`. If it is this app's container, run `docker compose down` from this folder.
3. Otherwise stop the other process, or free the port, then start again with `npm start` or `docker compose up -d`.

## API

All under `/api`. Writes are same-origin only; every request carries a workspace id in the `X-Workspace` header (lower-case letters, digits and `-`, up to 40; default `default`), and Reset clears only that workspace (directory flips, runs, challenges and receipts, the specialist registry).

| Route | What it does |
| --- | --- |
| `GET /api/health` | `demo-health/1`, GET only |
| `GET /api/info` | `mode`, `source`, `simulated`, `realAvailable` |
| `GET /api/chat/meta` | The active chat mode and Real configuration status, never the key |
| `POST /api/chat` | `{ message, history? }`; Mock uses the existing executor, Real uses the key-optional shared agent; `400 bad_message`, `503 agent_not_configured` |
| `POST /api/assistant/turn` | Existing deterministic scenario interpreter used by the shared Mock panel |
| `POST /api/assistant/brain-turn` | Existing explicitly configured loopback LangGraph route; never an Anthropic fallback |
| `POST /api/mode` | Rule 19 toggle, body exactly `{ "source": "mock" \| "real" }`; `409` when Real is not configured |
| `GET /api/scenarios?vertical=` | The story as data: banner, intro, rule, the eleven scenarios, tools, facts, talk track |
| `GET /api/catalog?track=` | The 87-use-case catalog (`count`, `tracks`, `useCases`), optionally one track |
| `GET /api/diagram?name=` | The decision-chain diagram (diagram-studio/1 data) |
| `GET /api/directory` | This workspace's directory (groups and tier per user), read on every decision |
| `GET /api/runs/record?runId=` | The record of one observability run (rule 27), by the id the action's own answer carried in its `obs` field; a run the lab no longer keeps answers `record: null` |

## What each layer logged for this run (rule 27)

The Dashboard shows the shared panel under the transcript: one recorded action across the six layers. Rows are what the lab's mock computed for that action; nothing is read from a product log.

- **Where the lines live.** The lab process's stdout: one line per recorded action, `<time> ai-demo-standalone-lab decision step=... layer=... actor=... result=passed|stopped|unclear run=<id>`. Every value passes the masker and the line sanitiser; no field names a matcher word, a token or a person's name.
- **What is a decision.** One recorded action is one row in the layer that decided it: the PDP verdict (PERMIT, DENY, OBLIGATION/CHALLENGED) is the Authorize layer; a token mint (consent, the A2A exchanges) is an allowed Privilege row; an attack narrow or block is the Resource server layer; an NHI lifecycle step (JOINER, MOVER, LEAVER) is information in the Agent layer. The gateway is modelled inline: the audit entry names the one decision, so no row invents a second one.
- **The chain.** Person is the subject and Agent the actor, both read from the token the action minted or inspected (simulated); Scopes are the token's scope claim; the policy node names the PDP verdict with its use-case id.
- **No run, no record.** A read (the directory, the catalog, the run log itself) began no run. The lab keeps the last 24 runs; Reset clears them. The answer carries the run head in `obs` (the field `run` is the scenario's teaching run object, which already existed).
| `POST /api/directory/set` | Set one user's `groups` (up to 8) and `tier` (`Standard` or `Premium`) |
| `POST /api/consent` | Mock consent: mint a delegated token (`sub` = user, `act` = `{ sub: actor }`, 1 hour) |
| `POST /api/authorize` | The gated call: `{ token, tool, amount?, aud?, ucId?, receipt? }`. `200` PERMIT, `202` OBLIGATION (`obligation` names which), `403` DENY, `401` no bearer (with `WWW-Authenticate`); all return the decision, narrative, lesson, products, hops and trace id. A presented `receipt` is checked against the workspace's store and consumed when it permits; `receiptCheck` (`{ valid, code, reason }`, or `null` with no receipt) says why a receipt was refused |
| `POST /api/challenge` | Raise the challenge for a call that came back OBLIGATION: `{ user, tool, amount? }` returns the challenge (`needs`, 5-minute expiry, `authReqId` for CIBA); the server keeps it |
| `POST /api/challenge/answer` | The human's answer: `{ challenge, answer: { consent?, otp?, cibaApproved? } }` looks `challenge.challengeId` up and returns a receipt bound to the stored call; a challenge can be answered once (`challenge_spent`); one the server never issued is `challenge_unknown` |
| `GET /api/a2a/agent-card` | The generalist's Agent Card (mock A2A well-known document) |
| `POST /api/a2a/exchange/one` | RFC 8693 exchange #1: `{ user, generalist?, scope? }` returns the generalist token |
| `POST /api/a2a/exchange/two` | Exchange #2: `{ generalistToken, specialist?, scope? }` returns the nested-act token, scope narrowed |
| `POST /api/a2a/tool` | The specialist call: `{ token }`. `200` PERMIT, `403` DENY (`unregistered_specialist`, `chain_not_nested`, `scope_narrowed_away`, ...), `401` no bearer |
| `GET /api/a2a/registry` | The specialists registered in this workspace |
| `POST /api/a2a/registry/set` | `{ specialist, registered }`: register or revoke one; the next call moves |
| `GET /api/runs` | This workspace's last 20 runs |
| `POST /api/reset` | Clear this workspace's directory flips, runs, challenges and registry |
| `GET /shelf` | The shelf URL, if one is configured. Mounted at `/shelf`, not under `/api`   |

The web page has hash routes (`#/dashboard`, `#/use-cases`, `#/observability`, `#/guide`, `#/welcome`, `#/airline`; the diagram also under `#/diagram`). Agent run is the initial route; the shared header supplies Mock / Real, the vertical selector, Help, View (theme and text size), Present, Reset and Shelf links. Opened from Customer Agent LAB with `?from=customer-agent&uc=<id>`, the shared composer is prefilled with the matching scenario without auto-running it, and the Back link remains.

## Known gaps

- **Fixed:** receipts and workspaces are signed, durable, AND presenter-bound. The server HMAC-signs receipts (`receipt_forged` on any edit), workspace sessions carry an HMAC token (`401 workspace_token_required` on a forged pair), and every receipt is bound to the session that raised its challenge — a genuine receipt captured by a different session is refused with `receipt_presenter_mismatch`. Workspaces persist to disk (`AIDEMOLAB_STATE_DIR`, a compose volume); set `AIDEMOLAB_SERVER_KEY` so tokens and signatures survive restarts. Note: because binding is per session, a client that re-mints its workspace token invalidates its own outstanding receipts — raise the challenge again (the UI does this automatically on a 401 re-mint).
- **Fixed in P1 and in the server cleanup:** the intro, the "stages" fact, the catalog hint and the use-case detail no longer say HITL and the other tracks "land in the next stages" — HITL and A2A are wired now, and the text says so. The header's Shelf link works (`GET /api/shelf` answers the vendored ShelfLink's path; `/shelf` still serves the same payload). The `k8s/` manifests and the `AIDEMOLAB_HOSTED` / hosted-banner wording are gone (no hosted mode; local Docker only), and compose carries `restart: unless-stopped`.
- **Converted to the final UI standard:** the shared header, mode modal, agent-run/evidence composition, JsonPane, TopMenu and single palette replace the former simulation-banner layout. Run-observability's pinned italic declaration is preserved, with a lab-owned normal-text override and disclosed source-level advisory.
- **Fixed:** `server/src/shelfLink.js` no longer reads `~/Development/.env`; it reads `SHELF_URL` from the environment or the file `STANDALONE_ENV` points at (the compose file sets `SHELF_URL`, so the Docker form never needed the fallback).

## Safety

Loopback Host check (plus `LAB_ALLOWED_HOSTS` behind the lab-proxy), same-origin writes, netguard with a self-test, 8 KB bodies, `nosniff`, read-only container filesystem, non-root, `127.0.0.1`-only publish pinned by a test. Mock has zero outbound attempts. Scoped permits retain only explicitly configured PingOne, loopback sidecar and per-turn Real-model calls. Every decision value, token, challenge, receipt and the demo OTP (`123123`) is a labelled mock value. See `docs/safety.md` and `docs/talk-track.md` (generated from the same data the UI reads).

The conversion adds only `motion@14.14.0` (MIT) for the pinned agent-run animation contract and `@anthropic-ai/sdk@1.17.0` (Apache-2.0) to the server workspace for Real chat; both support the existing Node 26 runtime. `npm audit --omit=dev` reports **0 production vulnerabilities**. The full development audit retains **1 moderate, 1 high and 2 critical** tooling transitive advisories from the existing dependency graph; no additional runtime packages were added to hide or replace them.

## Attribution

The scaffold (workspaces, safety, doctor, netguard, return-link, diagram components) was copied from sibling -LAB repos of this family (mcp-gateway-lab-LAB and hitl-mfa-lab-LAB); the PDP, data and UI are this lab's own. The catalog (`server/data/catalog.json`) was extracted on 2026-11-11 from the AI-DEMO2 dashboard's `useCases.js` config as read-only shapes; the mock decisions live here. The HITL and A2A engines follow the shapes of the sibling HITL and A2A labs (shapes only). No cross-repo imports.

## Real sign-in (P10, owner-run)

The Mock | Real story gains a real **sign-in** (login only; the data behind the dashboard stays mock). With the
`AIDEMOLAB_SIGNIN_*` settings in this lab's own `.env`, the **Sign in** chip at the top of the page runs a real
authorization-code + PKCE S256 ceremony with `response_mode=pi.flow` — no redirect — against PingOne (default) or
PingFederate (`AIDEMOLAB_SIGNIN_PROVIDER=pingfederate` + `AIDEMOLAB_SIGNIN_BASE_URL`). The password step is the
standard Sign in modal; the password is sent once by this lab's server to the IdP's flows API and is never stored,
logged or shown. The signed-in user and their REAL-labelled access token are shown on the page; **Sign out** clears
the session server-side. Without the settings nothing changes: the chip is hidden, no external call is made
(the netguard allowlist carries the IdP host only when configured), and the Real mode toggle keeps its rule-19 409.

Owner setup: create one OAuth client on the IdP whose redirect list contains `http://127.0.0.1:7810/callback`, put
the client id/secret plus the demo username (and the environment id/region for PingOne, or the base URL for
PingFederate) into `.env` beside `docker-compose.yml`, and restart. Agents test against loopback fakes only
(`AIDEMOLAB_SIGNIN_TEST_BASE`), never the tenant. Pattern proven in customer-agent-LAB (its `real.js`); this lab's
copy is login-only and AI-DEMO2 code was not imported.
