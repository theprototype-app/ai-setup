#!/usr/bin/env python3
"""Write models/<name>.md from models.json. Run after editing models.json; --check fails if a page is stale."""
import json, os, sys

HERE = os.path.dirname(os.path.realpath(__file__))
RT = {"llama-cpp": "llama.cpp", "llama-cpp-prism": "llama.cpp, PrismML fork", "mlx-lm": "mlx-lm (Apple silicon)",
      "inkling-mlx": "Inkling loader + thin server (Apple silicon)"}


def page(name, m):
    default = m.get("default") or next(iter(m["variants"]))
    L = ["# %s" % m["title"], "", "<!-- written by gen-pages.py from models.json: edit that file, not this page -->", "",
         "```", "ai-model %s pull" % name, "ai-model %s start      # then: status, health, stop" % name, "```", "",
         "| `--quant` | runtime | files from | download |", "|---|---|---|---|"]
    for q, v in m["variants"].items():
        size = "%.1f GB" % v["size_gb"] if v.get("size_gb") else "see the model page"
        L.append("| `%s`%s | [%s](../runtimes/%s.py) | [%s](https://huggingface.co/%s) `%s` | %s |" % (
            q, " (default)" if q == default and len(m["variants"]) > 1 else "", RT[v["runtime"]],
            v["runtime"].replace("-", "_"), v["repo"], v["repo"], " ".join(v["files"]), size))
    L += ["", "After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is %s."
          % " / ".join(sorted({"`%s`" % (name if v["runtime"].startswith("llama") else v["repo"]) for v in m["variants"].values()}))]
    if any(v["runtime"].startswith("llama") for v in m["variants"].values()):
        L += ["", "llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything "
              "after `--` goes to `llama-server` as it is."]
    if m.get("notes"):
        L += ["", "## Notes", ""] + ["- " + n for n in m["notes"]]
    L += ["", "Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: "
          "[loaders README](../README.md).", ""]
    return "\n".join(L)


models = json.load(open(os.path.join(HERE, "models.json")))["models"]
stale = []
for name, m in models.items():
    path, text = os.path.join(HERE, "models", name + ".md"), page(name, m)
    if "--check" in sys.argv:
        if not os.path.isfile(path) or open(path).read() != text:
            stale.append(name)
    else:
        open(path, "w").write(text)
extra = sorted(set(f[:-3] for f in os.listdir(os.path.join(HERE, "models")) if f.endswith(".md")) - set(models))
if stale or extra:
    sys.exit("stale pages: %s; pages without a model: %s" % (stale, extra))
print("%d pages %s" % (len(models), "checked" if "--check" in sys.argv else "written"))
