import { describe, expect, it } from "vitest";
import { allow, clientKey, trustedIpHeader } from "./rateLimit";

const h = (o: Record<string, string>) => new Headers(o);

describe("client key", () => {
  it("on Vercel reads only the header the platform sets", () => {
    expect(trustedIpHeader({ VERCEL: "1" })).toBe("x-vercel-forwarded-for");
    expect(clientKey(h({ "x-vercel-forwarded-for": "1.2.3.4", "x-real-ip": "9.9.9.9" }), "x-vercel-forwarded-for")).toBe("1.2.3.4");
  });

  it("behind our own proxy ignores a client-sent x-vercel-forwarded-for and x-forwarded-for", () => {
    expect(trustedIpHeader({})).toBe("x-real-ip");
    const spoofed = h({ "x-vercel-forwarded-for": "6.6.6.6", "x-forwarded-for": "7.7.7.7", "x-real-ip": "1.2.3.4" });
    expect(clientKey(spoofed, "x-real-ip")).toBe("1.2.3.4");
  });

  it("lets TRUSTED_IP_HEADER choose the header", () => {
    expect(trustedIpHeader({ VERCEL: "1", TRUSTED_IP_HEADER: "X-Real-IP" })).toBe("x-real-ip");
    expect(trustedIpHeader({ TRUSTED_IP_HEADER: "something-else" })).toBe("x-real-ip");
  });

  it("cuts IPv6 to the /64 network", () => {
    expect(clientKey(h({ "x-real-ip": "2001:db8:1:2:3:4:5:6" }), "x-real-ip")).toBe(clientKey(h({ "x-real-ip": "2001:db8:1:2:ff::1" }), "x-real-ip"));
  });
});

describe("fixed window", () => {
  it("allows the limit, then refuses until the window ends", () => {
    const key = `t:${Math.random()}`;
    expect([1, 2, 3].map(() => allow(key, 2, 1000, 0))).toEqual([true, true, false]);
    expect(allow(key, 2, 1000, 1000)).toBe(true);
  });
});
