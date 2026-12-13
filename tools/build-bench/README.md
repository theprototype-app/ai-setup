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

## Comparing two versions

Same set version, same model, same provider settings, three or more runs each. A version passes when, per build,
its median time and tokens are not above the other's within the spread, and its median score is not lower.

## Limits

- The score checks what was built, not how it plays: nobody presses the Button or walks into a coin. The picture
  and `scene.json` are there for that.
- The app's default provider settings are used (physics tools off), as a person gets them.
- The picture is the view the page opened with; a small build is small in it.
