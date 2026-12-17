# Build bench

A fixed set of three builds, run through theprototype's own AI assistant, to answer one question between two
versions of the app: did building with AI get slower, costlier or worse?

| build | what the model is asked for |
|---|---|
| `game` | a small game prototype: a ground, a player you move, five coins, a score on screen, "You win!" |
| `logic` | game logic from flow nodes on a prepared scene: a Button that opens a Door and lights a Lamp, and reverses on the next click |
| `prop` | a 3D prop: a treasure chest with a rounded lid, bands, a lock and handles, grouped as one object |

The prompts, the prepared scenes and the checklists are in [`builds.cjs`](builds.cjs). They are the yardstick: a
changed prompt or check makes old and new numbers incomparable, so `SET_VERSION` goes up with every change and
numbers are compared only inside one version.

## What is measured, per build

- **wall time**, from sending the prompt to the assistant going idle
- **model calls** and **tool calls**
- **tokens in / out**, read from the provider's own answers (cached input is counted in, and listed apart)
- **errors**: failed requests, tool calls that answered with an error, error lines in the chat
- **score 0-7**: a written checklist, checked from the finished scene (objects with their world boxes, the flow
  graphs, the HUD, the app's own `validate_scene`). Every point prints its reason, so a person can check it against
  `scene.json` and the picture (`screen.png`).

Each build starts in a fresh page with an empty scene. The model gets the prompt once; if it stops without the word
DONE it is told to continue, at most twice. Run every build at least three times and read the median with its
spread: one run of one model moves by a point and by tens of percent in time.

## Run it

You need a checkout of [theprototype-app/core](https://github.com/theprototype-app/core) at the version you
measure, with `npm ci` done and its dev server running (`npm run dev`), and an API key for the model in a file.

```
APP_URL=https://localhost:5173/ node tools/build-bench/bench.cjs /path/to/core \
  --model claude-haiku-5-5 --key-file /path/to/key --runs 3 --out out/v1.99.1 --label v1.99.1
node tools/build-bench/summarize.cjs out/v1.99.1
```

- `--preset anthropic` (the default), `gemini`, `grok`, or `--base-url http://192.0.2.10:8000/v1` for any
  OpenAI-compatible server (that address is a placeholder).
- `--builds game,prop` runs a part of the set; `--price-in 1 --price-out 5` (per million tokens) adds a cost column.
- The key is read by the script and put on each request on its way out of the browser. It is never stored in the
  page, written to a result or shown in a picture.
- `rescore.cjs <out-dir>` scores saved runs again after a checklist fix, without calling a model.

`results.jsonl` holds one line per run; `<build>-r<n>/` holds `result.json`, `scene.json` and `screen.png`.

## Edit and commands sets

Beside the three builds, two sets of short tasks start from one fixed scene (a small room: a table, a chair, a ball,
four crates, a door with a button and a sign, a lamp grouped from a pole, a shade and a bulb), made through the app's
own tools before the prompt. They live in [`sets.cjs`](sets.cjs), with their own `SET_VERSION`.

| set | task | what the model is asked for |
|---|---|---|
| `edit` | `move` | move the Chair 2 m along +X, nothing else |
| `edit` | `rename` | rename the red ball to Beach Ball |
| `edit` | `recolor` | paint all four crates green |
| `edit` | `logic` | flow nodes on the existing scene: clicking the Button hides the Sign, clicking again shows it |
| `edit` | `swap` | swap the Lamp's cone shade for a sphere of the same size, in the group, same name |
| `commands` | `play` | start Play, then stop it |
| `commands` | `undo` | take back the assistant's last two changes with undo, then read the undo history |
| `commands` | `photo` | take a picture of the scene, then rename the Sign so it shows it looked |
| `commands` | `list` | count the crates by reading the scene, write the count on the Sign |
| `commands` | `select` | select the Chair and the Table in the editor |

Every point is read from the state the run leaves: objects (by uuid, with their world boxes, names and colours),
graphs, the selection, whether Play ran (watched while the task runs), and the app's own log of the tool calls
(an undo call and a photo call that answered without an error). Every task also checks that nothing
else changed. The model's words are never scored.

```
APP_URL=https://localhost:5173/ node tools/build-bench/bench.cjs /path/to/core --set edit \
  --preset custom --base-url http://192.0.2.10:8000/v1 --model my-model --add-cors 1 --runs 3 --out out/edit-v2.0.0 --label v2.0.0
```

- Some tools ask the person first (Play does). In these sets the harness answers the ask card "This time", as the
  person would; `asks_answered` in the row counts them. The build set never answers.
- `--oracle 1` runs worked steps instead of a model: every task with steps scores full marks on 2.0.0 and 1.99.1,
  which proves the checks (`logic` has no steps; on 2.0.0 the app's own assistant has no photo tool, so `photo`
  scores 2 of 3 there).
- `run-sets.sh` runs both sets on two app versions in one command and prints the tables and the tool errors.
- `--set village` is a bigger scene (about 50 objects, nested groups, parts that share a name) with 7 tasks, in
  [`sets-village.cjs`](sets-village.cjs); `--examples <file>` puts worked tool-call examples before the first prompt
  ([`examples-2.0.0.txt`](examples-2.0.0.txt)).

### Tool errors per call

Every run of every set (the build set too) writes `calls.jsonl`: one line per tool call with the tool, the
arguments and the error it answered with. `errors.cjs <out-dir> ...` groups the failed calls by tool, the argument
keys sent and the first words of the error, so the tool and argument a model gets wrong most is one table.

## Connector mode

`connector.cjs` runs the same builds through the app's connector instead of its own assistant, so no API key is
used: the agent is Claude Code on your own subscription.

- **The agent** is a fresh interactive Claude Code session per build (`window.cjs` starts it in its own tmux
  session), in a small folder whose only connector is the app's. It is never `claude -p`.
- **The tokens** come from that session's transcript (`transcript.cjs`): one usage per model message, summed
  (in, cache read, cache write, out). Calls to the connector's tools are counted apart from other tool calls.
- **The score** is the unchanged checklist, read by a second page that joins the session the connector builds in.
  The person hosting that session lets the page in, with edit rights.

```
TP_BENCH_SESSION=... node tools/build-bench/connector.cjs /path/to/core \
  --site https://theprototype.app/ --agent-dir /path/to/small-folder --runs 3 --out out/connector --label v2.0.0
```

- `TP_BENCH_INVITE=<invite link>` in place of `TP_BENCH_SESSION` joins with an invite made on the host (edit rights):
  nobody has to let the page in. Revoke the invite after the run.
- The session or invite is read from the environment only. It is never an argument, never printed, and it is cut
  out of every file the script writes. Set it without typing it into a shell history.
- `--agent-args "--tools ToolSearch"` (the default) leaves Claude Code only its tool search, which it needs to
  load the connector's tools. `--server <text>` names the connector when the folder has more than one.
- `--set edit|commands|village|heldout --builds <task ids>` runs a few tasks of a task set (sets.cjs) on its fixed start
  scene. Checks that read the call log use the agent window's transcript; the play and select tasks need the person's
  tab state and are not scored in this mode. Rows carry `set_name`, `level` and `reference: true` (a Claude-class
  reference row, never ranked against local models).
- `--no-join 1` measures time and tokens without a score. `--agent none` runs only the scorer page (a check of
  the setup, expect start scenes and low scores).
- The connector offers the physics tools whatever the provider setting says (the app's own assistant has them off
  by default), one more reason the two modes are not one table.
- Rows carry `mode: "connector"`. Do not mix them with `bench.cjs` rows in one table: the agent, its system
  prompt and its tool list differ, and tokens in include whatever else the Claude Code session loads (other
  connectors of the account, folder instructions). Say what the session could see beside any table.

- `--agent external` uses a window that is already open as the agent: at each `AGENT-READY <row> <prompt.txt>` line
  that window reads the task, builds through its own connector and writes one word (`DONE`) into `<row>/agent-done`.
  `--transcript <file.jsonl>` gives its tokens: the part of that transcript between the two times. Every call then
  carries the window's own earlier context, so compare two sides of one window, never against fresh-session rows.

### Small set, 1.99.1 vs 2.0 (14 Dec 2026)

game, logic and prop, 1 run each, agent = an open interactive Claude Code window, effort medium.
1.99.1 = theprototype.app; 2.0 = the 2.0 preview build `2.0.0-next+9dc0921f9` (before the last 2.0 changes).

| build | 1.99.1 score | 2.0 score | 1.99.1 calls (tool / model) | 2.0 calls (tool / model) | 1.99.1 tokens in / out | 2.0 tokens in / out | 2.0 time |
|---|---|---|---|---|---|---|---|
| game  | 0/7 | 6/7 | 9 / 8 | 30 / 26 | 789k / 4.2k | 2.58M / 6.9k | 84 s |
| logic | 6/7 | 5/7 | 4 / 3 | 5 / 5   | 356k / 1.0k | 574k / 1.6k  | 18 s |
| prop  | 0/7 | 6/7 | 1 / 2 | 5 / 7   | 243k / 1.0k | 849k / 2.5k  | 24 s |

- **Not the same model**: the 1.99.1 side ran on Claude Fable 5.2, the 2.0 side on Claude Opus 5.5 (two windows).
  Read the scores as "can it build at all", not as a model or version ranking. Tokens in are almost all cache reads of
  the window's own context (98 to 99 %).
- **Why 1.99.1 built nothing in game and prop**: Claude Code sends a tool field whose schema has no `type` as JSON
  text. 1.99.1 refused those fields (`expected array, got string`), so no object could be made. 2.0 turns that text
  back into the list (every 2.0 answer says `coerced: objects: JSON text -> array`) and every call went through:
  0 tool errors on the 2.0 side.
- **The 2.0 NOs are not the builds**:
  - game `rules`: the app's own `run validate` flags the 5 coin pickups as "nothing wired into it" although
    "Collect on touch" needs no wire (its own card says so), and a Compare value node as acting on nothing. App issue.
  - logic `nodes-only` and `toggle`, prop `one-object`: the reset between rows left the previous row behind (the
    game row's nodes, including a library Compare node counted as code; the logic row's Door and Button). Fixed in
    `connector.cjs` (the reset now uses the app's full clear); the next run shows whether it holds.
  - Apart from those, each 2.0 build had every part its checks ask for.

## Comparing two versions

Same set version, same model, same provider settings, three or more runs each. A version passes when, per build,
its median time and tokens are not above the other's within the spread, and its median score is not lower.

## Limits

- The score checks what was built, not how it plays: nobody presses the Button or walks into a coin. The picture
  and `scene.json` are there for that.
- The app's default provider settings are used (physics tools off), as a person gets them.
- The picture is the view the page opened with; a small build is small in it.

## Wave 2: pictures, scene quality, process metrics, rigor

One command runs every set on both app versions with the same seed and settings:

```
NEW_CORE=/path/core-2.0.0 NEW_URL=https://localhost:5173/ OLD_CORE=/path/core-1.99.1 OLD_URL=https://localhost:5174/ \
  MODEL_FILE=/path/model.gguf tools/build-bench/wave2.sh out/w2 my-model http://127.0.0.1:8080/v1 --no-think 1
```

Settings are in the header of [`wave2.sh`](wave2.sh) (`SETS`, `RUNS`, `SEED`, `TEMPERATURE`, `SIDES`, `WRAP`, `RAW_DIR`, `PRICE_REF`).

**Per run, saved next to `scene.json`**
- `shot-front.png`, `shot-iso.png`, `shot-top.png`: the app's own clean-frame camera (named views framed on the scene's bounds, 800 px), taken after the checks, so the same scene gives the same pictures. The light is the scene's own; the bench never edits the scene it judges. Pictures need a GPU browser: run that step from the remote 4090 slot on the PC (`BUILD_BENCH_REMOTE_ONLY=1`); on a machine without one the row says why instead of a file name.
- `quality.json` ([`quality.cjs`](quality.cjs), also `node quality.cjs <out-dir>` on saved runs): findings, not scores. `floating` (nothing under it above the ground), `sunk`, `overlap` (separate objects sharing over half the smaller one's volume), `scale` (under 2 cm, over 100 m, or a scene wider than 300 m), `empty-groups`, `naming` (default names, repeated sibling names), `hierarchy` (a flat pile), `logic-valid` (the app's own `validate_scene` and node lint). Plus the counts: objects, triangles, materials, draw calls (the renderer's counter when the build exposes it, else visible meshes). The edit sets start from a fixed room whose own parts count as `floating` (a sign on a wall): read the change against the move task, not against zero.
- `play_smoke` (`--play-smoke 1`): Play starts, runs 3 s, page errors are read, Play stops. It says the logic loads and runs without a page error; it does not play the game to its goal.
- `model-calls.jsonl`: start, end, status and tokens of every model call; `calls.jsonl` is the app's tool log.
- `--raw-dir <dir>`: the raw request and answer of every model call. Keep that directory outside the public repo (requests can hold paths).

**Process metrics** ([`process.cjs`](process.cjs)): pass in every run, refused / wrong tool / retries, calls before the first object, tokens per success, seconds per model call, output tokens per second, peak context, and an API-price equivalent from [`prices.json`](prices.json) (computed from the run's tokens, nothing is spent; the prices are filled in by whoever reports, from the vendor's page, and print `-` until then).

**Rigor**: a logged `--seed` shuffles the task order (the same seed on both app versions), one throw-away warm-up call, `--temperature` put on every request, versions pinned in `run-info.json` and every row (model file size and hash, llama.cpp build from the server's `/props`, app tag and commit, harness commit, node and playwright), tasks tagged easy / medium / hard ([`tags.cjs`](tags.cjs)), median and spread in every table, and a HELD-OUT set ([`heldout.cjs`](heldout.cjs), `--set heldout`): five tasks nobody tunes prompts or examples against. If a prompt or example changes after looking at a held-out result, retire that task and say so. Raw per-cell logs stay with the run, not in the repo.

The optional local vision-model score is not built in: the pictures are saved so one can be run over them later without touching a run.

## The comparison and report pages

`docs/compare/` and `docs/report/` are static. Their data comes from the run folders:

    python3 tools/report/build_compare.py docs "<model label>" <cell prefix> <out folder> ...

`docs/report/reference.json` holds the Claude reference row, copied from its page by hand.
