// Runtime netguard: every outbound connection is refused and recorded UNLESS its host is on the outbound allowlist.
// Mock mode (default) runs with an EMPTY allowlist: zero real outbound, proven by the self-test. Real mode is
// configured via the AIDEMOLAB_REAL_* env (config.js), and the allowlist is then exactly the PingOne auth hosts
// the real token exchange calls — nothing else. (Same design as ciba-hitl-lab's netguard, PR #9 there.)
import dns from 'node:dns';
import net from 'node:net';
import dgram from 'node:dgram';
import { AsyncLocalStorage } from 'node:async_hooks';
import { isLoopbackHost } from './safety.js';
import { agentConfig } from './chatAgent.js';
import { modeFrom } from './config.js';

let active = null;

const HOSTNAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;
const allowedHost = (allow, host) => allow.some((h) => host === h || host.endsWith(`.${h}`));

export function installNetguard({ outboundAllow = [] } = {}) {
  if (active) return active;
  for (const h of outboundAllow) if (!HOSTNAME.test(h)) throw new Error(`netguard outboundAllow: not a host name: ${h}`);
  if (active) return active;
  const attempts = [];
  const real = {
    connect: net.Socket.prototype.connect, lookup: dns.lookup, fetch: globalThis.fetch, send: dgram.Socket.prototype.send,
    plookup: dns.promises.lookup,
  };
  // Every resolver entry point that can reach a real name server: dns.resolve*, dns.promises.resolve*, and Resolver instances.
  const RESOLVERS = ['resolve', 'resolve4', 'resolve6', 'resolveAny', 'resolveCaa', 'resolveCname', 'resolveMx', 'resolveNaptr', 'resolveNs', 'resolvePtr', 'resolveSoa', 'resolveSrv', 'resolveTxt', 'reverse'];
  const savedResolvers = [];
  const blockedResolver = (label, name, target) => function guardedResolve(host, ...rest) {
    const h = String(host);
    if (isLoopbackHost(h) || allowedWithPermits(outboundAllow, h)) return target.apply(this, [host, ...rest]);
    attempts.push(`dns:${h}`);
    const err = new Error(`network blocked: ${h}`);
    const cb = rest.find((r) => typeof r === 'function');
    if (label === 'cb') { if (cb) return cb(err); throw err; }
    return Promise.reject(err);
  };
  for (const [label, holder] of [['cb', dns], ['promise', dns.promises], ['cb', dns.Resolver.prototype], ['promise', dns.promises.Resolver.prototype]]) {
    for (const name of RESOLVERS) {
      if (typeof holder[name] !== 'function') continue;
      const orig = holder[name];
      savedResolvers.push([holder, name, orig]);
      holder[name] = blockedResolver(label, name, orig);
    }
  }
  const hostOf = (rawArgs) => {
    // Node's net.connect hands socket.connect() a normalized ARRAY [options, cb] as the first argument; unwrap it.
    const args = Array.isArray(rawArgs[0]) ? rawArgs[0] : rawArgs;
    const a = args[0];
    if (a && typeof a === 'object' && !Array.isArray(a)) return a.path ? 'unix-socket' : (a.host || 'localhost');
    if (typeof a === 'string' && Number.isNaN(Number(a))) return 'unix-socket';
    return typeof args[1] === 'string' ? args[1] : 'localhost';
  };
  net.Socket.prototype.connect = function guardedConnect(...args) {
    const host = hostOf(args);
    if (!isLoopbackHost(host) && !allowedWithPermits(outboundAllow, host)) { attempts.push(`socket:${host}`); throw new Error(`network blocked: ${host}`); }
    return real.connect.apply(this, args);
  };
  dns.lookup = function guardedLookup(host, ...rest) {
    // listen() resolves its bind address through lookup. A wildcard bind (the container's AIDEMOLAB_BIND=0.0.0.0) is not outbound,
    // and connecting to it is still refused by the socket guard above, so only the lookup is allowed.
    if (!isLoopbackHost(host) && host !== '0.0.0.0' && host !== '::' && !allowedWithPermits(outboundAllow, host)) {
      attempts.push(`dns:${host}`);
      const cb = rest.find((r) => typeof r === 'function');
      return cb?.(new Error(`network blocked: ${host}`));
    }
    return real.lookup.call(dns, host, ...rest);
  };
  dns.promises.lookup = async function guardedPromiseLookup(host, ...rest) {
    if (!isLoopbackHost(host) && host !== '0.0.0.0' && host !== '::' && !allowedWithPermits(outboundAllow, host)) { attempts.push(`dns:${host}`); throw new Error(`network blocked: ${host}`); }
    return real.plookup.call(dns.promises, host, ...rest);
  };
  globalThis.fetch = async function guardedFetch(input, init) {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (!isLoopbackHost(url.hostname) && !allowedWithPermits(outboundAllow, url.hostname)) { attempts.push(`fetch:${url.hostname}`); throw new Error(`network blocked: ${url.hostname}`); }
    return real.fetch(input, init);
  };
  dgram.Socket.prototype.send = function guardedSend(...args) {
    // send(msg, [offset, length,] port [, address] [, cb]): the message is args[0] and is never the address.
    const rest = args.slice(1);
    const addr = typeof rest[1] === 'number' ? rest[3] : rest[1];
    // No address means Node's own loopback default (an unconnected socket); a non-string, non-function address is refused.
    const ok = addr === undefined || typeof addr === 'function' || (typeof addr === 'string' && (isLoopbackHost(addr) || allowedWithPermits(outboundAllow, addr)));
    if (!ok) { attempts.push(`udp:${addr}`); throw new Error(`network blocked: ${addr}`); }
    return real.send.apply(this, args);
  };
  active = {
    attempts,
    restore() {
      for (const [holder, name, orig] of savedResolvers) holder[name] = orig;
      dns.promises.lookup = real.plookup;
      net.Socket.prototype.connect = real.connect; dns.lookup = real.lookup; globalThis.fetch = real.fetch; dgram.Socket.prototype.send = real.send;
      active = null;
    },
  };
  return active;
}

// Proves the guard works by trying to leave and checking that every attempt is refused and recorded.
// Installs the guard if it is not already on. Returns { ok, blocked, detail }. Never touches the network: the guard throws first.
export async function withAgentPermit(fn, env = process.env) {
  if (modeFrom(env) !== 'real' || !agentConfig(env, { envPrefix: 'AIDEMOLAB' }).configured) {
    throw new Error('A model permit exists only during a configured Real chat turn.');
  }
  // Async-local scope: a concurrent Mock request or unrelated task never inherits this permit.
  // Nothing is added to the process-wide allowlist, before, during or after the turn.
  return agentPermitContext.run('api.anthropic.com', fn);
}

const agentPermitContext = new AsyncLocalStorage();
const allowedWithPermits = (allow, host) => allowedHost([...allow, agentPermitContext.getStore()].filter(Boolean), host);

export async function netguardSelfTest() {
  const guard = installNetguard();
  const before = guard.attempts.length;
  const tried = [];
  const refused = async (label, fn) => { try { await fn(); tried.push(`${label}: NOT blocked`); } catch (e) { tried.push(/network blocked/.test(e.message) ? `${label}: blocked` : `${label}: failed differently (${e.message})`); } };
  await refused('fetch', () => fetch('http://self-test.invalid/', { signal: AbortSignal.timeout(2000) }));
  await refused('socket', () => new Promise((_, rej) => { const s = new net.Socket(); s.on('error', rej); try { s.connect(80, 'self-test.invalid'); } catch (e) { rej(e); } }));
  await refused('socket-ip', () => new Promise((_, rej) => { try { const s = net.connect({ host: ['192', '0', '2', '1'].join('.'), port: 80 }); s.on('error', rej); } catch (e) { rej(e); } }));
  await refused('dns', () => new Promise((res, rej) => dns.lookup('self-test.invalid', (e) => (e ? rej(e) : res()))));
  await refused('dns-resolve', () => dns.promises.resolve4('self-test.invalid'));
  await refused('udp', () => { const s = dgram.createSocket('udp4'); try { s.send('x', 9, 'self-test.invalid'); } finally { s.close(); } });
  const blocked = guard.attempts.length - before;
  guard.attempts.length = before; // self-test attempts are not real attempts
  return { ok: tried.every((t) => t.endsWith(': blocked')) && blocked === 6, blocked, detail: tried.join('; ') };
}
