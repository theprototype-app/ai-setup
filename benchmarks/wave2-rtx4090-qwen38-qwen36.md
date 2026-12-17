# Wave 2 on an RTX 4090: Qwen3.8 27B and Qwen3.6 35B-A3B, app 2.0.0 vs 1.99.1, 5 runs per cell

All sets of the [build bench](../tools/build-bench/README.md#wave-2-pictures-scene-quality-process-metrics-rigor)
(build, village, edit, commands and the held-out tasks), through the app's own assistant, scored from the scene state.
500 runs: 25 tasks x 5 runs x 2 apps x 2 models. This follows the 3-run results for
[the builds](build-bench-rtx4090-qwen38-qwen36.md) and [the edit and commands sets](sets-bench-rtx4090-qwen38-qwen36.md).
The same sets on a Mac: [wave2-mac-qwen38.md](wave2-mac-qwen38.md).

## Settings

- Apps: core tags `v2.0.0` and `v1.99.1`, each on its own dev server.
- Models (llama.cpp b12969 Linux CUDA build, `--jinja`, flash attention, 64k context): Qwen3.8 27B UD-Q4_K_M with all
  layers on the card and thinking **off**; Qwen3.6 35B-A3B UD-Q4_K_M with 8 expert layers on the CPU and thinking **on**.
- Temperature 0.3, one warm-up call, shuffled task order with the same seed on both apps. 3 runs with seed 4242 plus
  2 runs with seed 5353, pooled.
- The browser that renders the scene shares the card, and so did unrelated test jobs for part of the time. Wall times
  are indicative.
- A cell shows the median score of 5 runs, then (lowest - highest). Totals add the task medians.

## Read this first

- **Short tasks are near full marks** for both models on both apps. All 25 held-out runs passed in every column.
- **Builds are not reliable** on either model: at most 1 run at full marks per column.
- **No clear winner between the apps.** Over all sets, runs at full marks go 97 to 98 of 125 for Qwen3.8 and 95 to 90
  for Qwen3.6 from 1.99.1 to 2.0.0. Most single differences sit inside the spread of the runs.
- **Some differences worth a look:** on the village set Qwen3.8 passes 35/35 on 2.0.0 and 30/35 on 1.99.1 (selecting the
  doors). On the edit set Qwen3.8 does worse on the logic task on 2.0.0. Qwen3.8 has fewer tool errors on 2.0.0 (8 vs 20),
  Qwen3.6 more (26 vs 18).
- **The app drops a model request that gets no answer for 180 s** (the same limit in both versions). Some runs hit it,
  mostly Qwen3.6 on the builds, and 3 Qwen3.8 edit runs on 2.0.0 in the very first cell of the bench, on tasks that
  normally take seconds (the server was most likely stalled). The tables below keep every run; the last table leaves out
  the runs where the model never answered.
- **1.99.1 photo task:** a follow-up request is rejected by the server with HTTP 400 (10 runs). 2.0.0 does not do this.
  The likely cause is an image sent to a text-only server; not confirmed.
- **Play** was not scored by playing: the picture step only starts Play and reads page errors.
- **The `floating` flag** fires on nearly every run because the fixed start rooms count as floating. Compare columns,
  not the absolute number.
- The model server crashed twice with a CUDA error. The cells running at the time were thrown away and run again.

## Build set

| task | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.6-35b-a3b v1.99.1 | qwen3.6-35b-a3b v2.0.0 |
|---|---|---|---|---|
| game | 5/7 (0-6) | 6/7 (0-6) | 4/7 (0-5) | 3/7 (0-5) |
| logic | 6/7 (6-7) | 6/7 (5-6) | 1/7 (1-4) | 1/7 (1-6) |
| prop | 4/7 (4-4) | 4/7 (3-7) | 5/7 (0-7) | 6/7 (0-6) |
| **sum of task medians** | 15/21 | 16/21 | 10/21 | 10/21 |
| **runs at full marks** | 1/15 | 1/15 | 1/15 | 0/15 |
| **tasks passed in every run** | 0/3 | 0/3 | 0/3 | 0/3 |
| **tool calls (all runs)** | 194 | 267 | 146 | 147 |
| **tool errors (all runs)** | 6 | 6 | 8 | 16 |
| **median wall s per run** | 29 | 33.6 | 336.5 | 216.8 |
| **median tokens in / out per run** | 150k / 887 | 410k / 956 | 134k / 3929 | 187k / 4863 |
| **tokens per success** | 7482k | 7548k | 4111k | - |
| **runs stopped by time limit** | 0 | 0 | 0 | 0 |

## Commands set

| task | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.6-35b-a3b v1.99.1 | qwen3.6-35b-a3b v2.0.0 |
|---|---|---|---|---|
| list | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| photo | 2/3 (2-2) | 2/3 (2-2) | 3/3 (2-3) | 2/3 (2-2) |
| play | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) |
| select | 0/2 (0-2) | 1/2 (1-2) | 1/2 (0-1) | 1/2 (1-2) |
| undo | 5/5 (5-5) | 5/5 (5-5) | 5/5 (3-5) | 5/5 (5-5) |
| **sum of task medians** | 12/15 | 13/15 | 14/15 | 13/15 |
| **runs at full marks** | 16/25 | 17/25 | 18/25 | 16/25 |
| **tasks passed in every run** | 3/5 | 3/5 | 2/5 | 3/5 |
| **tool calls (all runs)** | 142 | 47 | 51 | 44 |
| **tool errors (all runs)** | 6 | 0 | 1 | 3 |
| **median wall s per run** | 13.6 | 11.6 | 21.4 | 21.3 |
| **median tokens in / out per run** | 57k / 76 | 93k / 164 | 56k / 345 | 63k / 645 |
| **tokens per success** | 353k | 316k | 131k | 125k |
| **runs stopped by time limit** | 0 | 0 | 0 | 0 |

## Edit set

| task | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.6-35b-a3b v1.99.1 | qwen3.6-35b-a3b v2.0.0 |
|---|---|---|---|---|
| logic | 5/5 (5-5) | 3/5 (1-5) | 5/5 (4-5) | 5/5 (2-5) |
| move | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| recolor | 3/3 (3-3) | 3/3 (2-3) | 3/3 (3-3) | 3/3 (3-3) |
| rename | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) |
| swap | 4/4 (4-4) | 4/4 (2-4) | 4/4 (4-4) | 4/4 (4-4) |
| **sum of task medians** | 17/17 | 15/17 | 17/17 | 17/17 |
| **runs at full marks** | 25/25 | 20/25 | 24/25 | 23/25 |
| **tasks passed in every run** | 5/5 | 2/5 | 4/5 | 4/5 |
| **tool calls (all runs)** | 52 | 63 | 65 | 68 |
| **tool errors (all runs)** | 1 | 1 | 2 | 2 |
| **median wall s per run** | 8.5 | 14.4 | 9.5 | 11 |
| **median tokens in / out per run** | 41k / 158 | 41k / 79 | 40k / 455 | 41k / 450 |
| **tokens per success** | 73k | 111k | 110k | 118k |
| **runs stopped by time limit** | 0 | 0 | 0 | 0 |

## Heldout set

| task | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.6-35b-a3b v1.99.1 | qwen3.6-35b-a3b v2.0.0 |
|---|---|---|---|---|
| copy | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) |
| delete | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| hide | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| stack | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) |
| widen | 4/4 (4-4) | 4/4 (4-4) | 4/4 (4-4) | 4/4 (4-4) |
| **sum of task medians** | 14/14 | 14/14 | 14/14 | 14/14 |
| **runs at full marks** | 25/25 | 25/25 | 25/25 | 25/25 |
| **tasks passed in every run** | 5/5 | 5/5 | 5/5 | 5/5 |
| **tool calls (all runs)** | 25 | 25 | 34 | 29 |
| **tool errors (all runs)** | 0 | 0 | 0 | 1 |
| **median wall s per run** | 4.5 | 4.5 | 10.5 | 8.5 |
| **median tokens in / out per run** | 41k / 82 | 41k / 83 | 41k / 416 | 41k / 369 |
| **tokens per success** | 40k | 40k | 50k | 44k |
| **runs stopped by time limit** | 0 | 0 | 0 | 0 |

## Village set

| task | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.6-35b-a3b v1.99.1 | qwen3.6-35b-a3b v2.0.0 |
|---|---|---|---|---|
| count | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| logic-cart | 4/4 (4-4) | 4/4 (4-4) | 3/4 (3-4) | 2/4 (1-4) |
| move-house | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| rename-door | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| roofs | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| select-doors | 0/2 (0-0) | 2/2 (2-2) | 1/2 (1-1) | 1/2 (1-1) |
| wheels | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) |
| **sum of task medians** | 15/17 | 17/17 | 15/17 | 14/17 |
| **runs at full marks** | 30/35 | 35/35 | 27/35 | 26/35 |
| **tasks passed in every run** | 6/7 | 7/7 | 5/7 | 5/7 |
| **tool calls (all runs)** | 195 | 76 | 63 | 81 |
| **tool errors (all runs)** | 7 | 1 | 7 | 4 |
| **median wall s per run** | 13.3 | 11.6 | 22 | 22.6 |
| **median tokens in / out per run** | 71k / 143 | 71k / 148 | 71k / 695 | 71k / 729 |
| **tokens per success** | 468k | 141k | 174k | 221k |
| **runs stopped by time limit** | 0 | 0 | 0 | 0 |

## All sets

| total | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.6-35b-a3b v1.99.1 | qwen3.6-35b-a3b v2.0.0 |
|---|---|---|---|---|
| **sum of task medians** | 73/84 | 75/84 | 70/84 | 68/84 |
| **runs at full marks** | 97/125 | 98/125 | 95/125 | 90/125 |
| **tasks passed in every run** | 19/25 | 17/25 | 16/25 | 17/25 |
| **tool calls (all runs)** | 608 | 478 | 359 | 369 |
| **tool errors (all runs)** | 20 | 8 | 18 | 26 |
| **median wall s per run** | 10.5 | 11.6 | 19.6 | 20.6 |
| **median tokens in / out per run** | 63k / 100 | 71k / 103 | 56k / 506 | 63k / 509 |
| **tokens per success** | 309k | 215k | 158k | 188k |
| **runs stopped by time limit** | 0 | 0 | 0 | 0 |

## Scene quality: runs that raised a flag

| flag | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.6-35b-a3b v1.99.1 | qwen3.6-35b-a3b v2.0.0 |
|---|---|---|---|---|
| floating | 117/125 | 119/125 | 120/125 | 122/125 |
| sunk | 0/125 | 0/125 | 0/125 | 0/125 |
| overlap | 6/125 | 5/125 | 8/125 | 8/125 |
| scale | 1/125 | 0/125 | 2/125 | 1/125 |
| empty-groups | 1/125 | 0/125 | 1/125 | 0/125 |
| naming | 0/125 | 0/125 | 0/125 | 0/125 |
| hierarchy | 0/125 | 0/125 | 1/125 | 0/125 |
| logic-valid | 4/125 | 4/125 | 5/125 | 4/125 |

## Runs with no answer

| runs | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.6-35b-a3b v1.99.1 | qwen3.6-35b-a3b v2.0.0 |
|---|---|---|---|---|
| the model never answered | 0/125 | 3/125 | 4/125 | 3/125 |
| a later request was dropped | 0/125 | 0/125 | 10/125 | 8/125 |
| a request was rejected (HTTP) | 5/125 | 0/125 | 5/125 | 0/125 |


## All sets, without the runs where the model never answered

| total | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.6-35b-a3b v1.99.1 | qwen3.6-35b-a3b v2.0.0 |
|---|---|---|---|---|
| **sum of task medians** | 73/84 | 76/84 | 71/84 | 68.5/84 |
| **runs at full marks** | 97/125 | 98/122 | 95/121 | 90/122 |
| **tasks passed in every run** | 19/25 | 19/25 | 16/25 | 17/25 |
| **tool calls (all runs)** | 608 | 478 | 359 | 369 |
| **tool errors (all runs)** | 20 | 8 | 18 | 26 |
| **median wall s per run** | 10.5 | 10.6 | 19.6 | 19.8 |
| **median tokens in / out per run** | 63k / 100 | 71k / 132.5 | 57k / 513 | 63k / 550.5 |
| **tokens per success** | 309k | 215k | 158k | 188k |
| **runs stopped by time limit** | 0 | 0 | 0 | 0 |
