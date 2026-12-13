# Build bench: Inkling 2 Small (UD-IQ1_S), 2.0 train 1 vs v1.99.1

Model: Inkling 2 Small, GGUF UD-IQ1_S, llama.cpp server (jinja, 96k context, temperature 0), on a Mac. Thinking left ON: neither `enable_thinking: false` nor `reasoning_effort: low` removed the reasoning block in a probe, so there is no thinking-off row for this model. Tool set: set v1. 3 runs per cell (cells took 3 to 19 minutes). Cells: median (lowest - highest).

## 2.0 train 1 head (1407e1d24)

| build | runs | score | wall s | model calls | tool calls | tokens in | tokens out | errors | cost |
|---|---|---|---|---|---|---|---|---|---|
| game | 3 | 6 (4 - 6) | 819.8 (784.6 - 1048.7) | 36 (36 - 36) | 24 (24 - 28) | 1506k (1351k - 1506k) | 13k (8776 - 20k) | 8 (8 - 16) | - |
| logic | 3 | 6 (6 - 6) | 224.1 (218.3 - 251.9) | 13 (12 - 14) | 11 (10 - 12) | 400k (360k - 453k) | 3183 (2432 - 3840) | 2 (2 - 6) | - |
| prop | 3 | 7 (7 - 7) | 541.8 (500.6 - 810) | 18 (16 - 26) | 15 (13 - 23) | 541k (385k - 976k) | 11k (11k - 18k) | 6 (6 - 8) | - |

## v1.99.1

| build | runs | score | wall s | model calls | tool calls | tokens in | tokens out | errors | cost |
|---|---|---|---|---|---|---|---|---|---|
| game | 3 | 0 (0 - 6) | 420.8 (419.6 - 1137.6) | 36 (36 - 36) | 18 (18 - 28) | 1194k (1194k - 1489k) | 4950 (4950 - 18k) | 10 (3 - 10) | - |
| logic | 3 | 6 (6 - 6) | 160.3 (160.2 - 197.5) | 11 (8 - 12) | 9 (9 - 11) | 354k (229k - 356k) | 2107 (2009 - 2197) | 2 (2 - 2) | - |
| prop | 3 | 5 (4 - 7) | 569.6 (224 - 789.1) | 17 (6 - 20) | 17 (3 - 18) | 533k (99k - 694k) | 13k (4418 - 22k) | 2 (0 - 4) | - |

## Reading

- game: 2.0 median score 6 (4 - 6) against 0 (0 - 6) on 1.99.1: two of three 1.99.1 runs built nothing. 2.0 took longer on its median (820 s vs 421 s) because those empty 1.99.1 runs stopped early.
- logic: score 6 on both; 2.0 slightly slower (224 s vs 160 s) with one more call.
- prop: 2.0 median 7 (7 - 7) against 5 (4 - 7); time and tokens overlap within the spread.
- Three runs with thinking on is a small, noisy sample. Read it as: quality equal or better on 2.0, time not lower.
