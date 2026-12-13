import { describe, expect, it } from "vitest";
import { matchStandardItem } from "./matcher";
import { EVAL_LINES } from "./matcher.eval.data";

function score() {
  let tp = 0, fp = 0, fn = 0, wrongItem = 0, tn = 0;
  const misses: string[] = [];
  for (const [line, expected] of EVAL_LINES) {
    const got = matchStandardItem(line)?.item.id ?? null;
    if (expected === null && got === null) tn++;
    else if (expected === null) { fp++; misses.push(`FP  ${line} -> ${got}`); }
    else if (got === null) { fn++; misses.push(`FN  ${line} (want ${expected})`); }
    else if (got === expected) tp++;
    else { wrongItem++; misses.push(`ID  ${line} -> ${got} (want ${expected})`); }
  }
  return { tp, fp, fn, wrongItem, tn, misses };
}

describe("matcher evaluation set", () => {
  it("reports precision and recall", () => {
    const s = score();
    const listed = EVAL_LINES.filter(([, e]) => e !== null).length;
    console.log(JSON.stringify({ total: EVAL_LINES.length, listed, payable: EVAL_LINES.length - listed, ...s }, null, 1));
    expect(s.tp + s.fp + s.fn + s.wrongItem + s.tn).toBe(EVAL_LINES.length);
    // First run (13 Dec 2026, 02:02 IST, before any pattern change): 83 of 85 listed lines exact, 0 false cuts on 42 payable lines.
    // The two misses were then fixed, so from here this set guards against regressions; it is no longer unseen.
    expect(s.fp).toBe(0);
    expect(s.misses).toEqual([]);
  });
});
