"""Make three unseen synthetic hospital bills with hand labels, as HTML (printed to PDF and images later)."""
import json, sys, html
out = sys.argv[1]
# Each line: (description, qty, rate or None, amount, allowed heads, days or None)
BILLS = {
 "appendix": {
  "hospital": "Sample City Hospital, Nagpur",
  "header": [("Patient", "R. Deshmukh"), ("UHID", "SCH-224518"), ("Admitted", "02-11-2026"), ("Discharged", "05-11-2026"), ("Procedure", "Laparoscopic appendectomy")],
  "layout": "flat",
  "lines": [
   ("Room rent - Semi private (3 days @ 4,500)", 3, 4500, 13500, ["room"], 3),
   ("Nursing charges (3 days @ 800)", 3, 800, 2400, ["nursing"], None),
   ("Surgeon fee - Laparoscopic appendectomy", 1, None, 35000, ["surgeon_fees"], None),
   ("Anaesthetist fee", 1, None, 9000, ["anaesthetist_fees"], None),
   ("Assistant surgeon fee", 1, None, 7000, ["surgeon_fees"], None),
   ("OT charges (2 hours)", 1, None, 18000, ["ot_charges"], None),
   ("Laparoscopy equipment charges", 1, None, 6500, ["ot_charges", "procedure_charges"], None),
   ("Consultant visits (5 visits @ 700)", 5, 700, 3500, ["doctor_fees"], None),
   ("Pharmacy - medicines", 1, None, 14250, ["pharmacy"], None),
   ("IV fluids and IV sets", 1, None, 2180, ["pharmacy", "consumables"], None),
   ("CBC", 1, None, 350, ["diagnostics"], None),
   ("Ultrasound abdomen", 1, None, 1800, ["diagnostics"], None),
   ("C-reactive protein (CRP)", 1, None, 600, ["diagnostics"], None),
   ("Histopathology", 1, None, 1500, ["diagnostics"], None),
   ("Surgical gloves x 30", 30, 50, 1500, ["consumables"], None),
   ("Disposable gown x 4", 4, 300, 1200, ["consumables"], None),
   ("Admission kit", 1, None, 950, ["consumables", "other"], None),
   ("Registration fee", 1, None, 300, ["other"], None),
   ("Diet charges (3 days)", 3, 500, 1500, ["other"], None),
   ("Medical records charges", 1, None, 250, ["other"], None),
  ],
  "after": [("Advance paid", 20000)],
 },
 "pneumonia": {
  "hospital": "Sample Care Hospital, Jaipur",
  "header": [("Patient", "S. Meena"), ("IP No", "IP/26/08812"), ("Admitted", "10-10-2026"), ("Discharged", "15-10-2026"), ("Diagnosis", "Community acquired pneumonia")],
  "layout": "qty",
  "lines": [
   ("ICU charges", 2, 9000, 18000, ["icu"], 2),
   ("Room rent - Single room", 3, 6000, 18000, ["room"], 3),
   ("Nursing charges", 5, 600, 3000, ["nursing"], None),
   ("Pulmonologist visits", 6, 1000, 6000, ["doctor_fees"], None),
   ("Intensivist visits", 2, 1500, 3000, ["doctor_fees"], None),
   ("Pharmacy", 1, 26400, 26400, ["pharmacy"], None),
   ("Oxygen charges (hours)", 40, 150, 6000, ["blood_oxygen"], None),
   ("Nebulization", 10, 200, 2000, ["procedure_charges", "other"], None),
   ("Chest X-ray", 2, 450, 900, ["diagnostics"], None),
   ("CT chest (plain)", 1, 6500, 6500, ["diagnostics"], None),
   ("Blood culture", 1, 1200, 1200, ["diagnostics"], None),
   ("CBC", 3, 400, 1200, ["diagnostics"], None),
   ("Arterial blood gas (ABG)", 4, 900, 3600, ["diagnostics"], None),
   ("Pulse oximeter charges", 5, 200, 1000, ["other"], None),
   ("Nebulizer mask kit", 1, 350, 350, ["consumables"], None),
   ("Examination gloves", 50, 15, 750, ["consumables"], None),
   ("Thermometer", 1, 200, 200, ["consumables"], None),
   ("Attendant bed charges", 5, 300, 1500, ["other"], None),
   ("Ambulance (home to hospital)", 1, 2000, 2000, ["ambulance"], None),
  ],
  "after": [("Amount received", 50000), ("Balance due", None)],
 },
 "gallbladder": {
  "hospital": "Sample Lifeline Hospital, Kochi",
  "header": [("Patient", "A. Thomas"), ("MRN", "LL-77310"), ("Admitted", "21-09-2026"), ("Discharged", "23-09-2026"), ("Procedure", "Laparoscopic cholecystectomy")],
  "layout": "sections",
  "sections": [
   ("Accommodation", [0, 1]), ("Professional fees", [2, 3, 4]), ("Operation theatre", [5, 6]),
   ("Investigations", [7, 8, 9, 10]), ("Pharmacy", [11]), ("Consumables", [12, 13, 14]), ("Other charges", [15, 16, 17]),
  ],
  "lines": [
   ("Room rent - Deluxe room (2 days @ 7,000)", 2, 7000, 14000, ["room"], 2),
   ("Nursing charges (2 days)", 2, 800, 1600, ["nursing"], None),
   ("Surgeon fee", 1, None, 40000, ["surgeon_fees"], None),
   ("Anaesthetist fee", 1, None, 10000, ["anaesthetist_fees"], None),
   ("Physician visits (2 visits)", 2, 800, 1600, ["doctor_fees"], None),
   ("OT charges", 1, None, 20000, ["ot_charges"], None),
   ("Harmonic scalpel charges", 1, None, 8000, ["ot_charges", "procedure_charges", "consumables"], None),
   ("LFT", 1, None, 600, ["diagnostics"], None),
   ("Ultrasound abdomen", 1, None, 1850, ["diagnostics"], None),
   ("ECG", 1, None, 350, ["diagnostics"], None),
   ("X-ray chest PA view", 1, None, 400, ["diagnostics"], None),
   ("Medicines and injections", 1, None, 9800, ["pharmacy"], None),
   ("Surgical gloves x 20", 20, 50, 1000, ["consumables"], None),
   ("Face mask x 10", 10, 20, 200, ["consumables"], None),
   ("Hand wash", 1, None, 250, ["consumables", "other"], None),
   ("Registration charges", 1, None, 200, ["other"], None),
   ("Documentation charges", 1, None, 300, ["other"], None),
   ("Food and beverages", 1, None, 900, ["other"], None),
  ],
  "after": [("Advance paid", 30000)],
 },
}
def inr(n):
    s = str(int(n)); last3 = s[-3:]; rest = s[:-3]; parts = []
    while len(rest) > 2: parts.insert(0, rest[-2:]); rest = rest[:-2]
    if rest: parts.insert(0, rest)
    return ",".join(parts + [last3]) + ".00" if parts else last3 + ".00"
CSS = """body{font:13px/1.35 Arial,Helvetica,sans-serif;color:#111;margin:28px 36px;width:760px}
h1{font-size:20px;margin:0}.sub{font-size:11px;color:#333;margin:2px 0 10px}
.hd{display:grid;grid-template-columns:1fr 1fr;gap:2px 24px;border:1px solid #444;padding:8px;margin:8px 0 12px;font-size:12px}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #888;padding:4px 6px;text-align:left}
td.n,th.n{text-align:right;white-space:nowrap}tr.sec td{background:#eee;font-weight:bold}tr.st td{font-style:italic}
tr.tot td{font-weight:bold;border-top:2px solid #111}.ft{margin-top:14px;font-size:11px}"""
for key, b in BILLS.items():
    L = b["lines"]; total = sum(l[3] for l in L)
    rows = []
    def row(i, l):
        d, q, r, a = l[0], l[1], l[2], l[3]
        if b["layout"] == "qty":
            return f"<tr><td>{i}</td><td>{html.escape(d)}</td><td class=n>{q}</td><td class=n>{inr(r)}</td><td class=n>{inr(a)}</td></tr>"
        return f"<tr><td>{i}</td><td>{html.escape(d)}</td><td class=n>{inr(a)}</td></tr>"
    cols = 5 if b["layout"] == "qty" else 3
    head = "<tr><th>S.No</th><th>Particulars</th><th class=n>Qty</th><th class=n>Rate</th><th class=n>Amount (Rs)</th></tr>" if b["layout"] == "qty" else "<tr><th>S.No</th><th>Particulars</th><th class=n>Amount (Rs)</th></tr>"
    if b["layout"] == "sections":
        n = 1
        for name, idx in b["sections"]:
            rows.append(f"<tr class=sec><td colspan={cols}>{name}</td></tr>")
            for i in idx: rows.append(row(n, L[i])); n += 1
            rows.append(f"<tr class=st><td></td><td>Sub total - {name}</td><td class=n>{inr(sum(L[i][3] for i in idx))}</td></tr>")
    else:
        rows = [row(i + 1, l) for i, l in enumerate(L)]
    rows.append(f"<tr class=tot><td></td><td colspan={cols-2}>Gross total</td><td class=n>{inr(total)}</td></tr>")
    paid = 0
    for name, amt in b["after"]:
        if amt is None: amt = total - paid
        else: paid += amt
        rows.append(f"<tr><td></td><td colspan={cols-2}>{name}</td><td class=n>{inr(amt)}</td></tr>")
    hd = "".join(f"<div><b>{k}:</b> {html.escape(v)}</div>" for k, v in b["header"])
    doc = f"""<!DOCTYPE html><html><head><meta charset=utf-8><title>Final bill</title><style>{CSS}</style></head><body>
<h1>{html.escape(b['hospital'])}</h1><div class=sub>Final inpatient bill (sample document made for testing, not a real patient)</div>
<div class=hd>{hd}</div><table>{head}{''.join(rows)}</table>
<div class=ft>Amounts in Indian rupees. This is a computer generated bill.</div></body></html>"""
    open(f"{out}/{key}.html", "w").write(doc)
    labels = {"hospital": b["hospital"], "total": total, "lines": [{"description": l[0], "amount": l[3], "heads": l[4], **({"days": l[5]} if l[5] else {})} for l in L]}
    json.dump(labels, open(f"{out}/{key}.labels.json", "w"), indent=1)
    print(key, len(L), "lines, total", total)
