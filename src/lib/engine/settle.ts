import { matchStandardItem } from "../rules/matcher";
import { ITEM_NOTES, LIST_TITLES, LISTS_SOURCE, type ListNumber } from "../rules/standardLists";
import { formatINR, scale, toPaise } from "./money";
import {
  CATEGORY_LABEL,
  type Bill,
  type Cap,
  type Category,
  type Finding,
  type LineResult,
  type PolicyTerms,
  type ReasonCode,
  type Settlement,
} from "./types";

const LIST_CODE: Record<ListNumber, ReasonCode> = {
  1: "LIST_I_NOT_COVERED",
  2: "LIST_II_PART_OF_ROOM",
  3: "LIST_III_PART_OF_PROCEDURE",
  4: "LIST_IV_PART_OF_TREATMENT",
};

const LIST_EXPLAIN: Record<ListNumber, string> = {
  1: "The policy does not cover this item. The insurer will not pay it, so you pay it.",
  2: "The policy treats this item as part of the room charge. The hospital billed it separately, so the insurer will not pay it. Ask the hospital to remove it from the bill.",
  3: "The policy treats this item as part of the procedure charge. The hospital billed it separately, so the insurer will not pay it. Ask the hospital to remove it from the bill.",
  4: "The policy treats this item as part of the cost of treatment. The hospital billed it separately, so the insurer will not pay it. Ask the hospital to remove it from the bill.",
};

/** Lines whose text never goes through the list matcher. */
const NOT_LIST_MATCHED: ReadonlySet<Category> = new Set(["room", "icu"]);

function capPerDayPaise(cap: Cap, sumInsuredPaise: number): number | null {
  switch (cap.type) {
    case "none":
      return null;
    case "percent_of_si":
      return scale(sumInsuredPaise, cap.percent / 100);
    case "fixed":
      return toPaise(cap.perDay);
  }
}

function capText(cap: Cap, perDay: number): string {
  if (cap.type === "percent_of_si") return `${cap.percent}% of the sum insured = ${formatINR(perDay)} per day`;
  return `${formatINR(perDay)} per day`;
}

function policyCite(policy: PolicyTerms, clause: { ref: string; quote: string } | undefined, fallbackRef: string) {
  return {
    source: `Policy wording: ${policy.name}${policy.uin ? ` (UIN ${policy.uin})` : ""}`,
    ref: clause?.ref ?? fallbackRef,
    quote: clause?.quote,
  };
}

/**
 * Predict what the insurer will pay on a hospital bill under a policy.
 *
 * Every rupee here is computed by code, never by the model. The order follows
 * the order in which Indian claim desks apply deductions:
 * 1. standard-list items (not covered, or part of room/procedure/treatment),
 * 2. room and ICU limits, then proportionate deduction on the heads the wording names,
 * 3. sub-limits, then the ambulance limit,
 * 4. deductible, then co-payment, then the sum insured.
 *
 * Invariant (tested): billTotal = payable + sum of all finding amounts.
 */
export function computeSettlement(bill: Bill, policy: PolicyTerms): Settlement {
  const findings: Finding[] = [];
  const warnings: string[] = [];
  const siPaise = toPaise(policy.sumInsured);

  const lines: LineResult[] = bill.lines.map((line) => ({
    line,
    billedPaise: toPaise(line.amount),
    payablePaise: toPaise(line.amount),
  }));
  const billTotalPaise = lines.reduce((s, l) => s + l.billedPaise, 0);

  const hasNursingLine = bill.lines.some((l) => l.category === "nursing" || /\bnursing\b/i.test(l.description));

  // 1. Standard lists and ambulance.
  const ambulanceLines: LineResult[] = [];
  for (const lr of lines) {
    const isAmbulance = lr.line.category === "ambulance";
    if (NOT_LIST_MATCHED.has(lr.line.category)) continue;
    const match = policy.usesStandardLists ? matchStandardItem(lr.line.description) : null;
    const ambulanceByList = match?.item.id === "L1-67";
    if ((isAmbulance || ambulanceByList) && policy.ambulanceLimit !== undefined) {
      ambulanceLines.push(lr);
      continue;
    }
    if (!match) continue;
    if (match.item.condition === "nursing-line-present" && !hasNursingLine) continue;
    const { item } = match;
    lr.listItem = { id: item.id, list: item.list, name: item.name, matchedText: match.matchedText };
    if (lr.payablePaise === 0) continue;
    findings.push({
      code: LIST_CODE[item.list],
      lineIds: [lr.line.id],
      amountPaise: lr.payablePaise,
      title: `"${lr.line.description}" is in ${item.list === 1 ? "List I" : item.list === 2 ? "List II" : item.list === 3 ? "List III" : "List IV"}`,
      explanation: ITEM_NOTES[item.id] ? `${LIST_EXPLAIN[item.list]} ${ITEM_NOTES[item.id]}` : LIST_EXPLAIN[item.list],
      working: `Line amount ${formatINR(lr.payablePaise)}. Matched "${match.matchedText}" to item ${item.serial}, "${item.name}". Payable 0.`,
      citation: {
        source: policy.listsClause
          ? `Policy wording: ${policy.name}`
          : LISTS_SOURCE.document,
        ref: `${policy.listsClause ? `${policy.listsClause.ref}; ` : ""}${LIST_TITLES[item.list]}, item ${item.serial}`,
        quote: item.name,
      },
      remedy: item.list === 1 ? "contract_limit" : "ask_hospital_to_remove",
    });
    lr.payablePaise = 0;
  }
  if (!policy.usesStandardLists) {
    warnings.push("This policy wording does not use the standard item lists. Item-level checks were not applied.");
  }

  // 2a. Room rent limit.
  let ratio = 1;
  let room: Settlement["room"];
  const roomCap = capPerDayPaise(policy.roomRent, siPaise);
  const roomLines = lines.filter((l) => l.line.category === "room");
  if (roomLines.length > 0) {
    const days = roomLines.reduce((s, l) => s + (l.line.days ?? 1), 0);
    const billed = roomLines.reduce((s, l) => s + l.payablePaise, 0);
    const actualPerDay = Math.round(billed / days);
    if (roomCap !== null) {
      let payable = 0;
      for (const lr of roomLines) {
        const d = lr.line.days ?? 1;
        if (lr.line.days === undefined) warnings.push(`Room line "${lr.line.description}" has no day count. One day was assumed.`);
        const perDay = lr.payablePaise / d;
        lr.payablePaise = perDay > roomCap ? roomCap * d : lr.payablePaise;
        payable += lr.payablePaise;
      }
      const excess = billed - payable;
      ratio = billed > 0 ? payable / billed : 1;
      room = { eligiblePerDayPaise: roomCap, actualPerDayPaise: actualPerDay, days, ratio };
      if (excess > 0 && policy.roomRent.type !== "none") {
        findings.push({
          code: "ROOM_RENT_ABOVE_LIMIT",
          lineIds: roomLines.map((l) => l.line.id),
          amountPaise: excess,
          title: "Room rent is above the policy limit",
          explanation: `The policy pays room rent up to ${capText(policy.roomRent, roomCap)}. The room cost ${formatINR(actualPerDay)} per day. You pay the difference.`,
          working: `Billed room rent ${formatINR(billed)} for ${days} day(s). Payable ${formatINR(roomCap)} x ${days} = ${formatINR(payable)}. Difference ${formatINR(excess)}.`,
          citation: policyCite(policy, policy.roomRent.clause, "Room rent limit"),
          remedy: "contract_limit",
        });
      }
    }
  }

  // 2b. ICU limit.
  const icuCap = capPerDayPaise(policy.icu, siPaise);
  const icuLines = lines.filter((l) => l.line.category === "icu");
  if (icuCap !== null && icuLines.length > 0) {
    let billed = 0;
    let payable = 0;
    let days = 0;
    for (const lr of icuLines) {
      const d = lr.line.days ?? 1;
      if (lr.line.days === undefined) warnings.push(`ICU line "${lr.line.description}" has no day count. One day was assumed.`);
      billed += lr.payablePaise;
      days += d;
      lr.payablePaise = lr.payablePaise / d > icuCap ? icuCap * d : lr.payablePaise;
      payable += lr.payablePaise;
    }
    if (billed > payable) {
      findings.push({
        code: "ICU_ABOVE_LIMIT",
        lineIds: icuLines.map((l) => l.line.id),
        amountPaise: billed - payable,
        title: "ICU charge is above the policy limit",
        explanation: `The policy pays ICU charges up to ${capText(policy.icu, icuCap)}. You pay the difference.`,
        working: `Billed ICU ${formatINR(billed)} for ${days} day(s). Payable ${formatINR(icuCap)} x ${days} = ${formatINR(payable)}. Difference ${formatINR(billed - payable)}.`,
        citation: policyCite(policy, policy.icu.type === "none" ? undefined : policy.icu.clause, "ICU limit"),
        remedy: "contract_limit",
      });
    }
  }

  // 2c. Proportionate deduction.
  if (policy.proportionate.applies && ratio < 1) {
    const heads = new Set(policy.proportionate.appliesTo);
    const hit = lines.filter((l) => heads.has(l.line.category) && l.payablePaise > 0);
    let before = 0;
    let after = 0;
    for (const lr of hit) {
      before += lr.payablePaise;
      lr.payablePaise = scale(lr.payablePaise, ratio);
      after += lr.payablePaise;
    }
    if (before > after) {
      const pct = (ratio * 100).toFixed(2);
      const headNames = [...new Set(hit.map((l) => CATEGORY_LABEL[l.line.category]))].join(", ");
      findings.push({
        code: "PROPORTIONATE_DEDUCTION",
        lineIds: hit.map((l) => l.line.id),
        amountPaise: before - after,
        title: "Proportionate deduction because the room was above the limit",
        explanation: `Because the room was above the limit, the policy pays these heads only at the rate of the eligible room: ${headNames}. The insurer pays ${pct}% of them.`,
        working: `Ratio = payable room rent / billed room rent = ${pct}%. Heads before ${formatINR(before)}, after ${formatINR(after)}. Difference ${formatINR(before - after)}.`,
        citation: policyCite(policy, policy.proportionate.clause, "Proportionate deduction"),
        remedy: "contract_limit",
      });
    }
  }

  // 3a. Sub-limits.
  for (const sub of policy.subLimits) {
    const cats = new Set(sub.categories);
    const kws = sub.keywords.map((k) => k.toLowerCase());
    const hit = lines.filter(
      (l) =>
        l.payablePaise > 0 &&
        (cats.has(l.line.category) || kws.some((k) => l.line.description.toLowerCase().includes(k))),
    );
    const sum = hit.reduce((s, l) => s + l.payablePaise, 0);
    const max = toPaise(sub.max);
    if (sum > max) {
      const r = max / sum;
      let after = 0;
      hit.forEach((l, i) => {
        // The last line takes the rounding rest, so the capped total is exact.
        l.payablePaise = i === hit.length - 1 ? max - after : scale(l.payablePaise, r);
        after += l.payablePaise;
      });
      findings.push({
        code: "SUB_LIMIT",
        lineIds: hit.map((l) => l.line.id),
        amountPaise: sum - max,
        title: `Sub-limit: ${sub.label}`,
        explanation: `The policy pays at most ${formatINR(max)} for ${sub.label}. You pay the rest.`,
        working: `Payable before the sub-limit ${formatINR(sum)}. Limit ${formatINR(max)}. Difference ${formatINR(sum - max)}.`,
        citation: policyCite(policy, sub.clause, sub.label),
        remedy: "contract_limit",
      });
    }
  }

  // 3b. Ambulance limit.
  if (policy.ambulanceLimit !== undefined && ambulanceLines.length > 0) {
    const sum = ambulanceLines.reduce((s, l) => s + l.payablePaise, 0);
    const max = toPaise(policy.ambulanceLimit);
    if (sum > max) {
      let after = 0;
      ambulanceLines.forEach((l, i) => {
        l.payablePaise = i === ambulanceLines.length - 1 ? max - after : scale(l.payablePaise, max / sum);
        after += l.payablePaise;
      });
      findings.push({
        code: "AMBULANCE_LIMIT",
        lineIds: ambulanceLines.map((l) => l.line.id),
        amountPaise: sum - max,
        title: "Ambulance charge is above the policy limit",
        explanation: `The policy pays ambulance charges up to ${formatINR(max)} per claim.`,
        working: `Billed ambulance ${formatINR(sum)}. Limit ${formatINR(max)}. Difference ${formatINR(sum - max)}.`,
        citation: policyCite(policy, policy.ambulanceClause, "Ambulance cover"),
        remedy: "contract_limit",
      });
    }
  }

  // 4. Claim-level: deductible, co-payment, sum insured.
  const admissible = lines.reduce((s, l) => s + l.payablePaise, 0);
  let net = admissible;
  const deductiblePaise = Math.min(toPaise(policy.deductible), net);
  if (deductiblePaise > 0) {
    findings.push({
      code: "DEDUCTIBLE",
      lineIds: [],
      amountPaise: deductiblePaise,
      title: "Deductible",
      explanation: `The policy has a deductible of ${formatINR(toPaise(policy.deductible))}. You pay this part first.`,
      working: `Admissible ${formatINR(net)} minus deductible ${formatINR(deductiblePaise)} = ${formatINR(net - deductiblePaise)}.`,
      citation: policyCite(policy, policy.deductibleClause, "Deductible"),
      remedy: "contract_limit",
    });
    net -= deductiblePaise;
  }
  if (policy.copayPercent > 0 && net > 0) {
    const copay = scale(net, policy.copayPercent / 100);
    findings.push({
      code: "COPAY",
      lineIds: [],
      amountPaise: copay,
      title: `Co-payment of ${policy.copayPercent}%`,
      explanation: `The policy has a ${policy.copayPercent}% co-payment. You pay this share of the admissible amount.`,
      working: `${policy.copayPercent}% of ${formatINR(net)} = ${formatINR(copay)}.`,
      citation: policyCite(policy, policy.copayClause, "Co-payment"),
      remedy: "contract_limit",
    });
    net -= copay;
  }
  if (net > siPaise) {
    findings.push({
      code: "SUM_INSURED_EXHAUSTED",
      lineIds: [],
      amountPaise: net - siPaise,
      title: "Claim is above the available sum insured",
      explanation: `The insurer pays at most the sum insured still available, ${formatINR(siPaise)}.`,
      working: `Net claim ${formatINR(net)}. Available sum insured ${formatINR(siPaise)}. Difference ${formatINR(net - siPaise)}.`,
      citation: policyCite(policy, undefined, "Sum insured"),
      remedy: "contract_limit",
    });
    net = siPaise;
  }

  const payablePaise = net;
  const deducted = findings.reduce((s, f) => s + f.amountPaise, 0);
  if (deducted !== billTotalPaise - payablePaise) {
    // A broken invariant is a bug in this file. Fail loudly, never show wrong money.
    throw new Error(`settlement invariant broken: bill ${billTotalPaise}, payable ${payablePaise}, findings ${deducted}`);
  }
  const removablePaise = findings
    .filter((f) => f.remedy === "ask_hospital_to_remove")
    .reduce((s, f) => s + f.amountPaise, 0);

  return {
    billTotalPaise,
    payablePaise,
    youPayPaise: billTotalPaise - payablePaise,
    removablePaise,
    findings,
    lines,
    room,
    warnings: [...new Set(warnings)],
  };
}
