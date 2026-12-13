# Build bench: Qwen3.8-27B (4-bit) on the 2.0 test build vs 1.99.1

One pass of the [build bench](../tools/build-bench/README.md) (set v1: game, logic, prop) through the app's own
assistant, one local model, same server and settings for both builds.

- Model: `mlx-community/Qwen3.8-27B-4bit`, served by `mlx_lm.server` (temp 0.7, top-p 0.95, `--max-tokens 4096`), Apple silicon Mac.
- Builds: core v1.99.1 (tag), and the first 2.0 test build (branch `lane/20-train-1`, head `1407e1d24`, 128 commits after v1.99.1; its `package.json` still says 1.99.1).
- One run per build, so every cell is a single sample, not a median. Do not read small differences as a trend.
- No `log-triage.hold` was used: the lab's hold stops the served models, so a run that uses the model cannot hold. Background log triage may have shared the machine and added to wall times.
- The bench driver ran with `--add-cors 1` (the local server sends no CORS headers) and `--turn-min 45`.

| build | app | score (of 7) | wall s | model calls | tool calls | tokens in | tokens out | errors (tool + chat) |
|---|---|---|---|---|---|---|---|---|
| game | 1.99.1 | 5 | 797.6 | 36 | 42 | 1225k | 26k | 14 + 19 |
| game | 2.0 train 1 | 0 | 718.4 | 15 | 10 | 493k | 26k | 0 + 4 |
| logic | 1.99.1 | 7 | 298.1 | 17 | 15 | 455k | 9.4k | 2 + 2 |
| logic | 2.0 train 1 | 7 | 113.6 | 8 | 9 | 162k | 3.7k | 1 + 1 |
| prop | 1.99.1 | 0 | 417.1 | 4 | 0 | 60k | 16k | 0 + 3 |
| prop | 2.0 train 1 | 7 | 108.1 | 4 | 3 | 70k | 4.3k | 0 + 0 |

(An early smoke run of logic on the 2.0 build scored 7/7 in 201 s with 7 calls; it is not in the table.)

## Reading it

- **Both 0/7 rows are the model, not the app.** In each, the model spent the server's output cap thinking and ended
  the answer with no text and no tool call (finish reason `length`): twice on the 2.0 game build (empty scene), and
  three times on the 1.99.1 prop build (no tool call made). Each build has one such row, so the scores do not separate them.
- **Where both builds got a real answer** (logic on both, game on 1.99.1 only), the 2.0 build used about half the model calls, tokens in and wall time on logic.
- The 2.0 build's own game score is not measured: its one run was a capped-thinking run. A fair game comparison needs at least 3 runs per cell and a server with a larger output cap.
