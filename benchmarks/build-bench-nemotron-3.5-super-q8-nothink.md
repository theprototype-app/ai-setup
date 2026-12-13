# Build bench: Nemotron 3.5 Super (Q8_0), 2.0 train 1 vs v1.99.1

Model: NVIDIA Nemotron 3.5 Super VL 120B A12B, GGUF Q8_0, llama.cpp server (jinja, 128k context, temperature 0), on a Mac. Thinking off (`--no-think 1`, the model has a thinking mode). Tool set: set v1. 3 runs per cell (a cell took 0.5 to 6.5 minutes). Cells: median (lowest - highest).

## 2.0 train 1 head (1407e1d24)

| build | runs | score | wall s | model calls | tool calls | tokens in | tokens out | errors | cost |
|---|---|---|---|---|---|---|---|---|---|
| game | 3 | 5 (5 - 5) | 173.8 (105 - 182) | 25 (10 - 36) | 29 (10 - 41) | 996k (284k - 1416k) | 4910 (3332 - 5552) | 2 (0 - 4) | - |
| logic | 3 | 3 (3 - 3) | 358.1 (162.5 - 383.6) | 36 (36 - 36) | 35 (35 - 35) | 1764k (1031k - 1803k) | 13k (6264 - 14k) | 0 (0 - 66) | - |
| prop | 3 | 3 (3 - 3) | 32.8 (29.7 - 33.8) | 4 (4 - 5) | 3 (3 - 4) | 80k (79k - 103k) | 1364 (1250 - 1395) | 0 (0 - 0) | - |

## v1.99.1

| build | runs | score | wall s | model calls | tool calls | tokens in | tokens out | errors | cost |
|---|---|---|---|---|---|---|---|---|---|
| game | 3 | 5 (3 - 5) | 291.3 (168.9 - 363.7) | 36 (36 - 36) | 39 (39 - 46) | 1866k (1445k - 1910k) | 8557 (5009 - 13k) | 2 (0 - 4) | - |
| logic | 3 | 3 (1 - 3) | 226.7 (155.9 - 383.6) | 36 (25 - 36) | 32 (21 - 35) | 1419k (869k - 1913k) | 8024 (3994 - 14k) | 8 (0 - 26) | - |
| prop | 3 | 3 (3 - 3) | 32.9 (32.8 - 33.1) | 4 (4 - 4) | 3 (3 - 3) | 80k (80k - 80k) | 1372 (1366 - 1380) | 0 (0 - 0) | - |

## Reading

- prop: identical on both (score 3, 4 calls, about 33 s). The model stops after a few calls and builds a partial chest.
- game: same median score 5 on both; 2.0 used fewer calls (25 vs 36), fewer tokens in (996k vs 1866k) and less time (174 s vs 291 s). 1.99.1 had one run at 3.
- logic: median score 3 on both; 1.99.1 had a run at 1 and more errors (8 vs 0 median errors); 2.0 had one run with 66 error lines. Times overlap within the spread.
- Three runs is a small sample; the spread is wide. Read it as: 2.0 is not worse for this model, and cheaper on game.
