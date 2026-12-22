import { Server as HttpServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIP, isIPv6 } from 'node:net';
import type { Duplex } from 'node:stream';
import { CODE_LENGTH, CODE_LETTERS } from './text.ts';

/** Set by the server on every request, replacing anything the client sent under this name. */
export const IP_HEADER = 'x-black-market-ip';
const MAX_BODY_BYTES = 4_096;
const ROOM_PATH = new RegExp(`^/[\\w-]+/[${CODE_LETTERS}]{${CODE_LENGTH}}\\?`);

/** Allows `max` uses per key in each window. */
export class RateLimit {
  private uses = new Map<string, { count: number; resetsAt: number }>();
  private max: number;
  private windowMs: number;

  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }

  allow(key: string, now = Date.now()): boolean {
    if (this.uses.size > 5_000) {
      for (const [k, u] of this.uses) if (u.resetsAt <= now) this.uses.delete(k);
    }
    let use = this.uses.get(key);
    if (!use || use.resetsAt <= now) this.uses.set(key, (use = { count: 0, resetsAt: now + this.windowMs }));
    return ++use.count <= this.max;
  }

  /** Has this key already gone over? Does not count as a use. */
  exceeded(key: string, now = Date.now()): boolean {
    const use = this.uses.get(key);
    return use !== undefined && use.resetsAt > now && use.count >= this.max;
  }
}

/** One IPv6 home owns a whole /64, so those addresses count as one visitor. */
export function visitorKey(ip: string): string {
  const plain = ip.replace(/^::ffff:(?=\d+\.)/i, '');
  if (!isIPv6(plain)) return plain;
  const [head = '', tail = ''] = plain.toLowerCase().split('::');
  const left = head.split(':').filter(Boolean);
  const right = tail.split(':').filter(Boolean);
  const groups = [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

/**
 * Proxies append the address they saw, so the trustworthy entry is counted from the right.
 * Anything further left could have been typed in by the visitor.
 */
export function visitorIp(remote: string | undefined, forwarded: string | undefined, trustedProxies: number): string {
  if (trustedProxies > 0 && forwarded) {
    const hops = forwarded.split(',').map((h) => h.trim()).filter(Boolean);
    const ip = hops[Math.max(0, hops.length - trustedProxies)];
    if (ip) return visitorKey(ip);
  }
  return visitorKey(remote ?? 'unknown');
}

/**
 * Screens requests before Colyseus sees them. Colyseus has no body limit and does not pass
 * the socket address to matchmaking, so both are handled here.
 */
export class GatedServer extends HttpServer {
  private trustedProxies: number;
  private visitorHeader: string | null;
  private sockets: RateLimit;

  /** `visitorHeader` is one the host always sets itself, such as Cloudflare's cf-connecting-ip. It wins over the proxy count. */
  constructor(trustedProxies: number, visitorHeader: string | null = null, socketsPerMinute = 300) {
    super();
    this.visitorHeader = visitorHeader?.toLowerCase() ?? null;
    this.trustedProxies = trustedProxies;
    this.sockets = new RateLimit(socketsPerMinute, 60_000);
  }

  override emit(event: string, ...args: unknown[]): boolean {
    if (event === 'request' && !this.admit(args[0] as IncomingMessage, args[1] as ServerResponse)) return true;
    if (event === 'upgrade' && !this.admitSocket(args[0] as IncomingMessage)) {
      (args[1] as Duplex).destroy();
      return true;
    }
    return super.emit(event, ...args);
  }

  /** Only real room addresses get through, and not too often. Colyseus logs a trace for each bad one. */
  private admitSocket(req: IncomingMessage): boolean {
    return ROOM_PATH.test(req.url ?? '') && this.sockets.allow(this.visitor(req));
  }

  private visitor(req: IncomingMessage): string {
    const named = this.visitorHeader && req.headers[this.visitorHeader];
    if (typeof named === 'string' && isIP(named)) return visitorKey(named);
    const forwarded = req.headers['x-forwarded-for'];
    return visitorIp(req.socket.remoteAddress, Array.isArray(forwarded) ? forwarded.join(',') : forwarded, this.trustedProxies);
  }

  private admit(req: IncomingMessage, res: ServerResponse): boolean {
    req.headers[IP_HEADER] = this.visitor(req);
    const tooBig = Number(req.headers['content-length'] ?? 0) > MAX_BODY_BYTES || req.headers['transfer-encoding'] !== undefined;
    if (tooBig) {
      res.writeHead(413, { connection: 'close' }).end();
      return false;
    }
    return true;
  }
}
