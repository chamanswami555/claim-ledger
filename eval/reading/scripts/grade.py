"""Grade saved runs against the hand labels.

usage: python3 scripts/grade.py EXPECTED_JSON RUNS_DIR
  EXPECTED_JSON  expected_new_india.json or expected_oriental.json
"""
import json, sys, re, glob, os, pathlib

HERE = pathlib.Path(__file__).resolve().parent.parent


def words(s):
    return set(re.findall(r"[a-z]+", s.lower()))


def main():
    exp = json.loads(pathlib.Path(sys.argv[1]).read_text())
    exp = exp.get("payouts", exp)
    for f in sorted(glob.glob(f"{sys.argv[2]}/*.ndjson")):
        key, fmt = os.path.basename(f).split(".")[:2]
        lab = json.loads((HERE / f"{key}.labels.json").read_text())
        evs = [json.loads(line) for line in open(f) if line.strip() and not line.startswith("#")]
        r = [e for e in evs if e.get("type") == "result"][-1]["result"]
        got = r["bill"]["lines"]
        used, amounts, heads, days, days_n, notes = set(), 0, 0, 0, 0, []
        for want in lab["lines"]:
            cands = [i for i, g in enumerate(got) if i not in used and abs(g["amount"] - want["amount"]) < 0.005]
            if not cands:
                notes.append(f"missing: {want['description']} {want['amount']}")
                continue
            i = max(cands, key=lambda i: len(words(got[i]["description"]) & words(want["description"])))
            used.add(i)
            amounts += 1
            if got[i]["category"] in want["heads"]:
                heads += 1
            else:
                notes.append(f"head: {want['description']} read as {got[i]['category']}")
            if "days" in want:
                days_n += 1
                days += got[i].get("days") == want["days"]
        notes += [f"extra line: {g['description']} {g['amount']}" for i, g in enumerate(got) if i not in used]
        s, checks, n = r["settlement"], r["clauseChecks"], len(lab["lines"])
        print(json.dumps({"run": f"{key}.{fmt}", "lines": f"{amounts}/{n}", "heads": f"{heads}/{n}", "days": f"{days}/{days_n}",
                          "total_ok": s["billTotalPaise"] / 100 == lab["total"], "payable": s["payablePaise"] / 100, "expected": exp[key]["payable"],
                          "quotes": f"{sum(c['verified'] for c in checks)}/{len(checks)}", "notes": notes}))


if __name__ == "__main__":
    main()
