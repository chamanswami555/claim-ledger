import type { CSSProperties } from "react";
import { PixelHover } from "./PixelHover";

/** 5 x 7 bitmaps for the letters of the wordmark. "#" is a filled cell. */
const GLYPHS: Record<string, string[]> = {
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#...#", "#...#", "#...#", "#...#"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
};

/** The hover colours run from the first column to the last: green, yellow, red, purple, blue. */
const STOPS = ["green", "yellow", "red", "purple", "blue"];

function hue(t: number): string {
  const span = t * (STOPS.length - 1);
  const i = Math.min(Math.floor(span), STOPS.length - 2);
  const share = Math.round((1 - (span - i)) * 100);
  return `color-mix(in oklch, var(--color-px-${STOPS[i]}) ${share}%, var(--color-px-${STOPS[i + 1]}))`;
}

const COLS_PER_LETTER = 6; // 5 cells and 1 gap

function Word({ text, startCol, totalCols }: { text: string; startCol: number; totalCols: number }) {
  const cells: { row: number; col: number; key: string }[] = [];
  [...text].forEach((ch, li) => {
    GLYPHS[ch].forEach((line, row) => {
      [...line].forEach((bit, x) => {
        if (bit === "#") cells.push({ row, col: li * COLS_PER_LETTER + x, key: `${li}-${row}-${x}` });
      });
    });
  });
  const width = text.length * COLS_PER_LETTER - 1;
  return (
    <span className="pw-word" style={{ "--cols": width } as CSSProperties}>
      {cells.map((c) => (
        <i
          key={c.key}
          style={{ gridRow: c.row + 1, gridColumn: c.col + 1, "--h": hue((startCol + c.col) / (totalCols - 1)) } as CSSProperties}
        />
      ))}
    </span>
  );
}

/** The hero wordmark, drawn as cells so each cell can light up under the pointer. */
export function PixelWord({ left, right }: { left: string; right: string }) {
  const leftCols = left.length * COLS_PER_LETTER - 1;
  const rightCols = right.length * COLS_PER_LETTER - 1;
  const total = leftCols + rightCols;
  return (
    <div className="pixel-word" aria-hidden="true">
      <Word text={left} startCol={0} totalCols={total} />
      <span className="px-slash">
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      <Word text={right} startCol={leftCols} totalCols={total} />
      <PixelHover />
    </div>
  );
}
