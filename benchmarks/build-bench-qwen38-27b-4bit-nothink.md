# Build bench, Qwen3.8-27B 4-bit, thinking off (3 runs per cell)

Rerun of [build-bench-qwen38-27b-4bit.md](build-bench-qwen38-27b-4bit.md) with the model's thinking switched off
(`--no-think 1`), 3 runs per build, on the 2.0 test build (train 1, head 1407e1d24) and on v1.99.1.
Model as served on the Mac (mlx, port 8610), 4-bit, one model at a time. No hold file (it would stop the served
model); log-triage may have shared the machine. Cells are median (lowest - highest). Score is out of 7.

## How thinking was switched off

Probed with one tiny chat call each way. `chat_template_kwargs {"enable_thinking": false}` in the request body is
honoured (no reasoning text, 4 tokens for "17*23"). A `/no_think` line in the system message is not (the model
still thought). The bench uses the first way; `--no-think system` keeps the second as a fallback. Off by default,
and each result row records `no_think`.

## 2.0 test build (v1.99.1-128-g1407e1d24)

| build | score | wall s | model calls | tool calls | tokens in | tokens out | errors |
|---|---|---|---|---|---|---|---|
| game | 4 (2 - 5) | 238.9 (153.7 - 252.4) | 36 (36 - 36) | 39 (18 - 49) | 1079k (912k - 1327k) | 3156 (1909 - 6028) | 22 (14 - 27) |
| logic | 7 (6 - 7) | 170.8 (36.8 - 304.2) | 25 (8 - 36) | 23 (6 - 32) | 722k (152k - 1131k) | 1610 (561 - 2887) | 8 (0 - 10) |
| prop | 6 (2 - 7) | 39.8 (30.8 - 86.6) | 11 (6 - 25) | 10 (5 - 24) | 260k (110k - 791k) | 1090 (897 - 2170) | 0 (0 - 0) |

## v1.99.1

| build | score | wall s | model calls | tool calls | tokens in | tokens out | errors |
|---|---|---|---|---|---|---|---|
| game | 3 (2 - 6) | 226.6 (200.2 - 337.7) | 36 (36 - 36) | 26 (8 - 37) | 1153k (1037k - 1320k) | 3254 (2604 - 3958) | 13 (7 - 18) |
| logic | 7 (7 - 7) | 41.2 (39.8 - 44) | 10 (9 - 11) | 9 (6 - 9) | 206k (171k - 222k) | 667 (640 - 702) | 0 (0 - 2) |
| prop | 4 (3 - 7) | 52 (30.6 - 100.5) | 13 (8 - 17) | 12 (6 - 22) | 307k (135k - 582k) | 1514 (778 - 2942) | 0 (0 - 0) |

## Verdict

- Thinking off fixes the last run's problem: no run was lost to the server's output cap, and every cell now has real scores.
- No clear winner between 2.0 and 1.99.1 on this model. Medians: game 4 vs 3, logic 7 vs 7, prop 6 vs 4, but the spread inside each cell (for example prop 2 - 7 on 2.0, 3 - 7 on 1.99.1) is larger than the gaps, and 3 runs is too few to call them.
- game hits the 36 model-call limit in all 6 runs on both builds: this model does not finish the game build in either, so its score is what it got done by then.
- The earlier finding that 2.0 needs about half the calls and tokens does not hold with thinking off: on logic, 2.0 was slower and noisier (25 calls, 171 s median vs 10 calls, 41 s), driven by two runs with 4 and 5 tool errors and 36 model calls in run 1. On prop the two builds are close.
- Tool errors are higher on 2.0 for game and logic (22 vs 13, 8 vs 0). With 3 runs this is a flag for a follow-up look at which 2.0 tools this model misuses, not a result.
