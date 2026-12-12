# Three big open models on a Mac (512 GB unified memory)

Method: the qwen4 bench. Speed at 1k / 8k / 32k prompt tokens, time to first token (TTFT), peak memory, and the tool map (84 cases x 3 runs, two tool profiles: full and basic). One model at a time, temperature 0, dropped from disk after its run.

| Model | Quant | Runtime | Licence | Result |
|---|---|---|---|---|
| MiMo-V2.6-Flash | mxfp4-q8 (MLX) | mlx-lm | MIT | not measurable: mlx-lm 0.32.2 has `mimo` and `mimo_v2_flash` but not `mimo_v2` |
| Nemotron 3.5 Super VL 120B-A12B | Q8_0 (GGUF) | llama.cpp b12774 | OpenMDW-1.1 | measured |
| GLM-5.3-Flash | UD-IQ4_XS (GGUF) | llama.cpp b12774 | MIT | measured (speed partial) |

None of the three is gated. Nemotron's licence is not OSI-approved.

## Speed

| Model | 1k tok/s | 8k tok/s | 32k tok/s | TTFT 1k / 8k / 32k | Prefill tok/s (1k / 8k / 32k) | Peak memory |
|---|---|---|---|---|---|---|
| Nemotron Q8_0 | 49.9 | 49.2 | 44.8 | 1.2 / 7.1 / 28.6 s | 824 / 1119 / 1102 | 122.0 GB |
| GLM UD-IQ4_XS | n/a | n/a | n/a | n/a | n/a | 147.6 GB |

GLM streams its answer as `reasoning_content` first, so the harness saw no content token. TTFT and tok/s were not recorded. The total time for 300 output tokens is the only figure: 9.8 s (746 prompt tokens), 19.0 s (5.7k) and 52.2 s (22.7k; the 32k target came out at 22.7k tokens). Cold first reply: Nemotron 26.4 s, GLM 8.6 s.

## Tool map (84 cases x 3 runs = 252 per profile)

| Model | Full pass | Full turns / secs per case | Basic pass | Basic turns / secs per case |
|---|---|---|---|---|
| Nemotron Q8_0 | 210/252 (83.3%) | 2.7 / 7 | 53/252 (21.0%) | 4.4 / 11 |
| GLM UD-IQ4_XS | 203/252 (80.6%) | 3.3 / 35 | 51/252 (20.2%) | 5.0 / 40 |

The basic profile is low for both models, so read it as a property of that tool set, not as a model gap. Each model ran once per case-run; no re-runs.

## Not done

- Dog park build stage: the script was not available. The dog park lane will pick these models up later.
- Nemotron Q4: not in the model cache, so it was skipped.
