# ai-bench: benchmark a local model with one command

`aibench.py` takes a small config listing models and their variants (bits, files, runtime), and for each
variant, one at a time:

1. **fetch**: downloads the files from Hugging Face at a pinned revision through your model folder (or finds
   them in your cache), checks sha256, records the revision and the bits per weight;
2. **starts the server** on `127.0.0.1` (llama.cpp `llama-server`, or `mlx_lm.server` on a Mac);
3. **speed**: output and prompt tok/s at 1k / 8k / 32k prompt tokens, time to the first token, peak memory
   (process) and peak VRAM (NVIDIA);
4. **tool map**: 84 short tasks against the app's real agent tools, with the full tool list and the basic one,
   N runs each (the "Tool test" in [../benchmarks/README.md](../benchmarks/README.md));
5. **result**: `result.json` and a markdown row per variant, and `TABLE.md`, a bits-vs-score table over all
   variants;
6. **offload**: keeps the files, deletes them, or moves them to the cache (`offload.after`).

Each step leaves a done marker, so you can stop it at any time and run the same command again to carry on.
Only the standard library of Python 3.9+ is needed; the tool map also needs Node.js 20+ and git.

## Quick start

```sh
cp bench.example.json bench.json         # edit: models, paths
python3 aibench.py run --config bench.json --dry-run   # what it would do; downloads nothing, starts nothing
python3 aibench.py setup-app --config bench.json       # once: theprototype core for the tool map
python3 aibench.py run --config bench.json
python3 aibench.py table --config bench.json           # the table again, from the results
```

Options: `--only KEY,KEY` (a model key or a `model/variant` key), `--steps fetch,speed,toolmap,offload`
(any subset), `--redo STEP` (forget one step's done marker, e.g. `--redo speed` or `--redo toolmap`).

## Config

`bench.example.json` is a complete example. `${VAR}` and `~` are expanded; an unset variable means "use the
default". Relative paths are relative to the config file.

| field | meaning |
|---|---|
| `models_dir` | where the runtime loads models from, and where downloads go. Default `$AI_BENCH_MODELS`, else `~/.cache/ai-bench/models` |
| `cache_dir` | an optional second place to look first (`$AI_BENCH_CACHE`), e.g. a big slow disk. A flat folder of `.gguf` files works too: size and sha256 are still checked |
| `port` | the model server's port on 127.0.0.1 |
| `runtimes.llama.cpp` | `server` (path to `llama-server`, else `$LLAMA_SERVER`, else PATH), `args`, optional `env` |
| `runtimes.mlx-lm` | `python` (a Python with `mlx-lm` installed, else `$MLX_PYTHON`), `args`, optional `env` |
| `speed` | `depths` (prompt tokens), `reps` (median of N), `max_tokens` (reply length) |
| `app` | `core_dir` (a checkout of [theprototype-app/core](https://github.com/theprototype-app/core), 1.94.0 or later), `core_ref` (tag for `setup-app`), `port` for its dev server; `url` to use an app server you run yourself; `wrap` (a command prefix that starts the dev server for you, `{core}` and `{port}` filled in) |
| `toolmap` | `runs` per task, `profiles` (`full`, `basic`), `window_min` (stop after M minutes and let the hold go; the next window carries on), optional `groups` / `cases` to run a subset |
| `hold` | see below |
| `offload.after` | `keep`, `delete` or `move` (to `cache_dir`). Only files this tool downloaded into `models_dir` are touched, and only after every step of that variant is done |
| `gpu_mem_cmd` | a command that prints the GPU memory in use, in MiB; default `nvidia-smi` if found; `none` to skip |
| `models[]` | `key`, `name`, `ctx`, `request` (extra fields for every chat request, e.g. thinking off), `params_b` (billions, only if Hugging Face does not say), `args`, and `variants[]` |
| `variants[]` | `key`, `quant` (a label), `runtime` (`llama.cpp` or `mlx-lm`), `repo`, `revision` (a commit sha; a branch name is resolved and recorded), `file` (llama.cpp: a name or a glob; for a split GGUF a glob that matches every part, the server gets the first) or `files` (a list of globs; mlx-lm takes the whole repo by default). Any model field can be set per variant |

### Holds and pauses

A shared machine often has someone else who needs the GPU or the memory. Every heavy step (server up, speed,
tool map) runs inside a hold:

- `wait_files`: if any of these exists, wait.
- `pause_check`: a command; exit 0 means go on, anything else means wait. It is also checked between tool-map
  tasks: when it says wait, the run stops cleanly, the server goes down, the hold is released, and the tool
  waits and then carries on where it stopped.
- `acquire` / `release`: commands run around each window. `acquire` must exit 0 when the hold is yours (it may
  block until then); `AI_BENCH_HOLD_SECONDS` tells it how long the window may last (`max_hold_min`).
- `retry_s`: how long to wait before asking again.

Examples: a lock tool with "take" and "release" subcommands that exits non-zero while another user holds it
(`"acquire": "my-lock take ai-bench 60"`, `"release": "my-lock release ai-bench"`), a pause file a game launcher writes
(`"wait_files": ["~/gpu-paused"]`), or a script that checks for other GPU jobs.

## What it measures

- **Speed**: every request starts with a different line, so the server cannot reuse a cached prompt.
  Temperature 0, a 256-token reply (llama.cpp is told to ignore the end token so every reply is full length).
  The prompt length is calibrated with the server's own token count. When the server reports its own timings
  (llama.cpp), those are used; otherwise the client clock (time to first token = prompt time).
- **Peak memory**: the largest memory reading of the server and its children (RSS), and the largest total GPU
  memory in use while the server ran (`vram_delta_gib` is that minus what was in use before it started).
  On a Mac, RSS is a lower bound for MLX's unified memory.
- **Tool map**: a headless host page of the app (from your core checkout) opens an empty scene; the app's agent
  package (`tools/agent`, the same bridge a local model gets over MCP) joins it, and the model gets one
  plain-language task at a time, temperature 0.6, at most 8 turns. The host page plays the person: it approves the
  join and presses Allow on every question an AI edit asks (from app 1.94 a clear asks first). A localhost app with
  no `.env` signals through core's local-dev server on port 9001, which the tool starts and stops. A pass is the right tool run without an
  error and the scene checked afterwards. **full** offers every tool; **basic** offers the bridge's
  short family list (`--tools compact`, the default since app 2.0) and the model looks up the rest. The full list is about 64k tokens, so give the model
  a context of at least 96k. Tasks: `toolmap/cases.py`; verdicts: `toolmap/runner.py`.
- **bits per weight** = weight file bytes x 8 / parameters (from Hugging Face, or `params_b`).

## Output

`results/<model>__<variant>/`: `result.json` (revision, files and sha256, runtime version, host OS/GPU, speed,
peak memory, tool map summary, app version), `row.md`, `server.log`, `toolmap/results.jsonl` (every task run).
`results/TABLE.md`:

| model (quant) | bits per weight | file | 1k | 8k | 32k | peak memory | tool map full | tool map basic |
|---|---|---|---|---|---|---|---|---|

with output / prompt tok/s in the 1k / 8k / 32k columns. `python3 toolmap/analyze.py results/<v>/toolmap/results.jsonl`
breaks the misses down (argument shape, hidden tool, other).

Nothing in the results names your machine, your user or your paths, except `server.log` and the absolute
paths kept in the `*.done` markers; share `result.json`, `row.md` and `TABLE.md`.
