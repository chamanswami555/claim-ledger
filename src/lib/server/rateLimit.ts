/**
 * Fixed-window rate limit kept in memory. On a serverless platform each
 * instance has its own memory, so this is a best-effort guard against cost
 * abuse, not a hard global limit. Stated as a known limitation in the README.
 */
const windows = new Map<string, { start: number; count: number }>();

export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const w = windows.get(key);
  if (!w || now - w.start >= windowMs) {
    windows.set(key, { start: now, count: 1 });
    if (windows.size > 10_000) {
      for (const [k, v] of windows) if (now - v.start >= windowMs) windows.delete(k);
    }
    return true;
  }
  if (w.count >= limit) return false;
  w.count++;
  return true;
}

const RUN_WINDOW = 10 * 60_000;

/** Runs that call the paid model share one bucket per client, and one cap per server instance. */
export function paidRunAllowed(ip: string): boolean {
  return allow(`paid:${ip}`, 6, RUN_WINDOW) && allow("paid:instance", 120, 60 * 60_000);
}

/** Runs that use only hand-labelled data cost nothing, so their limit is wider. */
export function freeRunAllowed(ip: string): boolean {
  return allow(`sample:${ip}`, 60, RUN_WINDOW);
}

export type TrustedIpHeader = "x-vercel-forwarded-for" | "x-real-ip";

/**
 * The one header that carries the client address. Only one is read, because a client can send any
 * header itself: on Vercel the platform sets x-vercel-forwarded-for; behind our own proxy the proxy
 * must set x-real-ip. Override with TRUSTED_IP_HEADER.
 */
export function trustedIpHeader(env: Record<string, string | undefined> = process.env): TrustedIpHeader {
  const set = env.TRUSTED_IP_HEADER?.toLowerCase();
  if (set === "x-vercel-forwarded-for" || set === "x-real-ip") return set;
  return env.VERCEL ? "x-vercel-forwarded-for" : "x-real-ip";
}

/**
 * The client address for rate limits, read from the trusted header only. IPv6 addresses are cut to
 * their /64 network, because one user often holds a whole /64.
 */
export function clientKey(headers: Headers, header: TrustedIpHeader = trustedIpHeader()): string {
  const ip = headers.get(header)?.split(",")[0]?.trim() || "unknown";
  return ip.includes(":") ? ipv6Network(ip) : ip;
}

function ipv6Network(ip: string): string {
  const [head, tail = ""] = ip.toLowerCase().split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return `${groups.slice(0, 4).map((g) => g || "0").join(":")}::/64`;
}
