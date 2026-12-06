# Full-width dashboard agent and prompt dropdown spec

**Status:** owner subsequently requested removal of the visual Token chain map; updated visual acceptance still required  **Owner:** Curtis Muir

## Goal
Make the crowded AI Demo dashboard readable: replace the long wall of prompt buttons with one native dropdown and present the standard agent component as a full-width section above Evidence, not as a sticky left-hand column.

## Acceptance criteria
1. The dashboard renders one labelled `Choose a sample prompt` select containing every existing scenario. No `chat-starter` button wall is rendered.
2. Choosing a scenario fills the existing shared ChatPanel composer without sending a request; the existing Send / Enter path produces the same Mock result and evidence. Repeating a choice is possible.
3. At desktop and phone widths the agent and Evidence stack in normal document flow. The agent is not sticky, narrow-column-flexing, or constrained to a viewport-height transcript.
4. Existing Use Cases prefill, free-text input, mode reset, evidence, observability and accessible labels continue to work. Neither dashboard location shows a Token chain map or density controls; Chain and raw Tokens remain. All four Chromium viewports pass the existing axe assertions and have no horizontal overflow.
5. The complete local gate, production browser walk, immutable vendored-file checks and fresh CI pass on the exact revised head; independent review precedes visual-ready status.

## Unhappy paths
- Repeated prompt selection: the native picker returns to its placeholder and can fill the same prompt again.
- Use Cases handoff: it fills and focuses the same controlled input and does not fabricate a run.
- Pending turn: the picker and vendored composer are disabled; no sample can be applied into a disabled input or silently discarded at completion.
- Reset / mode replacement: a new ChatPanel consumes only requests made in its own session; earlier picker and Use Cases selections are never replayed. A failed Reset keeps the original pending request and its picker/input guards until that request completes. Pending Reset rejects prefill, and replacement focus stays neutral; legitimate new-session typing retains ordinary input focus.
- Phone / long prompt text: the native picker has `width: 100%; max-width: 100%; min-width: 0`; options and the full-width composer do not introduce horizontal page overflow.

## Out of scope
No shared/meta/submodule changes, vendored ChatPanel or AgentColumn changes, server/scenario changes, Real/tenant calls, deployment, merge, or new dependencies.
