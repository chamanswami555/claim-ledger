import { describe, expect, it } from "vitest";
import { matchStandardItem } from "./matcher";
import { LIST_COUNTS, STANDARD_ITEMS } from "./standardLists";

describe("standard lists", () => {
  it("has the item counts printed in the wording", () => {
    expect(LIST_COUNTS).toEqual({ 1: 68, 2: 37, 3: 23, 4: 18 });
    expect(new Set(STANDARD_ITEMS.map((i) => i.id)).size).toBe(146);
  });
});

describe("matchStandardItem", () => {
  const cases: Array<[string, string | null]> = [
    // The more specific item wins.
    ["Oxygen mask", "L1-62"],
    ["Face mask", "L2-15"],
    ["N95 Mask", "L1-60"],
    ["Cotton buds", "L1-05"],
    ["Cotton roll", "L3-18"],
    ["Cotton bandage 10cm", "L3-19"],
    ["Crepe bandage 10cm", "L1-16"],
    ["Admission kit", "L2-27"],
    ["Admission charges", "L4-01"],
    ["Disinfectant lotion", "L2-19"],
    ["Surgical spirit 100ml", "L4-08"],
    ["Nebulizer kit", "L1-38"],
    ["Eye kit", "L3-14"],
    ["HIV kit", "L4-10"],
    ["Delivery kit", "L1-58"],
    ["Surgical gloves (sterile) 7.5", "L1-56"],
    ["IV injection charges", "L2-24"],
    ["Discharge medicines", "L2-33"],
    ["Pulse oximeter charges", "L2-37"],
    ["ECG electrodes", "L1-55"],
    ["Vasofix Safety IV cannula 20G", "L1-68"],
    ["Surgical cap", "L2-04"],
    ["Donor blood grouping and cross matching", "L1-20"],
    // Payable lines must not match.
    ["Cap. Omeprazole 20mg", null],
    ["Inj. Ceftriaxone 1g", null],
    ["Blood grouping and Rh typing", null],
    ["ECG", null],
    ["Spirometry (PFT)", null],
    ["CD4 count", null],
    ["Oxygen charges (per hour)", null],
    ["Nebulization (per session)", null],
    ["Consultation - Dr. Mehta (Cardiology)", null],
    ["Tab. Pantoprazole 40mg", null],
    ["Knee implant (cemented)", null],
  ];

  it.each(cases)("%s -> %s", (text, expected) => {
    expect(matchStandardItem(text)?.item.id ?? null).toBe(expected);
  });
});

describe("admission and registration", () => {
  it("matches the line as printed on a third-party specimen bill", () => {
    expect(matchStandardItem("Admission and registration")?.item.id).toBe("L4-01");
  });
});
