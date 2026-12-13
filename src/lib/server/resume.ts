import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * A paused check, handed to the page and back, so the agent can ask a question without storing
 * anything on the server. The state is signed: the server accepts only state it wrote itself,
 * so a changed bill, policy or quote result is refused.
 */

const TTL_MS = 30 * 60_000;
let devKey: Buffer | null = null;

function key(env: Record<string, string | undefined> = process.env): Buffer {
  const base = env.RESUME_SECRET || env.ANTHROPIC_API_KEY;
  // Derived, so the raw secret is never the signing key. Without any secret (local work only), a key per process.
  if (base) return createHmac("sha256", base).update("claim-ledger-resume-v1").digest();
  devKey ??= randomBytes(32);
  return devKey;
}

function sign(body: string, k: Buffer): string {
  return createHmac("sha256", k).update(body).digest("base64url");
}

export function sealState(state: unknown, now = Date.now(), env?: Record<string, string | undefined>): string {
  const body = Buffer.from(JSON.stringify({ exp: now + TTL_MS, state })).toString("base64url");
  return `${body}.${sign(body, key(env))}`;
}

export type Opened<T> = { ok: true; state: T } | { ok: false; reason: "bad" | "expired" };

export function openState<T>(token: string, now = Date.now(), env?: Record<string, string | undefined>): Opened<T> {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return { ok: false, reason: "bad" };
  const body = token.slice(0, dot);
  const mac = Buffer.from(token.slice(dot + 1), "base64url");
  const want = Buffer.from(sign(body, key(env)), "base64url");
  if (mac.length !== want.length || !timingSafeEqual(mac, want)) return { ok: false, reason: "bad" };
  let parsed: { exp?: unknown; state?: unknown };
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "bad" };
  }
  if (typeof parsed.exp !== "number" || parsed.exp < now) return { ok: false, reason: "expired" };
  return { ok: true, state: parsed.state as T };
}
