# Wave 2 on the Mac: Qwen3.8-27B 4-bit, app 2.0.0 vs 1.99.1

All five task sets (edit, commands, village, held-out, build), both app versions, **5 runs per cell** (this model is one of the best two overall), 10 cells, 250 runs. Same seed and shuffled task order on both sides, one warm-up call, temperature 0.3, thinking off. Numbers are median (lowest - highest) per task; score is out of the task's maximum.

Machine: MLX 4-bit model served locally, one model at a time, headless dev servers on the Mac. Held-out oracle (no model) scored full marks on all 5 held-out tasks before the run.

## Score and cost per task (median)

| set | task | 1.99.1 score | 2.0.0 score | 1.99.1 wall s | 2.0.0 wall s | 1.99.1 calls | 2.0.0 calls |
|---|---|---|---|---|---|---|---|
| edit | recolor | 3 | 3 | 13.3 | 13.3 | 2 | 2 |
| edit | rename | 3 | 3 | 5.0 | 5.9 | 2 | 2 |
| edit | swap | 4 | 4 | 8.0 | 8.0 | 3 | 3 |
| edit | move | 2 | 2 | 5.9 | 6.0 | 2 | 2 |
| edit | add logic | 5 | 4 (3-5) | 32.1 | 35.5 (one run 212 s, 36 calls) | 8 | 11 |
| commands | photo | 2 | 2 | 438 | 7 | 2 | 4 |
| commands | undo | 5 | 5 | 26 | 8 | 3 | 3 |
| commands | select | 0 | 2 | 161 | 30 | 36 | 6 |
| commands | play | 3 | 3 | 23 | 24 | 5 | 5 |
| commands | list | 2 | 2 | 5.0 | 5.9 | 2 | 2 |
| village | select-doors | 0 | 2 | 340 | 63 | 36 | 6 |
| village | move-house, rename-door, count, roofs, wheels | same | same | within 1-5 s | | | |
| village | logic-cart | 4 | 4 | 61 | 60 | 10 | 9 |
| held-out | widen, delete, stack, hide, copy | full marks | full marks | 5-7 | 5-7 | 2 | 2 |
| build | prop | 6 (3-6) | 6 (4-6) | 35 | 122 | 7 | 36 |
| build | game | 4 (0-5) | 0 (0-5) | 199 | 77 | 36 | 36 |
| build | logic | 7 (6-7) | 6 (1-6) | 33 | 38 | 9 | 11 |

## What changed from 1.99.1 to 2.0.0

- **Easy edits, held-out tasks:** identical on both versions. The five held-out tasks are full marks 5/5 on both sides, so the tool changes did not overfit to the main sets.
- **Faster and more reliable in commands and village:** `select` and `select-doors` went from looping (29-36 calls, 2.4-2.9M tokens for select-doors) to a clean 2 tool calls. The screenshot command dropped from about 438 s (network error on 1.99.1) to about 7 s.
- **Slower or weaker in build:** `prop` takes 36 model calls on 2.0.0 against 7, and the median `game` score is 0 against 4 (27 tool errors against 12). Build tasks that need many calls are where 2.0.0 is clearly behind for this model; read this together with the 3-run page.
- **Add logic:** 2.0.0 is lower and less steady (one run sent unreadable text to the node tool many times).
- Tokens per success: where both pass, the numbers are the same size (41k for a one-call edit).

## Limits, said plainly

- One model (the Mac keeps only the best one after wave 1). The PC model for wave 2 is in a separate page.
- "Play reaches the goal" means Play starts and runs 3 s with no page error; headless cannot hold pointer lock.
- Pictures (front, iso, top) and quality checks are saved per run; the comparison page with the side-by-side viewer is made by the report lane on a GPU slot. No local vision score yet.
- Prices are not filled in, so the cost column is empty.
- Raw model logs are kept outside this repository.

Method and flags: see the build-bench README in this repository.
