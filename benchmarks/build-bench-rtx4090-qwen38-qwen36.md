# Build bench on an RTX 4090: Qwen3.8 27B and Qwen3.6 35B-A3B, app 2.0.0 vs 1.99.1

The [build bench](../tools/build-bench/README.md) (set v1: game, logic, prop) through the app's own assistant, two local
models on one 24 GB NVIDIA card, on the released 2.0.0 and on 1.99.1. Same server and settings for both builds.

- Builds: core tags `v2.0.0` and `v1.99.1`, each on its own dev server. 3 runs per cell (3 builds x 3 runs x 2 apps x 2 models = 36 runs).
- Models (llama.cpp b12969 Linux CUDA build, `--jinja`, flash attention, 64k context, GGUF files from the Windows PC store):
  - Qwen3.8 27B, UD-Q4_K_M, all layers on the card, thinking **off** (`enable_thinking: false` per request).
  - Qwen3.6 35B-A3B, UD-Q4_K_M, 8 expert layers on the CPU (the file does not fit with a 64k context otherwise), thinking **on** (the model's default).
- Why these two: they were the picks of the earlier 4090 speed runs, and both built the whole scene in the Mac runs.
  Qwen4 needs more of the card than a browser leaves, and Gemma 4 scored 1 of 5 on the Mac build.
- The browser that renders the scene ran on the same card (another test slot), so VRAM was nearly full (about 22.5 of 24 GiB)
  and other test runs may have shared the card. Wall times are indicative.
- A cell shows the median, then (lowest - highest) of 3 runs. A run gets at most 3 prompts.
- Score is out of 7, from the bench checklist (see the README of the tool).

## Qwen3.8 27B (thinking off)

| build | app | score | wall s | model calls | tool calls | tokens in | tokens out | errors |
|---|---|---|---|---|---|---|---|---|
| game | 1.99.1 | 5 (5 - 6) | 181 (128 - 240) | 36 (36 - 36) | 35 (31 - 41) | 1176k (1088k - 1512k) | 4.6k | 4 (3 - 16) |
| game | 2.0.0 | 6 (5 - 7) | 166 (147 - 204) | 36 (30 - 36) | 34 (22 - 35) | 1171k (963k - 1215k) | 4.6k | 6 (4 - 10) |
| logic | 1.99.1 | 6 (6 - 7) | 27 (22 - 51) | 9 (7 - 18) | 9 (4 - 18) | 179k (111k - 474k) | 0.5k | 2 (0 - 2) |
| logic | 2.0.0 | 5 (5 - 7) | 75 (48 - 114) | 26 (17 - 36) | 22 (14 - 34) | 726k (379k - 1038k) | 2.0k | 6 (6 - 8) |
| prop | 1.99.1 | 3 (3 - 7) | 51 (30 - 52) | 7 (6 - 10) | 9 (5 - 9) | 132k (98k - 206k) | 1.9k | 0 |
| prop | 2.0.0 | 3 (3 - 4) | 34 (26 - 36) | 5 (4 - 7) | 4 (3 - 6) | 86k (61k - 130k) | 1.2k | 0 |

## Qwen3.6 35B-A3B (thinking on)

| build | app | score | wall s | model calls | tool calls | tokens in | tokens out | errors |
|---|---|---|---|---|---|---|---|---|
| game | 1.99.1 | 5 (2 - 5) | 246 (222 - 284) | 36 (12 - 36) | 33 (9 - 52) | 1331k (232k - 1585k) | 13k | 16 (6 - 19) |
| game | 2.0.0 | 3 (3 - 4) | 231 (196 - 386) | 36 (25 - 36) | 27 (15 - 44) | 1046k (684k - 1315k) | 10k | 12 (12 - 22) |
| logic | 1.99.1 | 5 (5 - 6) | 301 (94 - 729) | 18 (11 - 22) | 13 (8 - 18) | 488k (218k - 600k) | 5.8k | 5 (4 - 8) |
| logic | 2.0.0 | 6 (6 - 7) | 134 (116 - 678) | 21 (18 - 27) | 15 (12 - 20) | 482k (392k - 683k) | 8.1k | 4 (4 - 7) |
| prop | 1.99.1 | 3 (0 - 4) | 167 (34 - 180) | 4 (0 - 8) | 3 (0 - 7) | 60k (0 - 143k) | 2.3k | 2 (0 - 2) |
| prop | 2.0.0 | 5 (0 - 6) | 231 (144 - 355) | 18 (13 - 27) | 17 (12 - 25) | 471k (304k - 904k) | 18k | 2 (0 - 2) |

## Reading it

- **Scores are close.** With 3 runs and a spread of 1 to 3 points inside most cells, only a few differences are larger than the noise.
  Qwen3.6: logic 6 vs 5 and prop 5 vs 3 favour 2.0.0, game 3 vs 5 favours 1.99.1. Qwen3.8: game 6 vs 5 favours 2.0.0, logic 5 vs 6 favours 1.99.1.
  There is no clear winner between the two apps for these models.
- **Where 2.0.0 uses more.** Qwen3.8 logic took 26 model calls and 726k tokens in on 2.0.0 against 9 calls and 179k on 1.99.1, and
  Qwen3.6 prop made 18 calls against 4. In those cells 1.99.1 often stopped early (Qwen3.6 prop on 1.99.1 had a run with 0 model calls and a score of 0), so
  fewer calls there is not a better result.
- **Game hits a ceiling.** Both models reached 36 model calls on game on both apps (the Mac rows show the same figure), so those runs were cut off rather than finished. The cause of the 36 was not checked.
- Not measured: 5 runs for the best model, other 4090 models, the shorter tool list. Rows from the Mac for the same set are in the other `build-bench-*` files; they are not comparable to these (different weights, server and hardware).
