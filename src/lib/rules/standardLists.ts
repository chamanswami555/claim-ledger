/**
 * The four standard item lists that most Indian health policy wordings carry as
 * Annexure I. Text and numbering are copied from a filed policy wording hosted
 * on irdai.gov.in (UIN NIAHLIP21275V022021, clause 20.0 and Annexure I).
 *
 * The lists first came from IRDAI/HLT/REG/CIR/193/07/2020. The Master Circular
 * on Health Insurance Business of 29 May 2024 superseded that circular, so the
 * operative source is the policy wording itself. The app labels them as
 * "standard list in the policy wording", never as a current IRDAI rule.
 *
 * Each item has match patterns for bill line text. Patterns are written to be
 * specific: a pattern that also matches a payable item (a drug, a test) is a
 * bug, because it would tell a family that a payable line is not payable.
 */

export type ListNumber = 1 | 2 | 3 | 4;

export interface StandardItem {
  /** Stable id such as "L1-56". */
  id: string;
  list: ListNumber;
  /** Serial number inside its list, as printed in the wording. */
  serial: number;
  /** Item text as printed in the wording. */
  name: string;
  /** Lower-case patterns tested against a normalised bill line. */
  patterns: RegExp[];
  /** Extra condition, for items that apply only in a stated situation. */
  condition?: "nursing-line-present";
}

export const LIST_TITLES: Record<ListNumber, string> = {
  1: "List I: items for which coverage is not available in the policy",
  2: "List II: items that are to be subsumed into room charges",
  3: "List III: items that are to be subsumed into procedure charges",
  4: "List IV: items that are to be subsumed into costs of treatment",
};

export const LIST_SHORT: Record<ListNumber, string> = {
  1: "List I (not covered)",
  2: "List II (part of room charges)",
  3: "List III (part of procedure charges)",
  4: "List IV (part of treatment cost)",
};

export const LISTS_SOURCE = {
  document: "Policy wording Annexure I (standard lists)",
  reference:
    "Filed wording UIN NIAHLIP21275V022021 on irdai.gov.in, clause 20.0 and Annexure I; lists first set by IRDAI/HLT/REG/CIR/193/07/2020 (superseded on 29 May 2024 by the Master Circular, the wording remains the contract).",
  url: "https://irdai.gov.in/documents/37343/931203/NIAHLIP21275V022021_2020-2021.pdf",
};

type Row = [serial: number, name: string, patterns: RegExp[], condition?: StandardItem["condition"]];

const L1: Row[] = [
  [1, "BABY FOOD", [/\bbaby food\b/]],
  [2, "BABY UTILITIES CHARGES", [/\bbaby utilit/]],
  [3, "BEAUTY SERVICES", [/\bbeauty (services?|parlou?r)\b/]],
  [4, "BELTS/ BRACES", [/^(belts?|braces?)\b/, /\b(support|wrist|back|rib) (belt|brace)s?\b/]],
  [5, "BUDS", [/\b(cotton |ear )?buds\b/]],
  [6, "COLD PACK/HOT PACK", [/\b(cold|hot|ice|gel) pack\b/]],
  [7, "CARRY BAGS", [/\bcarry ?bags?\b/]],
  [8, "EMAIL / INTERNET CHARGES", [/\b(e-?mail|internet|wi-?fi)\b/]],
  [9, "FOOD CHARGES (OTHER THAN PATIENT's DIET PROVIDED BY HOSPITAL)", [/\b(attendant|visitor|relative|guest|canteen|cafeteria)('?s)? (food|meals?|diet)\b/, /\bfood (charges|bill|coupon)/, /\b(food|meals?|beverages?)\b.*\b(attendant|visitor|relative|guest)s?\b/]],
  [10, "LEGGINGS", [/\bleggings?\b/]],
  [11, "LAUNDRY CHARGES", [/\blaundry\b/]],
  [12, "MINERAL WATER", [/\bmineral water\b/, /\bpackaged (drinking )?water\b/]],
  [13, "SANITARY PAD", [/\bsanitary (pad|napkin)s?\b/]],
  [14, "TELEPHONE CHARGES", [/\b(tele)?phone (charges?|calls?|bill)\b/, /\btelephone\b/]],
  [15, "GUEST SERVICES", [/\bguest services?\b/]],
  [16, "CREPE BANDAGE", [/\bcrepe bandage/]],
  [17, "DIAPER OF ANY TYPE", [/\bdiapers?\b/, /\badult diaper/]],
  [18, "EYELET COLLAR", [/\beyelet collar\b/]],
  [19, "SLINGS", [/^slings?\b/, /\b(shoulder|pouch) slings?\b/]],
  [20, "BLOOD GROUPING AND CROSS MATCHING OF DONORS SAMPLES", [/\bdonors?('?s)? (sample|blood grouping|cross ?match)/, /\bcross ?match(ing)? of donors?/]],
  [21, "SERVICE CHARGES WHERE NURSING CHARGE ALSO CHARGED", [/\bservice charges?\b/], "nursing-line-present"],
  [22, "Television Charges", [/\b(television|tv) (charges?|rent)\b/]],
  [23, "SURCHARGES", [/\bsurcharges?\b/]],
  [24, "ATTENDANT CHARGES", [/\battendant (charges?|bed|fee)/]],
  [25, "EXTRA DIET OF PATIENT (OTHER THAN THAT WHICH FORMS PART OF BED CHARGE)", [/\bextra diet\b/, /\badditional diet\b/]],
  [26, "BIRTH CERTIFICATE", [/\bbirth certificate\b/]],
  [27, "CERTIFICATE CHARGES", [/\bcertificate (charges?|fee)\b/]],
  [28, "COURIER CHARGES", [/\bcourier\b/]],
  [29, "CONVEYANCE CHARGES", [/\bconveyance\b/]],
  [30, "MEDICAL CERTIFICATE", [/\bmedical certificate\b/, /\bfitness certificate\b/]],
  [31, "MEDICAL RECORDS", [/\bmedical records?\b/, /\bmrd (charges?|fee)\b/]],
  [32, "PHOTOCOPIES CHARGES", [/\bphoto ?cop(y|ies)\b/, /\bxerox\b/]],
  [33, "MORTUARY CHARGES", [/\bmortuary\b/]],
  [34, "WALKING AIDS CHARGES", [/\bwalking aids?\b/, /\bwalker\b/, /\bcrutch(es)?\b/]],
  [35, "OXYGEN CYLINDER (FOR USAGE OUTSIDE THE HOSPITAL)", [/\boxygen (cylinder|concentrator).*\b(home|outside)\b/, /\bhome oxygen\b/]],
  [36, "SPACER", [/\bspacer\b/]],
  [37, "SPIROMETRE", [/\bspirometer\b/, /\bspirometre\b/, /\bincentive spirometer\b/]],
  [38, "NEBULIZER KIT", [/\bnebuli[sz]er kit\b/]],
  [39, "STEAM INHALER", [/\bsteam inhaler\b/, /\bsteam vapori[sz]er\b/]],
  [40, "ARMSLING", [/\barm ?sling\b/]],
  [41, "THERMOMETER", [/\bthermometer\b/]],
  [42, "CERVICAL COLLAR", [/\bcervical collar\b/, /\bneck collar\b/]],
  [43, "SPLINT", [/\bsplints?\b/]],
  [44, "DIABETIC FOOT WEAR", [/\bdiabetic (foot ?wear|footwear|shoes?|slippers?)\b/]],
  [45, "KNEE BRACES (LONG/ SHORT/ HINGED)", [/\bknee (brace|support)s?\b/, /\bknee cap (brace|support)s?\b/]],
  [46, "KNEE IMMOBILIZER/SHOULDER IMMOBILIZER", [/\b(knee|shoulder) immobili[sz]er\b/]],
  [47, "LUMBO SACRAL BELT", [/\blumbo ?sacral belt\b/, /\bls belt\b/]],
  [48, "NIMBUS BED OR WATER OR AIR BED CHARGES", [/\b(nimbus|water|air) bed\b/, /\bair mattress\b/]],
  [49, "AMBULANCE COLLAR", [/\bambulance collar\b/]],
  [50, "AMBULANCE EQUIPMENT", [/\bambulance equipment\b/]],
  [51, "ABDOMINAL BINDER", [/\babdominal binder\b/, /\babdomen binder\b/]],
  [52, "PRIVATE NURSES CHARGES- SPECIAL NURSING CHARGES", [/\bprivate nurs(e|es|ing)\b/, /\bspecial nursing\b/]],
  [53, "SUGAR FREE Tablets", [/\bsugar ?free\b/]],
  [54, "CREAMS POWDERS LOTIONS (Toiletries are not payable, only prescribed medical pharmaceuticals payable)", [/\btoiletr(y|ies)\b/, /\b(talcum|baby) powder\b/, /\bbody lotion\b/, /\bmoisturi[sz](er|ing)\b/, /\bcold cream\b/]],
  [55, "ECG ELECTRODES", [/\becg electrodes?\b/, /\belectrodes? \(?ecg\)?/]],
  [56, "GLOVES", [/\bgloves?\b/]],
  [57, "NEBULISATION KIT", [/\bnebuli[sz]ation kit\b/]],
  [58, "ANY KIT WITH NO DETAILS MENTIONED [DELIVERY KIT, ORTHOKIT, RECOVERY KIT, ETC]", [/\b(delivery|ortho|recovery|misc|miscellaneous|general|surgical) ?kit\b/]],
  [59, "KIDNEY TRAY", [/\bkidney tray\b/]],
  [60, "MASK", [/\b(n95|n-95|surgical|disposable|3 ?ply|triple layer)? ?masks?\b(?! airway)/]],
  [61, "OUNCE GLASS", [/\bounce glass\b/]],
  [62, "OXYGEN MASK", [/\boxygen mask\b/, /\bo2 mask\b/]],
  [63, "PELVIC TRACTION BELT", [/\bpelvic traction\b/]],
  [64, "PAN CAN", [/\bpan can\b/]],
  [65, "TROLLY COVER", [/\btrolle?y cover\b/]],
  [66, "UROMETER, URINE JUG", [/\burometer\b/, /\burine jug\b/]],
  [67, "AMBULANCE", [/\bambulance\b/]],
  [68, "VASOFIX SAFETY", [/\bvasofix\b/]],
];

const L2: Row[] = [
  [1, "BABY CHARGES (UNLESS SPECIFIED/INDICATED)", [/\bbaby charges?\b/]],
  [2, "HAND WASH", [/\bhand ?wash\b/]],
  [3, "SHOE COVER", [/\bshoe covers?\b/]],
  [4, "CAPS", [/\b(surgical|bouffant|head|disposable|ot) caps?\b/]],
  [5, "CRADLE CHARGES", [/\bcradle\b/]],
  [6, "COMB", [/\bcomb\b/]],
  [7, "EAU-DE-COLOGNE / ROOM FRESHNERS", [/\beau[- ]de[- ]cologne\b/, /\broom fresh(e)?ners?\b/, /\bair fresh(e)?ners?\b/]],
  [8, "FOOT COVER", [/\bfoot covers?\b/]],
  [9, "GOWN", [/\bgowns?\b/]],
  [10, "SLIPPERS", [/\bslippers?\b/]],
  [11, "TISSUE PAPER", [/\btissue (paper|roll|box)\b/, /\b(facial|paper) tissues?\b/]],
  [12, "TOOTH PASTE", [/\btooth ?paste\b/]],
  [13, "TOOTH BRUSH", [/\btooth ?brush\b/]],
  [14, "BED PAN", [/\bbed ?pan\b/]],
  [15, "FACE MASK", [/\bface masks?\b/]],
  [16, "FLEXI MASK", [/\bflexi masks?\b/]],
  [17, "HAND HOLDER", [/\bhand holder\b/]],
  [18, "SPUTUM CUP", [/\bsputum (cup|container|mug)\b/]],
  [19, "DISINFECTANT LOTIONS", [/\bdisinfectant lotions?\b/]],
  [20, "LUXURY TAX", [/\bluxury tax\b/]],
  [21, "HVAC", [/\bhvac\b/]],
  [22, "HOUSE KEEPING CHARGES", [/\bhouse ?keeping\b/]],
  [23, "AIR CONDITIONER CHARGES", [/\bair condition(er|ing)? charges?\b/, /\bac charges?\b/]],
  [24, "IM IV INJECTION CHARGES", [/\b(im|iv|im ?\/ ?iv|iv ?\/ ?im|im iv)? ?injection (charges?|fee)\b/]],
  [25, "CLEAN SHEET", [/\bclean sheets?\b/, /\bbed ?sheets?\b/, /\blinen\b/]],
  [26, "BLANKET/WARMER BLANKET", [/\bblankets?\b/]],
  [27, "ADMISSION KIT", [/\badmission kit\b/]],
  [28, "DIABETIC CHART CHARGES", [/\bdiabetic chart\b/]],
  [29, "DOCUMENTATION CHARGES / ADMINISTRATIVE EXPENSES", [/\bdocumentation\b/, /\badministrative (charges?|expenses?|fee)\b/, /\badmin (charges?|fee)\b/]],
  [30, "DISCHARGE PROCEDURE CHARGES", [/\bdischarge (procedure|processing|charges?|fee)\b/]],
  [31, "DAILY CHART CHARGES", [/\bdaily chart\b/]],
  [32, "ENTRANCE PASS / VISITORS PASS CHARGES", [/\b(entrance|visitors?|visitor's|gate) pass\b/]],
  [33, "EXPENSES RELATED TO PRESCRIPTION ON DISCHARGE", [/\bdischarge (medicines?|medications?|prescriptions?|drugs?)\b/, /\btake ?home (medicines?|drugs?)\b/]],
  [34, "FILE OPENING CHARGES", [/\bfile (opening|charges?)\b/]],
  [35, "INCIDENTAL EXPENSES / MISC. CHARGES (NOT EXPLAINED)", [/\bincidental\b/, /^misc\.?( charges?)?$/, /^miscellaneous( charges?)?$/, /\bsundry\b/]],
  [36, "PATIENT IDENTIFICATION BAND / NAME TAG", [/\b(identification|id|identity) band\b/, /\bname tag\b/, /\bwrist ?band\b/]],
  [37, "PULSEOXYMETER CHARGES", [/\bpulse ?ox(i|y)meter\b/]],
];

const L3: Row[] = [
  [1, "HAIR REMOVAL CREAM", [/\bhair remov(al|er)\b/]],
  [2, "DISPOSABLES RAZORS CHARGES (for site preparations)", [/\brazors?\b/]],
  [3, "EYE PAD", [/\beye pads?\b/]],
  [4, "EYE SHEILD", [/\beye shi?e?ld\b/, /\beye sheild\b/]],
  [5, "CAMERA COVER", [/\bcamera covers?\b/]],
  [6, "DVD, CD CHARGES", [/\bdvd( charges?| copy)?\b/, /\bcd\b(?! ?[0-9])( charges?| copy)?/]],
  [7, "GAUSE SOFT", [/\bgause\b/]],
  [8, "GAUZE", [/\bgauze\b/]],
  [9, "WARD AND THEATRE BOOKING CHARGES", [/\b(ward|theatre|theater|ot) booking\b/]],
  [10, "ARTHROSCOPY AND ENDOSCOPY INSTRUMENTS", [/\b(arthroscopy|endoscopy) instruments?\b/]],
  [11, "MICROSCOPE COVER", [/\bmicroscope (cover|drape)\b/]],
  [12, "SURGICAL BLADES, HARMONICSCALPEL,SHAVER", [/\bsurgical blades?\b/, /\bharmonic ?scalpel\b/, /\bshaver\b/, /\bblade no\b/]],
  [13, "SURGICAL DRILL", [/\bsurgical drill\b/, /\bdrill bit\b/]],
  [14, "EYE KIT", [/\beye kit\b/]],
  [15, "EYE DRAPE", [/\beye drape\b/]],
  [16, "X-RAY FILM", [/\bx-?ray films?\b/]],
  [17, "BOYLES APPARATUS CHARGES", [/\bboyle'?s? apparatus\b/]],
  [18, "COTTON", [/\bcotton( roll| wool| pad)?\b/]],
  [19, "COTTON BANDAGE", [/\bcotton bandage\b/, /\broller bandage\b/]],
  [20, "SURGICAL TAPE", [/\bsurgical tape\b/, /\bmicropore\b/, /\btranspore\b/, /\badhesive tape\b/]],
  [21, "APRON", [/\baprons?\b/]],
  [22, "TORNIQUET", [/\bto(u)?rni(qu|k)et\b/]],
  [23, "ORTHOBUNDLE, GYNAEC BUNDLE", [/\bortho ?bundle\b/, /\bgyn(a)?ec ?bundle\b/]],
];

const L4: Row[] = [
  [1, "ADMISSION/REGISTRATION CHARGES", [/\b(admission|registration) (charges?|fees?)\b/, /\badmission (and|&|\/) registration\b/, /^(admission|registration)$/]],
  [2, "HOSPITALISATION FOR EVALUATION/ DIAGNOSTIC PURPOSE", [/\bhospitali[sz]ation for (evaluation|diagnostic)/]],
  [3, "URINE CONTAINER", [/\burine (container|collection container)\b/]],
  [4, "BLOOD RESERVATION CHARGES AND ANTE NATAL BOOKING CHARGES", [/\bblood reservation\b/, /\bante ?natal booking\b/]],
  [5, "BIPAP MACHINE", [/\bbipap\b/]],
  [6, "CPAP/ CAPD EQUIPMENTS", [/\bcpap\b/, /\bcapd\b/]],
  [7, "INFUSION PUMP– COST", [/\binfusion pump\b/, /\bsyringe pump\b/]],
  [8, "HYDROGEN PEROXIDE\\SPIRIT\\ DISINFECTANTS ETC", [/\bhydrogen peroxide\b/, /\bsurgical spirit\b/, /^spirit\b/, /\bdisinfectants?\b/]],
  [9, "NUTRITION PLANNING CHARGES - DIETICIAN CHARGES- DIET CHARGES", [/\bdieti(c|t)ian\b/, /\bnutrition (planning|charges?|consult)/, /\bdiet (charges?|consultation)\b/]],
  [10, "HIV KIT", [/\bhiv kit\b/]],
  [11, "ANTISEPTIC MOUTHWASH", [/\bmouth ?wash\b/]],
  [12, "LOZENGES", [/\blozenges?\b/]],
  [13, "MOUTH PAINT", [/\bmouth paint\b/]],
  [14, "VACCINATION CHARGES", [/\bvaccination\b/]],
  [15, "ALCOHOL SWABES", [/\balcohol swabs?\b/, /\bswabes\b/, /\bspirit swabs?\b/]],
  [16, "SCRUB SOLUTION/STERILLIUM", [/\bscrub solution\b/, /\bsterill?ium\b/, /\bhand rub\b/, /\bsanitizer\b/, /\bsanitiser\b/]],
  [17, "Glucometer& Strips", [/\bglucometer\b/, /\bglucose (test )?strips?\b/, /\bgrbs strips?\b/]],
  [18, "URINE BAG", [/\burine (bag|collection bag)\b/, /\buro ?bag\b/]],
];

function build(list: ListNumber, rows: Row[]): StandardItem[] {
  return rows.map(([serial, name, patterns, condition]) => ({
    id: `L${list}-${String(serial).padStart(2, "0")}`,
    list,
    serial,
    name,
    patterns,
    ...(condition ? { condition } : {}),
  }));
}

export const STANDARD_ITEMS: readonly StandardItem[] = [
  ...build(1, L1),
  ...build(2, L2),
  ...build(3, L3),
  ...build(4, L4),
];

/** Extra advice for items where the general list advice is not the full story. */
export const ITEM_NOTES: Record<string, string> = {
  "L2-33":
    "If the policy has post-hospitalisation cover, keep the pharmacy bill: these medicines can often be claimed later under that cover.",
  "L1-67": "Check the wording for an ambulance cover clause. If there is one, the ambulance is paid up to its limit.",
};

export const LIST_COUNTS: Record<ListNumber, number> = { 1: L1.length, 2: L2.length, 3: L3.length, 4: L4.length };
