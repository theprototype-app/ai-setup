# Build bench: three local models, 2.0.0 vs 1.99.1

The released 2.0.0 app (tag v2.0.0) against the 1.99.1 rows measured earlier, same models, same settings, 3 runs per cell
(game, logic, prop; set v1; score out of 7; cells are median, lowest - highest). Run through the app's own assistant on a Mac.
The 1.99.1 side is not re-run: it is the rows in
[build-bench-qwen38-27b-4bit-nothink.md](build-bench-qwen38-27b-4bit-nothink.md),
[build-bench-nemotron-3.5-super-q8-nothink.md](build-bench-nemotron-3.5-super-q8-nothink.md) and
[build-bench-glm-5.3-flash-iq4xs-effort-low.md](build-bench-glm-5.3-flash-iq4xs-effort-low.md).

Settings as in those files: Qwen3.8-27B 4-bit (mlx server), thinking off; Nemotron 3.5 Super VL 120B A12B Q8_0 and
GLM-5.3-Flash UD-IQ4_XS on llama.cpp (jinja, 128k context, temperature 0), thinking off for Nemotron and reasoning effort
low for GLM (it has no off switch). One model at a time; the Mac's other lab models were stopped during the llama.cpp runs.

## Qwen3.8-27B 4-bit, thinking off

| build | app | score | wall s | model calls | tokens in | tokens out | errors |
|---|---|---|---|---|---|---|---|
| game | 2.0.0 | 3 (2 - 7) | 218.5 (129.9 - 341.6) | 36 (27 - 36) | 1077k | 3378 | 7 (4 - 8) |
| game | 1.99.1 | 3 (2 - 6) | 226.6 (200.2 - 337.7) | 36 (36 - 36) | 1153k | 3254 | 13 (7 - 18) |
| logic | 2.0.0 | 6 (5 - 7) | 34.7 (31.7 - 34.8) | 12 (9 - 12) | 221k | 635 | 1 (0 - 3) |
| logic | 1.99.1 | 7 (7 - 7) | 41.2 (39.8 - 44) | 10 (9 - 11) | 206k | 667 | 0 (0 - 2) |
| prop | 2.0.0 | 6 (3 - 7) | 36 (27.8 - 62.8) | 10 (5 - 11) | 210k | 1225 | 0 |
| prop | 1.99.1 | 4 (3 - 7) | 52 (30.6 - 100.5) | 13 (8 - 17) | 307k | 1514 | 0 |

## Nemotron 3.5 Super Q8_0, thinking off

| build | app | score | wall s | model calls | tokens in | tokens out | errors |
|---|---|---|---|---|---|---|---|
| game | 2.0.0 | 5 (5 - 6) | 75.6 (66.1 - 148.5) | 12 (12 - 36) | 337k | 2330 | 7 (7 - 16) |
| game | 1.99.1 | 5 (3 - 5) | 291.3 (168.9 - 363.7) | 36 (36 - 36) | 1866k | 8557 | 2 (0 - 4) |
| logic | 2.0.0 | 6 (1 - 6) | 156.3 (71.7 - 159.3) | 36 (15 - 36) | 951k | 6169 | 17 (16 - 70) |
| logic | 1.99.1 | 3 (1 - 3) | 226.7 (155.9 - 383.6) | 36 (25 - 36) | 1419k | 8024 | 8 (0 - 26) |
| prop | 2.0.0 | 3 (3 - 3) | 33.8 (31.5 - 33.9) | 5 (4 - 5) | 85k | 1370 | 0 |
| prop | 1.99.1 | 3 (3 - 3) | 32.9 (32.8 - 33.1) | 4 (4 - 4) | 80k | 1372 | 0 |

## GLM-5.3-Flash UD-IQ4_XS, reasoning effort low

| build | app | score | wall s | model calls | tokens in | tokens out | errors |
|---|---|---|---|---|---|---|---|
| game | 2.0.0 | 3 (3 - 6) | 410.5 (254.4 - 463.3) | 36 (36 - 36) | 1027k | 4561 | 16 (14 - 21) |
| game | 1.99.1 | 4 (3 - 5) | 315.3 (180.1 - 353) | 36 (18 - 36) | 1094k | 4828 | 10 (8 - 16) |
| logic | 2.0.0 | 7 (7 - 7) | 96.7 (82.8 - 104.2) | 13 (9 - 15) | 256k | 995 | 6 (0 - 6) |
| logic | 1.99.1 | 7 (6 - 7) | 81.1 (68.2 - 84.2) | 8 (7 - 9) | 136k | 579 | 0 (0 - 2) |
| prop | 2.0.0 | 4 (4 - 4) | 52.5 (52.4 - 52.6) | 4 (4 - 4) | 57k | 1107 | 0 |
| prop | 1.99.1 | 7 (7 - 7) | 134.3 (98.8 - 145) | 11 (9 - 17) | 227k | 3075 | 4 (4 - 10) |

## Reading it

- 2.0.0 is not worse on score overall: equal or better in 5 of 9 cells (Qwen prop, Nemotron logic, Nemotron game, GLM logic, Qwen game), lower in 3 (Qwen logic, GLM game, GLM prop), one tie (Nemotron prop).
- Nemotron: the clearest gain. Game took 12 model calls and 76 s against 36 calls and 291 s, with the same score; logic scored 6 against 3.
- GLM: prop is the one clear loss (4 against 7). With effort low it stops after 4 calls on 2.0.0 where 1.99.1 used 11 and kept going; game and logic are slower and show more tool errors on 2.0.0.
- Qwen: no clear difference; every cell's range is wider than the gaps. Game runs hit the 36 model-call limit on both builds.
- Tool errors are higher on 2.0.0 in 5 of 9 cells (mostly game and logic). Three runs per cell is a small sample, so this is a pointer for a closer look at which 2.0 tools these models misuse, not a verdict.
- The earlier 2.0 train 1 rows for Nemotron and GLM (in their own files) point the same way for Nemotron and are noisier for GLM; this round is the released build.
