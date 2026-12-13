import { describe, expect, it } from "vitest";
import { totalMismatchOf } from "./analyze";
import type { Bill } from "../engine/types";

const lines: Bill["lines"] = [
  { id: "b1", description: "Ward bed", category: "room", amount: 3600, days: 3 },
  { id: "b2", description: "Nursing", category: "nursing", amount: 1200 },
];

describe("bill total check", () => {
  it("is quiet when the lines add up to the printed total", () => {
    expect(totalMismatchOf({ lines, printedTotal: 4800 })).toBeUndefined();
  });
  it("flags lines that do not add up to the printed total", () => {
    expect(totalMismatchOf({ lines, printedTotal: 4500 })).toEqual({ linesPaise: 480000, printedPaise: 450000 });
  });
  it("is quiet when no total is printed", () => {
    expect(totalMismatchOf({ lines })).toBeUndefined();
  });
});
