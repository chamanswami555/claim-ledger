"""Upload each test bill with a policy PDF to a running Claim Ledger server and save the raw NDJSON reply.

usage: python3 scripts/run.py BASE_URL POLICY_PDF SUM_INSURED OUT_DIR BILL:FORMAT ...
  BASE_URL     for example http://localhost:3000
  BILL         appendix, pneumonia or gallbladder
  FORMAT       pdf (text PDF) or photo (phone-style JPEG)
If the agent asks a question, the script answers it from the hand labels and continues.
A paid run counts against the rate limit: 6 runs per client per 10 minutes.
"""
import json, sys, uuid, time, pathlib, mimetypes, urllib.request, urllib.error

HERE = pathlib.Path(__file__).resolve().parent.parent


def multipart(fields, files):
    b = "----cl" + uuid.uuid4().hex
    parts = [f"--{b}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode() for k, v in fields.items()]
    for k, p in files.items():
        ct = mimetypes.guess_type(str(p))[0] or "application/octet-stream"
        head = f"--{b}\r\nContent-Disposition: form-data; name=\"{k}\"; filename=\"{p.name}\"\r\nContent-Type: {ct}\r\n\r\n"
        parts.append(head.encode() + p.read_bytes() + b"\r\n")
    parts.append(f"--{b}--\r\n".encode())
    return b, b"".join(parts)


def post(base, data, ctype):
    req = urllib.request.Request(base + "/api/analyze", data=data, headers={"content-type": ctype, "content-length": str(len(data))})
    try:
        return 200, urllib.request.urlopen(req, timeout=400).read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def events(text):
    return [json.loads(line) for line in text.splitlines() if line.strip()]


def main():
    base, policy, si, out = sys.argv[1], pathlib.Path(sys.argv[2]), sys.argv[3], pathlib.Path(sys.argv[4])
    out.mkdir(parents=True, exist_ok=True)
    for job in sys.argv[5:]:
        key, fmt = job.split(":")
        bill = HERE / (f"{key}.pdf" if fmt == "pdf" else f"{key}.photo.jpg")
        boundary, body = multipart({"sumInsured": si}, {"billFile": bill, "policyFile": policy})
        t0 = time.time()
        code, raw = post(base, body, "multipart/form-data; boundary=" + boundary)
        evs = events(raw) if code == 200 else []
        asked = [e for e in evs if e.get("type") == "question"]
        if asked:
            labels = json.loads((HERE / f"{key}.labels.json").read_text())
            day_lines = [line for line in labels["lines"] if "days" in line]
            answers = {}
            for q in asked[0]["questions"]:
                answers[q["id"]] = int(si) if q["id"] == "sumInsured" else max(line["days"] for line in day_lines)
            code2, raw2 = post(base, json.dumps({"resume": asked[0]["token"], "answers": answers}).encode(), "application/json")
            raw += "\n#RESUME " + json.dumps(answers) + "\n" + raw2
            evs += events(raw2) if code2 == 200 else []
        (out / f"{key}.{fmt}.ndjson").write_text(raw)
        err = [e["message"] for e in evs if e.get("type") == "error"]
        print(json.dumps({"job": job, "http": code, "seconds": round(time.time() - t0, 1), "asked": [q["id"] for a in asked for q in a["questions"]],
                          "result": any(e.get("type") == "result" for e in evs), "error": err[0] if err else (raw[:200] if code != 200 else None)}), flush=True)


if __name__ == "__main__":
    main()
