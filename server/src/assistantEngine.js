// The dashboard and shared chat share this executor. Scenario matching and the optional LangGraph
// route are the only choices here; every in-app answer goes through the same policy/evidence code.
import { decideWithObligation, actChainDepth, DEFAULT_ACTORS, AUDIENCE } from './pdp.js';
import { DEFAULT_DIRECTORY } from './pdpData.js';
import { buildHops, explain, lessonFor, newTrace, productCast } from './explain.js';
import { matchTurn } from './assistant.js';
import { brainConfigured } from './brain.js';
import { SCENARIOS } from './policyData.js';
import { seedFor, tokenFor, callArgsFor } from './scenario.js';
import { toDemoHops, tokenCardsFrom } from './evidenceAdapter.js';
import { buildDemoHops, buildTokenCards } from './hops.js';

const UNKNOWN = () => ({ handling: 'unknown', reply: { text: 'I could not match that to a scripted demo. Try one of the suggestion chips, or open Use Cases.', by: 'agent', outcome: 'UNKNOWN' } });

export function createAssistantEngine({ workspaces, receiptsOf, brainTurn, recorded, env = process.env }) {
  return async function execute({ message, brain, ws, traceparent }) {
    if (brain === 'langgraph' && brainConfigured(env) && matchTurn(message.slice(0, 500)).handling === 'in-app') {
      try {
        const folded = await brainTurn({ message: message.slice(0, 500), ws, workspaces, receiptsOf });
        if (folded) return folded;
      } catch { /* the selected optional planner failed: disclose the deterministic path below */ }
    }
    // A configured but failed sidecar still answers through the deterministic Scripted executor.
    const labelled = (out) => ({ ...out, brain: 'scripted', ...(out.reply ? { reply: { ...out.reply, brain: 'scripted' } } : {}) });
    const routed = matchTurn(message.slice(0, 500));
    if (routed.handling === 'unknown') return labelled(UNKNOWN());
    if (routed.handling === 'redirect') {
      return { handling: 'redirect', ucId: routed.ucId, lab: routed.lab,
        reply: { text: `That story lives in its own lab: ${routed.lab}. Open it from the shelf.`, by: 'agent', outcome: 'HANDOFF', ucId: routed.ucId, tool: null } };
    }
    const sc = SCENARIOS.find((s) => s.id === routed.scenarioId);
    if (!sc) return labelled(UNKNOWN());
    const amount = routed.amount ?? sc.amount;
    const v = workspaces.state(ws);
    const dir = v.directory || structuredClone(DEFAULT_DIRECTORY);
    const entry = seedFor(sc);
    dir[sc.user] = entry;
    v.directory = dir;
    const token = tokenFor(sc);
    const callArgs = callArgsFor(sc);
    const { verdict, obligation } = decideWithObligation({
      token, groups: entry.groups, tier: entry.tier, tool: sc.tool, amount,
      resourceOwner: sc.resourceOwner ?? null, query: callArgs.query, consentGiven: callArgs.consentGiven,
      receipts: receiptsOf(v), authorizedActors: DEFAULT_ACTORS, audience: AUDIENCE, now: () => Date.now(),
    });
    const ctx = { user: sc.user, actor: sc.actor, tool: sc.tool, amount, groups: entry.groups, tier: entry.tier, aud: sc.aud };
    const trace = newTrace(traceparent);
    const demoHops = buildDemoHops({ verdict, user: sc.user, actor: sc.actor, tool: sc.tool, amount, token, trace, aud: sc.aud, consent: true });
    const run = {
      ...verdict, tool: sc.tool, user: sc.user, act: token.act ?? null,
      chainDepth: actChainDepth(token.act), groups: entry.groups, tier: entry.tier,
      ucId: sc.ucId, scenarioId: sc.id, workspace: ws, obligation, amount: amount ?? null,
      narrative: explain(verdict, ctx), lesson: lessonFor(verdict, ctx),
      products: productCast(verdict), hops: toDemoHops(buildHops({ verdict, ...ctx, token, trace, consent: true }), { decision: verdict.decision }),
      tokens: tokenCardsFrom({ exchangeToken: token }), demoHops,
      tokens10: buildTokenCards({ user: sc.user, actor: sc.actor, tool: sc.tool, token, aud: sc.aud }), traceId: trace.traceId,
    };
    const head = recorded(ws, { tool: sc.tool, decision: verdict.decision, reason: verdict.reason, token, blocked: verdict.code, ucId: sc.ucId }, { user: sc.user, agent: sc.actor ?? null, amount });
    const by = verdict.decision === 'OBLIGATION' ? 'gateway' : 'authorize';
    return { handling: 'in-app', ucId: sc.ucId, scenarioId: sc.id, decision: verdict.decision, say: verdict.reason,
      obligation: obligation ?? undefined, run, hops: run.hops, demoHops: run.demoHops, tokens10: run.tokens10,
      reply: { text: verdict.reason, by, outcome: verdict.decision, ucId: sc.ucId, tool: sc.tool, brain: 'scripted' }, ...head, brain: 'scripted' };
  };
}
