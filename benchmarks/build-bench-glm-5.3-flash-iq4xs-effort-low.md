# Build bench: GLM-5.3-Flash (UD-IQ4_XS), 2.0 train 1 vs v1.99.1

Model: GLM-5.3-Flash, GGUF UD-IQ4_XS, llama.cpp server (jinja, 128k context, temperature 0), on a Mac. This model has no thinking off switch: its template only takes a reasoning effort, so both runs use `--no-think effort-low` (reasoning_effort low, which removed the reasoning block in a probe). Tool set: set v1. 3 runs per cell (cells took 1 to 6 minutes). Cells: median (lowest - highest).

## 2.0 train 1 head (1407e1d24)

| build | runs | score | wall s | model calls | tool calls | tokens in | tokens out | errors | cost |
|---|---|---|---|---|---|---|---|---|---|
| game | 3 | 4 (3 - 5) | 191.5 (168.4 - 293.3) | 18 (17 - 25) | 24 (17 - 26) | 477k (433k - 747k) | 3952 (2306 - 4930) | 10 (8 - 10) | - |
| logic | 3 | 7 (6 - 7) | 67.5 (59.4 - 92.2) | 9 (8 - 11) | 7 (5 - 8) | 166k (139k - 215k) | 581 (414 - 648) | 2 (2 - 4) | - |
| prop | 3 | 7 (7 - 7) | 118 (99.9 - 215) | 11 (9 - 25) | 10 (8 - 24) | 232k (170k - 852k) | 3152 (2681 - 4429) | 4 (4 - 6) | - |

## v1.99.1

| build | runs | score | wall s | model calls | tool calls | tokens in | tokens out | errors | cost |
|---|---|---|---|---|---|---|---|---|---|
| game | 3 | 4 (3 - 5) | 315.3 (180.1 - 353) | 36 (18 - 36) | 38 (19 - 38) | 1094k (504k - 1178k) | 4828 (4528 - 5311) | 10 (8 - 16) | - |
| logic | 3 | 7 (6 - 7) | 81.1 (68.2 - 84.2) | 8 (7 - 9) | 5 (4 - 7) | 136k (110k - 169k) | 579 (516 - 700) | 0 (0 - 2) | - |
| prop | 3 | 7 (7 - 7) | 134.3 (98.8 - 145) | 11 (9 - 17) | 11 (8 - 16) | 227k (171k - 418k) | 3075 (2683 - 3787) | 4 (4 - 10) | - |

## Reading

- Scores are the same on both: game 4, logic 7, prop 7 (medians).
- game: 2.0 used about half the calls (18 vs 36), less than half the tokens in (477k vs 1094k) and 40% less time (192 s vs 315 s).
- logic and prop: same scores, similar calls and time; 2.0 slightly faster. Errors are equal within the spread.
- Three runs is a small sample. Read it as: 2.0 matches 1.99.1 on quality for this model and is cheaper on game.

A first attempt with the default thinking (the thinking-off switch of other models does not apply to this template) ran a game cell for 19 minutes and is not used.
