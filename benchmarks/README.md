# Benchmarks

An agent bench across local models and Claude, run 1–3 Dec 2026 on a Mac Studio (M5 Ultra, 256 GB).
Speed and memory on a 24 GB NVIDIA card are in [their own section](#windows--nvidia-rtx-4090-24-gb).
The Mac bench has two passes:

1. **Build:** can the model build a small scene through theprototype's agent tools?
2. **Speed, memory and power:** each model server measured directly, without the app.

**Read this first.** Every number here was taken with the agent's *full* tool list, which costs about
64k prompt tokens on every request. A shorter tool list is on the roadmap. Expect local models to get
faster, and probably better at the build, once it lands; these numbers are the baseline it will be compared against.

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

## Not yet measured

- Builds and speed with the shorter tool list (after it ships).
- Builds, tool calls, recall and time to first token on a Windows GPU.
- Linux GPU machines, and any card other than the RTX 4090.
- More than one build run per model: a second run could move any score by a point.
