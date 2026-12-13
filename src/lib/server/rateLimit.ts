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

/**
 * The client address for rate limits. On Vercel, x-vercel-forwarded-for is set by the platform and a
 * client cannot set it. IPv6 addresses are cut to their /64 network, because one user often holds a
 * whole /64.
 */
export function clientKey(headers: Headers): string {
  const ip =
    headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  return ip.includes(":") ? ipv6Network(ip) : ip;
}

function ipv6Network(ip: string): string {
  const [head, tail = ""] = ip.toLowerCase().split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return `${groups.slice(0, 4).map((g) => g || "0").join(":")}::/64`;
}
