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

/** Two eyes when the lines say both eyes, or name the left and the right eye; else one. */
export function eyesTreated(descriptions: string[]): 1 | 2 {
  const text = descriptions.join(" | ").toLowerCase();
  if (/\bboth eyes\b|\bbilateral\b|\bb\/e\b/.test(text)) return 2;
  return /\b(left|lt\.?|le)\b/.test(text) && /\b(right|rt\.?|re)\b/.test(text) ? 2 : 1;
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
export interface SettleOptions {
  /**
   * For an uploaded wording: true when the list item's printed name is found in that wording.
   * A matched item whose name is not in the wording is not cut; a warning asks the family to check it.
   */
  listItemInWording?: (itemName: string) => boolean;
}

export function computeSettlement(bill: Bill, policy: PolicyTerms, opts: SettleOptions = {}): Settlement {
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
  const hasAmbulanceCover = policy.ambulanceLimit !== undefined || policy.ambulancePercentOfSi !== undefined;
  const roomPoolsNursing = policy.roomIncludesNursing === true && policy.roomRent.type !== "none";
  for (const lr of lines) {
    const isAmbulance = lr.line.category === "ambulance";
    if (NOT_LIST_MATCHED.has(lr.line.category)) continue;
    if (roomPoolsNursing && lr.line.category === "nursing") continue;
    const match = policy.usesStandardLists ? matchStandardItem(lr.line.description) : null;
    const ambulanceByList = match?.item.id === "L1-67";
    // A named list item (for example "ambulance equipment") stays a list item; only the ride itself is ambulance cover.
    const specificItem = match !== null && !ambulanceByList;
    if ((isAmbulance || ambulanceByList) && !specificItem && hasAmbulanceCover) {
      ambulanceLines.push(lr);
      continue;
    }
    if (!match) continue;
    if (match.item.condition === "nursing-line-present" && !hasNursingLine) continue;
    const { item } = match;
    if (opts.listItemInWording && !opts.listItemInWording(item.name)) {
      warnings.push(
        `"${lr.line.description}" looks like list item "${item.name}", but that item is not in your policy wording, so it was not cut. Check it by hand.`,
      );
      continue;
    }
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
  let poolBilled = 0;
  let poolPayable = 0;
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
      poolBilled += billed;
      poolPayable += payable;
      room = { eligiblePerDayPaise: roomCap, actualPerDayPaise: actualPerDay, days, ratio: 1 };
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

  // 2a'. Nursing billed apart from the room, when the room limit covers "room, boarding and nursing".
  if (roomPoolsNursing && roomCap !== null && roomLines.length > 0) {
    const nursingLines = lines.filter((l) => l.line.category === "nursing" && l.payablePaise > 0);
    const nursingBilled = nursingLines.reduce((t, l) => t + l.payablePaise, 0);
    if (nursingBilled > 0) {
      const roomDays = roomLines.reduce((t, l) => t + (l.line.days ?? 1), 0);
      const headroom = Math.max(0, roomCap * roomDays - poolPayable);
      const nursingPayable = Math.min(nursingBilled, headroom);
      let after = 0;
      nursingLines.forEach((l, i) => {
        l.payablePaise = i === nursingLines.length - 1 ? nursingPayable - after : scale(l.payablePaise, nursingPayable / nursingBilled);
        after += l.payablePaise;
      });
      poolBilled += nursingBilled;
      poolPayable += nursingPayable;
      if (nursingBilled > nursingPayable) {
        findings.push({
          code: "ROOM_RENT_ABOVE_LIMIT",
          lineIds: nursingLines.map((l) => l.line.id),
          amountPaise: nursingBilled - nursingPayable,
          title: "Nursing charge is above what the room limit leaves",
          explanation: `The policy limit of ${capText(policy.roomRent, roomCap)} covers room, boarding and nursing together. The nursing charge billed separately goes above it.`,
          working: `Room limit ${formatINR(roomCap)} x ${roomDays} day(s) = ${formatINR(roomCap * roomDays)}. Room rent payable ${formatINR(poolPayable - nursingPayable)} leaves ${formatINR(headroom)}. Nursing billed ${formatINR(nursingBilled)}, payable ${formatINR(nursingPayable)}.`,
          citation: policyCite(policy, policy.roomRent.type === "none" ? undefined : policy.roomRent.clause, "Room rent limit"),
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
    if (policy.proportionate.includesIcu) {
      poolBilled += billed;
      poolPayable += payable;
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

  // 2c. Proportionate deduction. The ratio is payable over billed for the room (with nursing when pooled)
  // and, when the wording names the ICU limit too, the ICU.
  ratio = poolBilled > 0 ? poolPayable / poolBilled : 1;
  if (room) room.ratio = ratio;
  if (policy.proportionate.applies && ratio < 1) {
    const heads = new Set(policy.proportionate.appliesTo);
    if (roomPoolsNursing) heads.delete("nursing");
    // "other" holds lines that fit no named head, so no wording can name it: it never takes the deduction.
    heads.delete("other");
    // The room (and the ICU when it is in the pool) is already cut to its limit: the ratio must not cut it again.
    heads.delete("room");
    if (policy.proportionate.includesIcu) heads.delete("icu");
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
        working: `Ratio = payable ${policy.proportionate.includesIcu ? "room and ICU" : "room"} charges / billed ${policy.proportionate.includesIcu ? "room and ICU" : "room"} charges = ${pct}%. Heads before ${formatINR(before)}, after ${formatINR(after)}. Difference ${formatINR(before - after)}.`,
        citation: policyCite(policy, policy.proportionate.clause, "Proportionate deduction"),
        remedy: "contract_limit",
      });
    }
  }

  // 3a. Sub-limits.
  for (const sub of policy.subLimits) {
    // A limit for a named disease or procedure is found by its words, as whole words. Expense heads
    // decide only when the limit names no words (for example a limit on all ambulance charges).
    const words = sub.keywords.map((k) => new RegExp(`(^|[^a-z0-9])${k.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`));
    // A bill names the drug, not the class. Monoclonal antibodies carry the WHO INN stem "-mab" (pembrolizumab,
    // trastuzumab), so a limit on monoclonal antibodies also counts a line that names such a drug.
    if (/monoclonal/i.test(`${sub.label} ${sub.keywords.join(" ")}`)) words.push(/(^|[^a-z])[a-z]{3,}mab($|[^a-z])/);
    const cats = new Set(sub.categories);
    const matching = lines.filter((l) =>
      words.length > 0 ? words.some((w) => w.test(l.line.description.toLowerCase())) : cats.has(l.line.category),
    );
    if (matching.length === 0) continue;
    // "Inclusive of all charges": once the claim is for this item, every charge of the claim counts.
    const hit = (sub.wholeClaim ? lines : matching).filter((l) => l.payablePaise > 0 && !ambulanceLines.includes(l));
    const eyes = sub.perEye ? eyesTreated(matching.map((l) => l.line.description)) : 1;
    const sum = hit.reduce((s, l) => s + l.payablePaise, 0);
    const max = toPaise(sub.max) * eyes;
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
        explanation: `The policy pays at most ${formatINR(max)} for ${sub.label}${sub.wholeClaim ? ", all charges of the claim included" : ""}. You pay the rest.`,
        working: `Payable before the sub-limit ${formatINR(sum)}. Limit ${sub.perEye ? `${formatINR(toPaise(sub.max))} x ${eyes} eye(s) = ` : ""}${formatINR(max)}. Difference ${formatINR(sum - max)}.`,
        citation: policyCite(policy, sub.clause, sub.label),
        remedy: "contract_limit",
      });
    }
  }

  // 3b. Ambulance limit.
  if (hasAmbulanceCover && ambulanceLines.length > 0) {
    const sum = ambulanceLines.reduce((s, l) => s + l.payablePaise, 0);
    const max = Math.min(
      policy.ambulanceLimit !== undefined ? toPaise(policy.ambulanceLimit) : Infinity,
      policy.ambulancePercentOfSi !== undefined ? scale(siPaise, policy.ambulancePercentOfSi / 100) : Infinity,
    );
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

  // 5. The insurer never pays more than the bill after the hospital's discount.
  const discountPaise = Math.min(toPaise(bill.discount ?? 0), billTotalPaise);
  const afterDiscount = billTotalPaise - discountPaise;
  if (net > afterDiscount) {
    findings.push({
      code: "HOSPITAL_DISCOUNT",
      lineIds: [],
      amountPaise: net - afterDiscount,
      title: "The insurer pays at most the bill after the hospital's discount",
      explanation: `The hospital gave a discount of ${formatINR(discountPaise)}, so the bill is ${formatINR(afterDiscount)}. The insurer cannot pay more than that.`,
      working: `Bill ${formatINR(billTotalPaise)} minus discount ${formatINR(discountPaise)} = ${formatINR(afterDiscount)}. Claim before this step ${formatINR(net)}. Difference ${formatINR(net - afterDiscount)}.`,
      citation: { source: "Hospital bill", ref: "Discount on the bill" },
      remedy: "contract_limit",
    });
    net = afterDiscount;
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
    youPayPaise: billTotalPaise - discountPaise - payablePaise,
    discountPaise,
    removablePaise,
    findings,
    lines,
    room,
    warnings: [...new Set(warnings)],
  };
}
