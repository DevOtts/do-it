# Test driver of the pytest adapter (epic A2): runs the plugin's pytest-free core over a JSON request on stdin.
# usage: python -I py-driver.py ADAPTER_DIR   (request {op, ...} on stdin, one JSON answer on stdout)
import json
import os
import sys
import types

sys.dont_write_bytecode = True  # -I ignores PYTHONDONTWRITEBYTECODE; a __pycache__ in the adapter directory would change every gate digest
sys.path.insert(0, sys.argv[1])
import do_it_gate as g  # noqa: E402

req = json.load(sys.stdin)
op = req["op"]


def out(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=True))


if op == "rows":
    lines = [g.row_line(r) for r in req["rows"]]
    out({"lines": lines, "crcs": [json.loads(l)["crc"] for l in lines]})
elif op == "compose":
    c = g.compose_key(["\t".join(l) for l in req["spine"]], req["adapter"])
    out({"key": c["key"], "manifest": c["manifest"]})
elif op == "closure":
    repo = os.path.realpath(req["repo"])
    c = g.Closure(repo, req.get("wide_pattern"))
    res = {}
    for f in req["files"]:
        r = c.of(os.path.join(repo, f))
        res[f] = {"members": sorted(os.path.relpath(m, repo).replace(os.sep, "/") for m in r["members"]), "wide": r["wide"],
                  "unknown": r["unknown"], "unresolved": r["unresolved"], "error": r["error"]}
    out(res)
elif op == "keys":
    repo = os.path.realpath(req["repo"])
    keys = g.build_keys(req["files"], repo, req["manifest"], req.get("runner") or {"name": "pytest", "version": "7.4.4", "argv": []},
                        req.get("collect_failed") or [])
    out(keys)
elif op == "runner_line":
    out({"line": g.runner_line("pytest", req["version"], req["argv"])})
elif op == "synth":
    # Drive the controller aggregator without pytest: reports are plain objects. req: {manifest_file, rootdir, repo, ids, reports}
    info = g.load_manifest({}, req["manifest_file"])
    gate = g.Gate(info, req["rootdir"], True, {"name": "pytest", "version": "7.4.4", "argv": req.get("argv", [])}, env={}, cwd=req["repo"], say=lambda m: sys.stderr.write(m + "\n"))
    gate.on_collected(req["ids"], req["token"])
    for step in req["steps"]:
        if "edit" in step:
            with open(os.path.join(req["repo"], step["edit"]), "a", encoding="utf-8") as fh:
                fh.write(step.get("text", "\n# edited\n"))
            continue
        if "start" in step:
            gate.on_logstart(step["start"])
            continue
        r = types.SimpleNamespace(nodeid=step["nodeid"], when=step["when"], outcome=step["outcome"], duration=step.get("duration", 0.01))
        gate.on_logreport(r)
    rep = gate.write_report(0)
    own = []
    for f, entry in sorted((gate.keys or {}).items()):
        if entry.get("unknown"):
            continue
        rl = g.runner_line(gate.runner.get("name", "pytest"), gate.runner.get("version", "-"), gate.runner.get("argv", []))
        own.append({"file": f, "key": g.compose_key(gate.manifest["lines"], g.adapter_lines_of(gate.manifest, rl, entry, gate.unclaimed))["key"]})
    out({"reasons": gate.reasons, "report": rep, "own": own})
elif op == "select":
    # the selection phase alone: keys.json, one decide call, the run list. req: {manifest_file, repo, files, env, token}
    info = g.load_manifest({}, req["manifest_file"])
    gate = g.Gate(info, req["repo"], True, {"name": "pytest", "version": "7.4.4", "argv": []}, env=req["env"], cwd=req["repo"], say=lambda m: sys.stderr.write(m + "\n"))
    res = gate.select_files(req["files"], req.get("token", "t"), timeout_s=5)
    out({"selection": res, "keys": g.read_json(os.path.join(info["dir"], "keys.json"))})
else:
    raise SystemExit("unknown op " + op)
