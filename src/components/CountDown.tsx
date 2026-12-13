"use client";

import { useEffect, useRef, useState } from "react";
import { formatINR } from "@/lib/engine/money";

/**
 * Shows a rupee amount that counts from `from` down to `to`, inside a table row that has the CSS animation "hero-row".
 * The server renders the final amount, so the page is correct without scripts.
 * `delayMs` counts on the row's own animation clock, so the count stays in step with the row when the page loads slowly.
 * If the row animation is not running (reduced motion, or it already ended), the final amount stays.
 * Screen readers get the final amount only.
 */
export function CountDown({ from, to, delayMs, durationMs }: { from: number; to: number; delayMs: number; durationMs: number }) {
  const [shown, setShown] = useState(to);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const row = ref.current?.closest("tr");
    const anim = row?.getAnimations().find((a) => (a as CSSAnimation).animationName === "hero-row");
    if (!anim || anim.playState === "finished") return;
    let frame = 0;
    // When the row animation started, on the page clock. It can still be pending, so read it on each frame.
    const startOf = (now: number) => (anim.startTime === null ? now : Number(anim.startTime));
    const tick = (now: number) => {
      // The row animation was cancelled (for example reduced motion was switched on): show the final amount.
      if (anim.playState === "idle") return setShown(to);
      const t = Math.min(1, Math.max(0, (now - startOf(now) - delayMs) / durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(t >= 1 ? to : Math.round((from + (to - from) * eased) / 100) * 100);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [from, to, delayMs, durationMs]);

  return (
    <span ref={ref}>
      <span aria-hidden="true">{formatINR(shown)}</span>
      <span className="visually-hidden">{formatINR(to)}</span>
    </span>
  );
}
