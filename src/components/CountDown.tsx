"use client";

import { useEffect, useState } from "react";
import { formatINR } from "@/lib/engine/money";

/**
 * Shows a rupee amount that counts from `from` down to `to`.
 * The server renders the final amount, so the page is correct without scripts.
 * `delayMs` counts from page load. If scripts load late, the final amount stays.
 * Screen readers get the final amount only. Under reduced motion it does not move.
 */
export function CountDown({ from, to, delayMs, durationMs }: { from: number; to: number; delayMs: number; durationMs: number }) {
  const [shown, setShown] = useState(to);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    // Time counts from page load, the same clock the CSS row animation starts on.
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - delayMs) / durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      const value = t >= 1 ? to : Math.round((from + (to - from) * eased) / 100) * 100;
      setShown(value);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [from, to, delayMs, durationMs]);

  return (
    <>
      <span aria-hidden="true">{formatINR(shown)}</span>
      <span className="visually-hidden">{formatINR(to)}</span>
    </>
  );
}
