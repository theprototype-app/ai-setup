#!/usr/bin/env python3
"""Build the static data for docs/compare and docs/report from wave 2 run folders.

usage: build_compare.py OUT_DOCS_DIR MODEL_LABEL PREFIX RUN_ROOT [MODEL_LABEL PREFIX RUN_ROOT ...]

PREFIX picks the cell folders of one model ("" for all). The same label may be
given for several roots: their runs are pooled. Cells without a done file are skipped.

RUN_ROOT holds one folder per cell, named <anything>-<set>-v<version>, each with
results.jsonl and per run folders <task>-r<n> (scene.json, shot-*.png, quality.json).
Per task and version the run with the median score is shown (ties: lowest run number).
Writes docs/compare/data/index.json (with per case aggregates for docs/report)
plus a small scene and the 3 shots per case.
"""
import json, os, re, shutil, sys, statistics

def lite(scene):
    out = []
    for o in scene.get("objects", []):
        if not o.get("box"):
            continue
        out.append({"n": o.get("name", ""), "b": [[round(v, 3) for v in p] for p in o["box"]],
                    "g": (o.get("geo") or "Box").replace("Geometry", ""), "c": o.get("color") or "#888888",
                    "v": 1 if o.get("visible", True) else 0})
    return out

def med(xs):
    xs = [x for x in xs if x is not None]
    return round(statistics.median(xs), 1) if xs else None

def main(argv):
    docs, rest = argv[1], argv[2:]
    data = os.path.join(docs, "compare", "data")
    shutil.rmtree(data, ignore_errors=True)
    index = {"cases": [], "versions": ["1.99.1", "2.0.0"]}
    pool = {}
    for label, prefix, root in zip(rest[::3], rest[1::3], rest[2::3]):
        for cell in sorted(os.listdir(root)):
            m = re.match(r"(.+)-([a-z]+)-v(\d+\.\d+\.\d+)$", cell)
            cdir = os.path.join(root, cell)
            if not m or not os.path.isdir(cdir) or not cell.startswith(prefix):
                continue
            if not os.path.exists(os.path.join(cdir, "done")):
                print("skipped, no done file:", cdir)
                continue
            with open(os.path.join(cdir, "results.jsonl")) as f:
                for line in f:
                    r = json.loads(line)
                    rdir = os.path.join(cdir, "%s-r%d" % (r["build"], r["run"]))
                    pool.setdefault((label, m.group(2), r["build"], m.group(3)), []).append((r, rdir))
    for (label, sset, task, ver), rows in pool.items():
        rs = [r for r, _ in rows]
        mid = statistics.median_low([r["score"] for r in rs])
        n = sorted((abs(r["score"] - mid), i) for i, r in enumerate(rs))[0][1]
        r, rdir = rows[n]
        mslug = re.sub(r"[^a-z0-9]+", "-", label.lower()).strip("-")
        key = "%s/%s/%s" % (mslug, sset, task)
        case = next((c for c in index["cases"] if c["key"] == key), None)
        if not case:
            case = {"key": key, "model": label, "set": sset, "task": task, "level": r.get("level"), "v": {}}
            index["cases"].append(case)
        dst = os.path.join(data, mslug, sset, task, ver)
        os.makedirs(dst, exist_ok=True)
        entry = {"run": n + 1, "runs": len(rs), "score": r["score"], "of": r["of"],
                 "scores": [x["score"] for x in rs], "wall_s": r.get("wall_s"),
                 "model_calls": r.get("model_calls"), "tool_calls": r.get("tool_calls"),
                 "checks": [{"t": c.get("text"), "ok": bool(c.get("ok"))} for c in r.get("checks", [])],
                 "path": "data/%s/%s/%s/%s/" % (mslug, sset, task, ver),
                 "agg": {"full": sum(1 for x in rs if x["score"] == x["of"]),
                         "med": mid, "lo": min(x["score"] for x in rs), "hi": max(x["score"] for x in rs),
                         "wall_s": med([x.get("wall_s") for x in rs]),
                         "tokens": med([(x.get("tokens_in") or 0) + (x.get("tokens_out") or 0) for x in rs]),
                         "model_calls": med([x.get("model_calls") for x in rs]),
                         "tool_calls": med([x.get("tool_calls") for x in rs]),
                         "errors": sum(sum((x.get("errors") or {}).values()) for x in rs)}}
        try:
            q = json.load(open(os.path.join(rdir, "quality.json")))
            entry["flags"] = [f["id"] for f in q.get("flags", []) if not f.get("ok")]
            entry["objects"] = q.get("metrics", {}).get("objects")
            entry["agg"]["objects"] = entry["objects"]
        except FileNotFoundError:
            pass
        try:
            sc = lite(json.load(open(os.path.join(rdir, "scene.json"))))
            with open(os.path.join(dst, "scene.json"), "w") as f:
                json.dump(sc, f, separators=(",", ":"))
            entry["scene"] = len(sc)
        except FileNotFoundError:
            entry["scene"] = 0
        entry["shots"] = []
        for shot in ("front", "iso", "top"):
            p = os.path.join(rdir, "shot-%s.png" % shot)
            if os.path.exists(p):
                shutil.copyfile(p, os.path.join(dst, shot + ".png"))
                entry["shots"].append(shot)
        case["v"][ver] = entry
    index["cases"].sort(key=lambda c: c["key"])
    with open(os.path.join(data, "index.json"), "w") as f:
        json.dump(index, f, separators=(",", ":"))
    print(len(index["cases"]), "cases")

main(sys.argv)
