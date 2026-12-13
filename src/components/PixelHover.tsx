"use client";

import { useEffect, useRef } from "react";

/**
 * Lights the wordmark cells near the pointer. Each lit cell shows its column's colour at once and fades back
 * through the CSS transition, so a sweep leaves a trail. Without this script, plain :hover still lights one cell.
 */
export function PixelHover() {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const word = ref.current?.parentElement;
    if (!word) return;
    let cells: { el: HTMLElement; x: number; y: number }[] = [];
    let radius = 0;
    let frame = 0;
    let last: { x: number; y: number } | null = null;

    const measure = () => {
      const list = [...word.querySelectorAll<HTMLElement>(".pw-word i")];
      cells = list.map((el) => {
        const r = el.getBoundingClientRect();
        return { el, x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      const first = list[0]?.getBoundingClientRect();
      radius = first ? first.width * 1.6 : 0;
    };

    const light = () => {
      frame = 0;
      if (!last) return;
      const lit: HTMLElement[] = [];
      for (const c of cells) {
        if (Math.hypot(c.x - last.x, c.y - last.y) <= radius) {
          c.el.classList.add("lit");
          lit.push(c.el);
        }
      }
      if (lit.length === 0) return;
      // Let the browser paint the lit colour, then remove the class so the transition fades it back.
      void lit[0].offsetWidth;
      requestAnimationFrame(() => {
        for (const el of lit) el.classList.remove("lit");
      });
    };

    const onMove = (e: PointerEvent) => {
      last = { x: e.clientX, y: e.clientY };
      if (!frame) frame = requestAnimationFrame(light);
    };

    word.addEventListener("pointerenter", measure);
    word.addEventListener("pointermove", onMove);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    measure();
    return () => {
      word.removeEventListener("pointerenter", measure);
      word.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return <span ref={ref} hidden />;
}
