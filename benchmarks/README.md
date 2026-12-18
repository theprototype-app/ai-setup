# Benchmarks

An agent bench across local models and Claude, run 1–3 Dec 2026 on a Mac Studio (M5 Ultra, 256 GB).
Speed and memory on a 24 GB NVIDIA card are in [their own section](#windows--nvidia-rtx-4090-24-gb).
The Mac bench has two passes:

1. **Build:** can the model build a small scene through theprototype's agent tools?
2. **Speed, memory and power:** each model server measured directly, without the app.

**Read this first.** Every number here was taken with the agent's *full* tool list, which costs about
64k prompt tokens on every request. A shorter "basic" list exists (fixed in 1.94.0), but in the
[tool test](#tool-test) local models still do clearly better with the full list, so the build and speed
numbers here remain the reference.

Size of the tool list per request, 1.99.1 vs 2.0.0 (compact list about 19 % smaller, full list about 23 %), counted with Qwen3.8 and Nemotron tokenizers: [tool-list-tokens.md](tool-list-tokens.md).

Edit and commands tasks (move, rename, recolour, logic on an existing scene, swap a part; Play, undo, photo, count, select) and a bigger village scene, Qwen3.8 27B and Qwen3.6 35B-A3B on a 4090, 2.0.0 vs 1.99.1, with the tool calls local models get wrong: [sets-bench-rtx4090-qwen38-qwen36.md](sets-bench-rtx4090-qwen38-qwen36.md).

The wave 2 run of all sets on the 4090 (500 runs, 5 per cell, same two models, 2.0.0 vs 1.99.1): [wave2-rtx4090-qwen38-qwen36.md](wave2-rtx4090-qwen38-qwen36.md).

Claude through the API (build cost, prompt caching, a tool-argument fix that doubled the score):
see [claude-api-dec2026.md](claude-api-dec2026.md).

To measure a model on your own machine (speed, memory and the tool test, for as many bit variants as you
like), use [../bench/](../bench/).

## Short answer: which model

| your machine | pick | why |
|---|---|---|
| 24–32 GB Mac | **Qwen3.8 27B**, 4-bit, thinking **off** | the only small model that built the whole scene; 15 GB |
| same, and speed matters more | **Qwen3.6 35B-A3B**, 4-bit, thinking **on** | built the whole scene; 2–3x faster than Qwen3.8; 20 GB |
| 192 GB+ Mac | **DeepSeek V4.1 Flash**, Q2 via ds4 | built the whole scene, steady 55 tok/s even at 100k |
| anything, best result | Claude (Haiku is enough for this task) | richest builds, under a minute |

For a 24 GB NVIDIA card, see [Windows / NVIDIA RTX 4090](#windows--nvidia-rtx-4090-24-gb).

Avoid for agent work (no usable build): MiniMax M2.1, Llama 3.3 70B, Llama 4 Scout, Mistral Medium 3.5,
Qwen3.8 with thinking on.

Qwen4 35B-A3B (6 Dec) is not a better pick yet: on the Mac it writes about 40% slower than Qwen3.6, it scores a
little lower in the [tool test](#tool-test), and on a 24 GB card it fits only with part of the model on the CPU.
Its build was not run.

Inkling (975B) does not fit a 256 GB Mac in a usable way, and Inkling 2 Small (594B) runs on it only as a very low-bit community quant, measured 8 Dec with a quality caveat: see [Inkling 2 Small, very low-bit](#inkling-2-small-very-low-bit).

## Pass 1: the build

The task: on a 16 m plot, build grass, a low fence with a gate gap, a dog house with a roof, a bowl, a bone, a ball
and a tree, check it with `list_scene`, then say DONE. One run per model, scored 0–5 by eye from the finished
scene.

| model | score | objects | build time | peak RAM |
|---|---|---|---|---|
| Claude Opus 5.5 | 5 | 52 | 74 s | hosted |
| Claude Sonnet 5.5 | 4 | 42 | 40 s | hosted |
| Claude Haiku 5.5 | 4 | 43 | 70 s | hosted |
| Qwen3.8 27B, thinking off | 4 | 35 | 181 s | 15 GB |
| Qwen3.6 35B-A3B, thinking on (32k output) | 4 | 26 | 400 s | 19 GB |
| DeepSeek V4.1 Flash, Q2 (ds4), 131k context | 4 | 17 | 90 s | ~152 GiB mapped |
| Muse Glimmer 30B | 3 | 13 | 203 s | 16 GB |
| Qwen3.6 35B-A3B, thinking off | 2 | 15 | 42 s | 19 GB |
| Qwen3-Coder-Next 80B-A3B | 2 | 17 | 51 s | 43 GB |
| gpt-oss 120B | 1 | 14 | 165 s | 61 GB |
| GLM-4.7-Flash | 1 | 19 | 608 s | 17 GB |
| Devstral Small 2 24B | 1 | 11 | 136 s | 14 GB |
| Gemma 4 26B-A4B | 1 | 13 | 65 s | 14 GB |
| Mistral Small 4 119B | 1 | 5 | 107 s | 64 GB |
| MiniMax M2.1, Llama 3.3 70B, Llama 4 Scout, Mistral Medium 3.5, Qwen3.8 thinking on | 0 | 0 | – | – |

How it ran: local models through the [agent repl](../agents/agent-repl.md) in text mode (at most 12 model
calls per turn, no screenshot tool); Claude through [Claude Code](../agents/claude-code.md) with the
screenshot tool. Local models had thinking off unless the row says on. All models were 4-bit MLX unless named.

## Pass 2: speed, memory and power

One server at a time, temperature 0. "Wait at 100k" is the time to the first token of a 100k-token prompt.
"Recall" is the lowest score for a fact hidden at five depths in long prompts. "Tool calls" is 20 fixed prompts
with 3 tools, counting valid JSON that names the right tool.

| model | output tok/s at 1k / 32k / 100k | wait at 100k | recall | tool calls | power | tokens per joule |
|---|---|---|---|---|---|---|
| Qwen3.6 35B-A3B | 138 / 123 / 98 | 31 s | 100 % | 70 % | 40 W | 3.05 |
| Gemma 4 26B-A4B | 132 / 84 / 48 | 33 s | 100 % | 100 % | 50 W | 2.42 |
| GLM-4.7-Flash | 96 / 71 / 41 | 207 s | 80 % | 100 % | 39 W | 2.19 |
| Devstral Small 2 24B | 61 / 47 / 27 | 96 s | 100 % | 100 % | 57 W | 0.85 |
| Qwen3.8 27B | 50 / 45 / 36 | 96 s | 100 % | 100 % | 48 W | 0.82 |
| Muse Glimmer 30B | 53 / 51 / 45 | 79 s | 0 % (format, not checked) | 100 % | 62 W | 0.71 |
| DeepSeek V4.1 Flash Q2 (ds4) | 56 / 55 / 54 | 75 s | 100 % | 100 % | 79 W | 0.53 |
| Llama 3.3 70B | 24 / 18 / 12 | 322 s | 100 % (32k only) | 0 % | 82 W | 0.26 |
| MiniMax M2.1 | 67 / 43 / 24 | 143 s | crashed at 100k | 95 % | swapping | 0.20 |

Qwen4 35B-A3B (4-bit MLX, separate run on 6 Dec with a 300-token reply, thinking off): 67 / 65 / 64 tok/s at
1k / 8k / 32k, first token after 5.7 s at 32k, 29.5 GB peak. Qwen3.6 35B-A3B in the same run: 113 / 105 / 106 tok/s.
The 100k, recall, tool-call and power columns were not run for it.

What it means:

- **The tool list is the cost.** At 64k tokens, every fresh agent request waits about 30 s on the fast pair
  (Qwen3.6, Gemma 4) and 1–2 min on the rest before the first word. Keep the server's prompt cache on.
- **Thinking changes the answer, not only the speed.** Qwen3.6 with thinking on built the full scene;
  with it off it built half. Qwen3.8 is the reverse: thinking on spent its whole output thinking and never
  called a tool.
- **Steady.** No model slowed by more than 1 % over 20 minutes. Every model repeated the same answer five
  times out of five at temperature 0.
- **Memory.** The 15–20 GB models ran to about 250k tokens of prompt before the Mac swapped. MiniMax
  (123 GB) swapped from the start.

## Tool test

84 short tasks, each aimed at one of the app's agent tools (add a box, move it, find a tool that is not listed,
and so on), run against the real tools. A pass is the task done right within 8 turns. **Full** gives the model
every tool; **basic** gives a short list and the model looks the rest up. Mac, MLX 4-bit, thinking off, temperature
0.6, app 1.92.1, 6 Dec 2026.

| model | full list | basic list | basic, after 1.94.0 fixes |
|---|---|---|---|
| Qwen3.8 27B | 87 % | 40 % | 58 % |
| Qwen3.6 35B-A3B | 82 % | 32 % | 45 % |
| Qwen4 35B-A3B | 75 % | 27 % | not run |
| Inkling 2 Small UD-IQ1_S (very low-bit)* | 73 % | 54 % | not run |

- **Use the full list** if the model's context allows it: 75–87 %, against 58 % at best with the basic list.
- 1.94.0 fixed the basic list and how a model finds the tools it does not show. In a before/after run (1.93.0
  against 1.93.0 plus those fixes, 7 Dec) basic rose from 40 to 58 % (Qwen3.8) and 31 to 45 % (Qwen3.6), and runs
  that hit the turn limit fell by more than half; the full list stayed at about 84 %. In the "before" run the
  basic list was a stand-in in the test harness; "after" is the real `--tools basic`.
- The commonest failure with the full list is a wrong argument shape that the model then retries; with the basic
  list, running out of turns while looking for a tool.
- From 1.96 a call with wrongly shaped arguments is answered with the expected shape of the field and one
  correct example call. In a before/after run with the basic list (7 Dec; Qwen3.8 two runs and Qwen3.6 one run of
  the 84 tasks, plus 16 multi-step tasks; 300 runs on each side) wrong-shape failures went from 43 to 31 of about
  1,540 tool calls, and of the runs that hit one, 4 of 20 finished before and 7 of 24 after. Runs done went from 99
  to 108, which is within run-to-run noise. With the basic list a wrong shape is not the main cause of failure:
  about 7 in 10 runs that did not finish had no refused call at all. The pass rates of this run are lower than the
  table's and not comparable with it: the test scene was not reset between tasks in this run. Qwen4 was not
  completed.
- On the RTX 4090, Qwen4 (Q4_K_M, 6 expert layers on the CPU, llama.cpp `--jinja`) passed 46 of 60 runs (77 %) on
  20 of these tasks with the full list, median 9 s per task, no loops.
- Runs per task: Qwen4 3; Qwen3.8 and Qwen3.6 1 in the first two columns; the "after" column 3 (Qwen3.8) and 1 (Qwen3.6).

## Fewer bits: Ternary Bonsai 2.5 27B against its base

Ternary Bonsai 2.5 27B (PrismML, 24 Nov 2026, Apache-2.0) is Qwen3.8 27B squeezed to ternary weights: the
`mlx-2bit` build is one 8.1 GB `model.safetensors` (2-bit, group size 128; the vision tower stays fp16). It does not
load with stock `mlx_lm.load`: it needs the loader shipped in the pack's own `runtime/`, with the versions it pins
(mlx 0.32.0, mlx-lm 0.31.3, mlx-vlm 0.6.3). The Qwen3.8 rows were run in that same environment, same prompts,
7-8 Dec 2026, Mac, thinking off.

**Speed and memory.** Output tok/s at three prompt depths, prompt read speed at 8k, peak memory of the server.

| model | 1k | 8k | 32k | prompt tok/s (8k) | peak memory |
|---|---|---|---|---|---|
| Ternary Bonsai 2.5 27B, 2-bit | 47.2 | 39.8 | 28.8 | 1322 | 8.5 GB |
| Qwen3.8 27B, 4-bit | 46.2 | 45.4 | 39.7 | 1375 | 14.6 GB |
| Qwen3.8 27B, 8-bit | 28.7 | 28.2 | 26.0 | 1307 | 27.2 GB |

**Tool test** (same 84 tasks as above, 3 runs each = 252 runs per cell, app 1.92.1, temperature 0.6).

| model | bits | memory | full list | basic list |
|---|---|---|---|---|
| Qwen3.8 27B | 8 | 27.2 GB | 78 % | 39 % |
| Qwen3.8 27B | 4 | 14.6 GB | 84 % | 41 % |
| Ternary Bonsai 2.5 27B | 2 (ternary) | 8.5 GB | 73 % | 30 % |

- **Fewer bits did not mean a worse score down to 4-bit:** 4-bit scored a little above 8-bit (84 against 78 %),
  a gap that is within what three runs of a noisy test can show.
- **2-bit costs about 11 points** on the full list (73 against 84 %) and saves 6 GB of memory. It is still
  usable where 4-bit does not fit; it is not a reason to leave 4-bit on a machine that has room.
- With the basic list Bonsai misses the unlisted tools far more often (141 of 252 runs never reach a tool that is
  not shown, against 47 for Qwen3.8 4-bit), so keep it on the full list.
- Bonsai slows more with context (47 to 29 tok/s from 1k to 32k) than the 4-bit base (46 to 40).
- The build pass (pass 1) was not run for these files.

## Inkling-Small (276B, 12B active) on a 96+ GB Mac

Inkling-Small (Thinking Machines, Apache-2.0) is a 276B mixture-of-experts model with 12B active weights. Stock
`mlx_lm` cannot load it; the MLX repos ship their own `inkling_mlx/` loader (the 2-bit and 4-bit repos do, the mxfp4
repo does not). The rows below used that loader, thinking off, 9 Dec 2026, Mac. The OpenAI-style server around it
is a thin wrapper of our own (streaming and tools; tool calls are read from the model's own
`<|content_invoke_tool_json|>` JSON). It has no prompt cache and keeps the whole KV history per request, which
matters in the numbers below.

| Build | On disk | Peak memory | Speed at 1k / 8k / 32k (tokens/s) | Prompt read (tokens/s) |
|---|---|---|---|---|
| 2-bit | 88 GB | 83 GB | 44.8 / 41.2 / 6.7 | 1223 / 1493 / 1022 |
| 4-bit | 153 GB | 138 GB | 45.6 / 40.0 / 27.9 | 1607 / 1734 / 1035 |
| mxfp4 | 140 GB | not measured | not measured | not measured |

The "32k" rows are 531 / 4,032 / 16,032 real prompt tokens (the long-log filler tokenizes to about half the target),
so they are not the same sizes as the other tables. The 2-bit 32k decode speed is low because the loader
re-concatenates the KV cache on every token; the 4-bit run, same code, did not show it, so treat that one number as
unreliable.

Tool test (2-bit only): the basic list ran 96 valid rows (33 of the 84 tasks, 3 runs each): 36 pass, 6 partial,
54 fail (38 % pass). The full list is not measured: one turn sends about 62,000 tokens of tool list, and without a
prompt cache that took about 22 minutes per task (8 tasks in 3 hours: 6 pass, 1 partial, 1 fail), so the run was
stopped. These numbers are not comparable with the 84 x 3 rows above. 4-bit and mxfp4 got speed rows only (mxfp4
failed to start: no bundled loader in that repo). No build pass was run.

## Bits versus score: Inkling 2 Mini

Inkling 2 Mini (Thinking Machines, Nov 2026, Apache-2.0, 26.4B parameters, 3.4B active, a "looped" mixture of
experts) from the official `thinkingmachines/Inkling-2-Mini` weights. MLX (mlx-lm 0.32.2) cannot load the looped
layout yet, so this ran on llama.cpp 1.1.0 (build 12774, Metal) with GGUF conversions from one publisher, so the
three variants share a recipe. One server at a time, temperature 0, 300-token reply, reasoning effort set to
"none" (the lowest setting: the model still writes a short reasoning trace, so thinking is not fully off).

| variant | bits per weight (file size / 26.4B) | file | peak memory | output tok/s at 1k / 8k / 32k | wait at 32k | tool map full | tool map basic |
|---|---|---|---|---|---|---|---|
| Q4_K_M | 5.65 | 18.7 GB | 23.1 GB | 49.4 / 48.3 / 44.5 | 57 s | 85 % (214 of 252) | 55 % (139 of 252) |
| Q6_K | 7.48 | 24.7 GB | 28.1 GB | 48.7 / 46.6 / 43.9 | 57 s | 87 % (218 of 252) | 58 % (147 of 252) |
| Q8_0 | 8.43 | 27.8 GB | 31.0 GB | 47.3 / 46.0 / 43.2 | 64 s | 84 % (211 of 252) | 53 % (133 of 252) |

The tool map is 84 cases, 3 runs each, against the full tool list ("full") and against the short starter list
where the model must ask for the others first ("basic"); a case passes only when the right tool is called with
valid arguments. Peak memory is the server's resident size during the speed run (32k prompt). Prompt reading runs
at about 1000 / 780 / 560 tokens per second at 1k / 8k / 32k for Q4 and Q6, slightly slower for Q8.

For comparison, from the earlier MLX runs on the same machine and the same tool map: Qwen3.8 27B scores 87 %
full and 40 % basic at 41-47 tok/s; Qwen3.6 35B-A3B scores 82 % and 32 % at 105-113 tok/s. These are a
different runtime (MLX), so compare the scores, not the speeds.

What it means:

- **More bits did not buy a better score.** The three variants sit within about 3 points of each other on both
  maps, which is inside the run-to-run spread of a 252-case, 3-run map. Q4_K_M is the one to run.
- **Speed barely moves with bits** (49 to 47 tok/s at 1k), and the cost is memory (23 to 31 GB) and a slightly longer wait at 32k for Q8.
- **Basic is the strong point.** All three beat Qwen3.8 and Qwen3.6 on the basic list (53-58 % against 40 % and
  32 %), but decode is only slightly faster than Qwen3.8 and less than half of Qwen3.6.

## Too big to run

**Inkling** (Thinking Machines, 975B total / 41B active, July 2026), checked 7 Dec 2026 for the 256 GB Mac.
Not downloaded, not run.

- The smallest published quant is 226 GB (a 1-bit GGUF); the community MLX quants start at 272 GB (half the
  experts pruned), and the plain 2-bit MLX is 643 GB. The official release is BF16 (1.9 TB) and NVFP4 only.
- Memory alone would just allow the 1-bit GGUF (the GPU may use about 258 GB of the 275 GB; the KV cache is
  small, about 0.5 GB at 8k and 1.6 GB at 32k, because 55 of the 66 layers use a 512-token window).
- It still fails a practical check: such a download leaves little disk for anything else, and a 1-bit
  quant of this size is a poor basis for judging tool use.
- **Inkling-Small** (276B / 12B) has been out since 27 Jul 2026 and fits: its 4-bit MLX is 153 GB. Measured: see the Inkling-Small section.

**Inkling 2 Small** (594B MoE, Nov 2026), same check, official files only: the release is NVFP4 (394 GB) and MXFP8
(623 GB), with no official MLX or GGUF build, so it does not fit 256 GB. The community very low-bit GGUF does; it
is measured in the next section.

## Inkling 2 Small, very low-bit

*Very low-bit quant (unsloth UD-IQ1_S, 172 GB, about 2.3 bits per weight averaged over the file; nominally 1.x
bpw for most weights), quality caveat: these numbers say what fits and how fast it runs, and they are a weak basis
for judging the model itself.* Mac, llama.cpp b12774 (mainline, `--jinja`; it loads the file as published, no
conversion), all layers on the GPU, temperature 0, 8 Dec 2026. Thinking was left at the model's default (on),
unlike the MLX rows above, so the tool test is not like for like.

| context | prompt tokens | wait for first token | output tok/s | prefill tok/s |
|---|---|---|---|---|
| 1k | 603 | 1.5 s | 39.6 | 417 |
| 8k | 4,655 | 9.5 s | 38.4 | 489 |
| 32k | 18,354 | 44 s | 36.7 | 414 |

- **Memory:** peak resident 161 GiB with a 40k context, 165 GiB with a 131k context (the full tool list alone is
  88k tokens, so it needs the larger context; at 40k every full-list request is refused).
- **Tool test** (84 tasks, 1 run each, same harness and app tree as the table above): full list 61 pass, 9 fail,
  14 partial = 73 %; basic list 45 pass, 28 fail, 11 partial = 54 % (pre-1.94.0 stand-in basic list, like the
  other rows). The run took 109 min (full) and 54 min (basic). The commonest basic-list failure is looping or
  running out of turns on `list_scene` and `what_can_you_do`.
- **Disk:** 172 GB; with the Mac's 150 GB free rule it fits only when no other large model is on disk. The copy was
  deleted after the run.
- **Not run:** the dog park build (its script did not exist yet), recall, power, thinking off, runs 2 and 3.

## Three big open models

Nemotron 3.5 Super VL (Q8_0), GLM-5.3-Flash (UD-IQ4_XS) and MiMo-V2.6-Flash on the same Mac: see [big3-open-models-mac.md](big3-open-models-mac.md).

## Windows / NVIDIA RTX 4090 (24 GB)

Speed and memory only, run 3 Dec 2026. No scene was built on this machine, so the picks below take build
quality from the Mac's pass 1, which used 4-bit MLX files, not the files measured here.

### Short answer: which model for a 24 GB card

| you want | pick | why |
|---|---|---|
| the best chance of a complete build | **Qwen3.8 27B**, Q4_K_M, thinking **off** | built the whole scene on the Mac; 37–46 tok/s here; context up to 64k passed the memory check |
| more speed | **Qwen3.6 35B-A3B**, Q4_K_M, thinking **on** | built the whole scene on the Mac; 3–4x faster output than Qwen3.8; nearly fills the card |
| the longest context that stays on the card | Gemma 4 26B-A4B, Q4_K_M | passed at 128k, but scored 1 of 5 on the Mac build |

**The catch.** The full tool list alone is about 64k tokens, so the agent needs a context *larger* than 64k.
Neither Qwen model passed the memory check at 128k, and sizes between 64k and 128k were not tried. A shorter
tool list has **not been measured** on this card yet; the numbers here belong with the full-list baseline above.

### Speed

Output tok/s / prompt tok/s at three prompt depths. "VRAM peak" is the highest reading during the speed
runs. "64k prompt" is the time to read 64k tokens, calculated from the measured prompt speed at that size.

| model (Q4_K_M) | file | 1k | 8k | 32k | VRAM peak | 64k prompt |
|---|---|---|---|---|---|---|
| Qwen3.8 27B | 16.6 GB | 46 / 3,420 | 45 / 3,300 | 41 / 2,930 | 20.6 GiB | 26 s |
| Qwen3.6 35B-A3B | 22.1 GB | 178 / 9,980 | 169 / 9,740 | 154 / 8,700 | 23.2 GiB | 9 s |
| Gemma 4 26B-A4B | 16.9 GB | 149 / 10,630 | 143 / 10,300 | 130 / 8,730 | 19.1 GiB | 9 s |
| Devstral Small 2 24B | 14.3 GB | 53 / 3,960 | 49 / 3,760 | 40 / 3,170 | 19.2 GiB (32k) | did not finish |
| Qwen4 35B-A3B (UD-Q4_K_M, 6 expert layers on the CPU) | 35.2 GB | 84 / 1,140 | 80 / 1,520 | 91 / 1,460 | 23.1 GiB | not run |
| Qwen4 35B-A3B (IQ1_M, fully on the card) | 21.8 GB | 121 / 770 | 116 / 800 | 117 / 910 | 14.0 GiB | not run |

At 64k depth, output was 37 (Qwen3.8), 135 (Qwen3.6) and 118 tok/s (Gemma 4). Devstral's 64k prompt run
had not finished after 2.6 hours and was stopped; its other rows come from a rerun up to 32k.

**Qwen4 35B-A3B does not fit in 24 GB at Q4_K_M** (35.2 GB). Moving the experts of the first N layers to the CPU
(`--n-cpu-moe N`, with `-ngl 99`) trades speed for room. Output tok/s with a short prompt (`-p 0 -n 128`):

| layers on CPU | 40 (all) | 32 | 24 | 16 | 12 | 8 | 6 | 4 |
|---|---|---|---|---|---|---|---|---|
| output tok/s | 26 | 34 | 50 | 54 | 68 | 79 | **86** | 30 |

6 is the fastest setting that still loads; at 4 the card runs out and speed collapses. At 6 the card is almost
full (23.3 GiB after load at every context size up to 128k, about 0.7 GiB spare), so close other GPU programs. Time to
read a 32k prompt is about 22 s (Qwen4 Q4_K_M) against 4 s for Qwen3.6 35B-A3B. IQ1_M is the only Qwen4 file tried that
fits entirely; it is much faster but a very low-bit quant, so quality was not judged here.

### Context size before it spills

VRAM in use after `llama-server` loaded each context size. Every size *loaded*, so a successful start does not
mean it fits. **spills** marks sizes where llama.cpp warned that it could not fit the model in free video
memory (by default it wants about 1 GiB spare).

| model | 8k | 32k | 64k | 128k | 256k |
|---|---|---|---|---|---|
| Qwen3.8 27B | 19.0 | 20.5 | 22.5 | 23.5 **spills** | 23.4 **spills** |
| Qwen3.6 35B-A3B | 22.0 | 22.5 | 23.2 **spills** | 23.5 **spills** | 23.4 **spills** |
| Gemma 4 26B-A4B | 18.1 | 18.6 | 19.3 | 20.6 | 23.2 **spills** |
| Devstral Small 2 24B | 15.6 | 19.4 | 23.5 **spills** | 23.5 **spills** | 23.4 **spills** |
| Qwen4 35B-A3B (Q4_K_M, 6 CPU layers) | 23.2 | 23.3 | 23.3 | 23.3 | not run |
| Qwen4 35B-A3B (IQ1_M) | 11.4 | 12.7 | 12.9 | 15.1 | not run |

These are context sizes, not prompts that long. Qwen3.6 is borderline at 64k: the warning appeared, yet the
64k speed run stayed at full speed. Apart from the Devstral stall, speed after a spill was not measured.

### Long run and load time

| model | output tok/s, long run | GPU power | load time (8k context) |
|---|---|---|---|
| Qwen3.8 27B | 45 | 326 W | 16 s |
| Qwen3.6 35B-A3B | 172 | 240 W | 19 s |
| Gemma 4 26B-A4B | 147 | 252 W | 16 s |
| Devstral Small 2 24B | 51 | 322 W | 12 s |

The long run is 40 replies of 512 tokens back to back (about 2–8 minutes). Power is the graphics card alone,
averaged while busy, so do not compare it with the Mac's power column. Load times may be helped by the
operating system's file cache.

### How it was measured

- **Runtime:** llama.cpp b12950, the Windows CUDA 13.5 build, run natively. The Qwen4 rows use llama.cpp b12969, the first build with Qwen4 support (same CUDA 13.5 build). All layers on the GPU (`-ngl 99`),
  flash attention on, f16 KV cache, default batch sizes (2048 / 512).
- **Models:** unsloth's GGUF files at Q4_K_M (the "UD" variant for the Qwen and Gemma models). One at a time.
- **Speed:** `llama-bench`, no app involved. Prompt: `-p 1024,8192,32768,65536 -n 0 -r 2`. Output:
  `-p 0 -n 128 -d 1024,8192,32768,65536 -r 3`. Long run: `-p 0 -n 512 -r 40`.
- **Memory:** `llama-server -c <size>` with its default 4 slots sharing one cache. VRAM from `nvidia-smi`
  (every 500 ms during speed runs, once after each server load). It counts the whole card, including the
  roughly 0.4–1 GiB the desktop already used.

### Inkling 2 Mini on the 24 GB card

Inkling 2 Mini (Thinking Machines, Apache-2.0, 26.4B parameters, 3.4B active) from the official weights, as
unsloth's GGUF files: UD-Q4_K_M (16.6 GB) and UD-Q8_K_XL (22.9 GB). Stock llama.cpp b12969 (Windows CUDA 13.5 for
speed, WSL CUDA 12.8 for the tool map), flash attention on, reasoning effort set to "none". Measured 8 to 18 Dec 2026.
The Mac numbers for the same model are in the Inkling 2 Mini section above.

**Speed** (quiet card, `llama-bench`, output tok/s / prompt tok/s):

| variant | placement | 1k | 8k | 32k | time to read 32k | VRAM peak |
|---|---|---|---|---|---|---|
| UD-Q4_K_M | all on the card | 96 / 4,023 | 100 / 3,511 | 84 / 2,845 | 11.5 s | 18.8 GiB |
| UD-Q8_K_XL | all on the card | 72 / 3,241 | 71 / 2,755 | 66 / 2,411 | 13.6 s | 23.5 GiB (llama.cpp warned it did not fit) |
| UD-Q8_K_XL | experts of 8 layers on the CPU (`--n-cpu-moe 8`) | 44 / 1,031 | 45 / 952 | 42 / 897 | 36.5 s | 21.5 GiB |

VRAM in use after the server loaded, per context size (GiB): Q4 17.8 / 18.8 / 19.8 / 22.0 at 8k / 32k / 64k / 131k;
Q8 with 8 CPU layers 21.1 / 21.9 / 22.5 / 22.7 (warning at 131k); Q8 all on the card 23.0 to 23.5 with warnings at every size.
The Q8 file only just fits, so any other GPU program makes it page into system memory and generation falls from
about 40 to under 1 tok/s. The tool map below ran Q8 with 12 CPU layers and a 48k context for that reason (it never
needs more than about 32k).

**Tool test on the 2.0 tool list.** The same 84 tasks as in the Tool test section, 3 runs each (252 per cell), app
2.0.2, temperature 0.6, top_p 0.95, 8 turns, one server at a time. The tasks were ported to the 2.0 tool names
(`bench/toolmap/cases.py`: a task now names a tool and, where the tool has actions, the action, for example
`set_look` with `material`), so these scores are from the ported suite and are not directly comparable with the
1.94 rows. The card was **shared with other browser tests during the tool map**; no row timed out, so none was re-run
on a quiet card.

| variant | pass | partial | fail | tasks passed in all 3 runs | median time per task |
|---|---|---|---|---|---|
| UD-Q4_K_M, first run of the list | 82 % (206 of 252) | 19 | 27 | 65 of 84 | 6.2 s |
| UD-Q4_K_M, second run of the list | 81 % (205) | 17 | 30 | 64 of 84 | 5.8 s |
| UD-Q8_K_XL, first run of the list | 81 % (205) | 22 | 25 | 64 of 84 | 16.7 s |
| UD-Q8_K_XL, second run of the list | 83 % (209) | 15 | 28 | 65 of 84 | 16.7 s |

- **There is one list now.** On 2.0 the connector offers 42 tools (about 31k prompt tokens per turn, against about
  91k for the 1.94 list), and the "basic" list is the same 42 tools, so the two rows per variant are two repeats of
  the same test. Their gap (1 to 2 points) is the run-to-run spread.
- **Q8 bought nothing.** Q4 and Q8 are within 2 points, and Q8 is 2.7 times slower per task on this card.
- **Passed by group** (both repeats together, Q4 / Q8): scene 80 / 78 of 108, shapes 60 / 60 of 66, look 59 / 60 of 72,
  game 85 / 88 of 108, anim 23 / 22 of 36, world 49 / 51 of 54, inspect 43 / 44 of 48, combo 12 / 11 of 12.
- **Never passed, in any of 12 runs:** align, create-pivot, simplify, loft, shader, uv-tile, simulate, behaviour and
  play-clip (the model used a nearby tool: update objects for align, a tube for a loft, or looped on the node types).
- For the older 1.94 suite the same Q4 file passed 84 % (212 of 252) on the full list at 7 s per task and about
  91k prompt tokens per turn.

### Ternary Bonsai 2.5 27B on the 24 GB card

Ternary Bonsai 2.5 27B (the model measured on the Mac in the Fewer bits section) as GGUF: PTQ1_0 (6.0 GB) and Q2_0
(7.7 GB), which hold the same ternary weights in two packings, against Qwen3.8 27B UD-Q4_K_M (16.6 GB) as the
baseline. PTQ1_0 needs PrismML's llama.cpp fork (prebuilt b12303); Q2_0 also runs on stock llama.cpp b12969 (older
builds load it silently with wrong output). All layers on the card, flash attention on, thinking off, measured
17 to 18 Dec 2026.

**Speed** (quiet card, `llama-bench`, output tok/s / prompt tok/s):

| model | file | build | 1k | 8k | 32k | time to read 32k | VRAM after load, 32k context |
|---|---|---|---|---|---|---|---|
| Bonsai PTQ1_0 | 6.0 GB | fork b12303 | 103 / 3,995 | 96 / 4,023 | 81 / 3,621 | 9.0 s | 10.0 GiB |
| Bonsai Q2_0 | 7.7 GB | fork b12303 | 79 / 3,367 | 73 / 3,360 | 64 / 3,078 | 10.6 s | 11.0 GiB |
| Bonsai Q2_0 | 7.7 GB | stock b12969 | 81 / 3,575 | 78 / 3,470 | 67 / 3,079 | 10.6 s | 11.8 GiB |
| Qwen3.8 27B Q4_K_M | 16.6 GB | fork b12303 | 42 / 3,191 | 40 / 3,151 | 34 / 2,901 | 11.3 s | 20.0 GiB |
| Qwen3.8 27B Q4_K_M | 16.6 GB | stock b12969 | 47 / 3,346 | 46 / 3,377 | 42 / 2,912 | 11.3 s | 19.4 GiB |

At 131k context the card holds 16.1 GiB (PTQ1_0), 17.4 to 17.9 GiB (Q2_0) and 23.5 GiB (Qwen3.8, with a warning that it
did not fit). The fork build is a little slower than stock on the same file. **Qwen3.8 27B at Q8_0 (29 GB) does not fit
the card:** its prompt benchmark did not finish in 40 minutes and a tool-map window generated 0.04 tok/s, so no Q8_0
row is reported.

**Tool test on the 2.0 tool list.** The same 84 tasks and ported suite as in the Inkling 2 Mini section above, 3 runs
each, app 2.0.2, temperature 0.6, top_p 0.95, 8 turns. PTQ1_0 only (same weights as Q2_0). The card was **shared with
other browser tests during the tool map**; no row was re-run on a quiet card. Qwen3.8 ran with a 48k context (the
first 37 of its rows with 98k, which paged and was slow: their times are left out of the median).

| model | list | pass | partial | fail | tasks passed in all 3 runs | median time per task |
|---|---|---|---|---|---|---|
| Bonsai PTQ1_0 | first run | 72 % (181 of 252) | 41 | 30 | 53 of 84 | 3.5 s |
| Bonsai PTQ1_0 | second run | 70 % (177) | 42 | 33 | 53 of 84 | 3.3 s |
| Qwen3.8 27B Q4_K_M | first run | 79 % (200) | 27 | 25 | 61 of 84 | 6.8 s |
| Qwen3.8 27B Q4_K_M | second run | 77 % (193) | 37 | 22 | 58 of 84 | 6.5 s |

- As in the Inkling section, 2.0 has one list of 42 tools (about 24k prompt tokens per turn with this tokenizer), so
  the two rows per model are repeats of the same test.
- **At about a third of the size the ternary file keeps most of the score:** 5 to 7 points below Qwen3.8 at about 1.9 times
  the speed per task. It looped (the same call three times) in 31 of 252 runs, against 18 for Qwen3.8.
- **Passed by group** (both repeats together, Bonsai / Qwen3.8): scene 81 / 80 of 108, game 82 / 88 of 108, shapes
  61 / 65 of 66, world 43 / 48 of 54, inspect 43 / 46 of 48, combo 10 / 11 of 12. The gap is in **look** (27 / 38 of 72,
  where Bonsai never passed the sky, post effect, look preset or material read tasks) and **anim** (11 / 17 of 36).

### Nemotron 3.5 Lightning 30B-A3B and Arete 27B on the 24 GB card

Two more models on the same card, same runtime (stock llama.cpp b12969, flash attention on, thinking off), with
Qwen3.8 27B Q4_K_M re-measured on the same build as the baseline. Nemotron 3.5 Lightning (NVIDIA, OpenMDW-1.1,
30B total / 3B active mixture of experts) from bartowski's GGUF files, IQ4_XS (18.9 GB) and Q4_K_M (25.5 GB, which
does not fit: the experts of 10 layers run on the CPU, `--n-cpu-moe 10`). Arete 27B (NousResearch, Apache-2.0),
Q4_K_M (17.2 GB). Measured 7 to 18 Dec 2026.

**Speed** (quiet card, `llama-bench`, output tok/s / prompt tok/s):

| model | 1k | 8k | 32k | time to read 32k | VRAM after load, 98k context |
|---|---|---|---|---|---|
| Nemotron 3.5 Lightning IQ4_XS | 231 / 10,123 | 219 / 10,508 | 210 / 9,765 | 3.4 s | 18.9 GiB |
| Nemotron 3.5 Lightning Q4_K_M, 10 CPU layers | 115 / 1,283 | 117 / 1,395 | 115 / 1,431 | 22.9 s | 22.4 GiB |
| Arete 27B Q4_K_M | 41 / 3,141 | 40 / 3,041 | 37 / 2,698 | 12.1 s | 23.0 GiB |
| Qwen3.8 27B Q4_K_M (baseline) | 47 / 3,346 | 46 / 3,377 | 42 / 2,912 | 11.3 s | 19.4 GiB at 32k |

Peak memory during the speed runs was not sampled for these three (the memory logger wrote nothing), so only the
reading after load is given. **Arete 27B at Q6_K (23.6 GB) did not fit** with a 98k context under 23.2 GiB, the
limit used here, at any of the five layer counts tried, so it has no row.

**Tool test on the 2.0 tool list.** The same 84 tasks and ported suite as the Inkling 2 Mini section, 3 runs each,
app 2.0.2, temperature 0.6, top_p 0.95, 8 turns, 48k context. The card was **shared with other browser tests
during the tool map**; no row was re-run on a quiet card.

| model | list | pass | partial | fail | tasks passed in all 3 runs | median time per task |
|---|---|---|---|---|---|---|
| Nemotron 3.5 Lightning IQ4_XS | first run | 36 % (90 of 252) | 50 | 112 | 19 of 84 | 2.2 s |
| Nemotron 3.5 Lightning IQ4_XS | second run | 38 % (96) | 48 | 108 | 21 of 84 | 2.3 s |
| Nemotron 3.5 Lightning Q4_K_M | first run | 37 % (94) | 36 | 122 | 24 of 84 | 5.0 s |
| Nemotron 3.5 Lightning Q4_K_M | second run | 34 % (85) | 42 | 125 | 17 of 84 | 4.8 s |
| Arete 27B Q4_K_M | first run | 77 % (193) | 30 | 29 | 57 of 84 | 6.5 s |
| Arete 27B Q4_K_M | second run | 77 % (194) | 34 | 24 | 60 of 84 | 6.7 s |
| Qwen3.8 27B Q4_K_M | first run | 77 % (195) | 29 | 28 | 59 of 84 | 6.4 s |
| Qwen3.8 27B Q4_K_M | second run | 77 % (194) | 29 | 29 | 58 of 84 | 6.2 s |

- **Arete 27B matches Qwen3.8 27B** on the tool test (77 % each, same weak tasks: align, duplicate, sky, shader, post
  effects, pivots) at slightly lower speed (41 against 47 tok/s).
- **Nemotron 3.5 Lightning is the fastest model here and the worst at the tool test.** Most of its failures are a
  wrong tool (158 of its 318 non-passes at IQ4_XS), and on some tasks it answered a question about the scene from its own
  guess without calling a tool at all. It never passed 36 of the 84 tasks at IQ4_XS, including plain reads such as
  listing the scene. The two quants score alike, so the quant is not the cause. It was run with thinking off; a
  run with its default reasoning on was not made.
- **Passed by group** (both repeats together, Nemotron IQ4_XS / Arete / Qwen3.8): scene 42 / 77 / 80 of 108, game
  46 / 86 / 87 of 108, shapes 29 / 64 / 65 of 66, look 8 / 36 / 34 of 72, inspect 17 / 45 / 45 of 48.

### Qwen3 4B Instruct 2507 on the 24 GB card

A small model for comparison: Qwen3 4B Instruct 2507 at Q4_K_M (2.5 GB, Apache-2.0), stock llama.cpp b12969, all layers
on the card, flash attention on, thinking off, 48k context. It uses about 3 GB, so sharing the card with browser tests
did not slow it. Same 84 tasks and ported suite as the Inkling 2 Mini section, 3 runs each, app 2.0.2, temperature 0.6,
top_p 0.95, 8 turns, 18 Dec 2026. The card was **shared with other browser tests during the tool map**; no row was
re-run on a quiet card. Speed was not measured for this model.

| model | list | pass | partial | fail | tasks passed in all 3 runs | median time per task |
|---|---|---|---|---|---|---|
| Qwen3 4B Instruct 2507 Q4_K_M | first run | 49 % (123 of 252) | 46 | 83 | 35 of 84 | 2.5 s |
| Qwen3 4B Instruct 2507 Q4_K_M | second run | 48 % (120) | 49 | 83 | 35 of 84 | 2.5 s |

- **Half of the tasks, in a quarter of the time.** Against Qwen3.8 27B (77 to 79 %, about 6.5 s a task) the 4B model
  passes about 30 points fewer tasks. It looped (the same call three times) in 35 of 252 runs.
- **Passed by group** (both repeats together): combo 11 of 12, game 71 of 108, world 40 of 54, scene 54 of 108,
  inspect 32 of 48, anim 7 of 36, shapes 16 of 66, look 12 of 72. Making shapes with the generators and changing the
  look (sky, post effects, materials) are the weak groups. 34 of the 84 tasks were never passed.
- The older comparison of a "compact" tool list against the full one (1.95) no longer applies: from 2.0 the default
  list is the compact one, and the full list is the same 42 tools.

## Not yet measured

- Inkling-Small (276B / 12B): the full tool list (too slow without a prompt cache), MXFP4, and the tool test at 4-bit.
- Builds and speed with the basic tool list.
- Inkling 2 Small: builds, recall, power, and two more tool-test runs; other quants (UD-IQ1_M, UD-IQ2_XXS).
- A build by Qwen4 35B-A3B.
- Builds, recall and time to first token on a Windows GPU, and the tool test there for any model but Qwen4.
- Linux GPU machines, and any card other than the RTX 4090.
- More than one build run per model: a second run could move any score by a point.
