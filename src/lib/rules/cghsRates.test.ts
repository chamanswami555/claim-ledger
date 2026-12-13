import { describe, expect, it } from "vitest";
import { getSample } from "../samples/cases";
import { CGHS_RATES, cghsPriceCheck, cghsRateFor, quantityOf } from "./cghsRates";

describe("CGHS rate matching", () => {
  it("names each rate once", () => {
    expect(new Set(CGHS_RATES.map((r) => r.code)).size).toBe(CGHS_RATES.length);
  });

  it.each([
    ["Platelet count x 8", "LB013"],
    ["CBC x 2", "LB012"],
    ["Dengue NS1 antigen", "LB269"],
    ["Widal test", "LB268"],
    ["Blood culture and sensitivity", "LB203"],
    ["X-ray knee (AP/Lat)", "RI037"],
    ["ECG", "CI001"],
    ["Physician visits (8 visits)", "CN002"],
    ["PT/INR", "LB105"],
    ["C-reactive protein", "LB070"],
  ])("%s is %s", (line, code) => {
    expect(cghsRateFor(line)?.code).toBe(code);
  });

  it.each([
    "Platelet transfusion (SDP)",
    "Glucose strips x 10",
    "Blood tests (CBC, LFT, KFT)",
    "Orthopaedic surgeon fee",
    "Dengue IgM antibody",
    "Transoesophageal echocardiography",
    "Anaerobic culture",
  ])("%s is not compared", (line) => {
    expect(cghsRateFor(line)).toBeNull();
  });

  it("reads the count printed on a line", () => {
    expect(quantityOf("Platelet count x 8")).toBe(8);
    expect(quantityOf("Physician visits (6 visits)")).toBe(6);
    expect(quantityOf("ECG")).toBe(1);
  });
});

describe("price check", () => {
  it("shows a line only above twice the CGHS rate, per test", () => {
    const bill = {
      lines: [
        { id: "a", description: "Platelet count x 8", category: "diagnostics" as const, amount: 2400 },
        { id: "b", description: "CBC", category: "diagnostics" as const, amount: 600 },
        { id: "c", description: "Widal test", category: "diagnostics" as const, amount: 600 },
      ],
    };
    const r = cghsPriceCheck(bill);
    expect(r.compared).toBe(3);
    expect(r.flags.map((f) => f.lineId)).toEqual(["a", "c"]);
    expect(r.flags[0]).toMatchObject({ quantity: 8, perUnitPaise: 30000, times: 3 });
    expect(r.flags[1].times).toBe(8.6);
  });

  it("on the dengue sample, flags the platelet counts and leaves the bundled and unknown lines alone", () => {
    const r = cghsPriceCheck(getSample("dengue")!.bill);
    expect(r.flags.map((f) => f.description)).toContain("Platelet count x 8");
    expect(r.flags.every((f) => f.times > 2)).toBe(true);
  });
});
