# Benchmarks

An agent bench across local models and Claude, run 1–3 Dec 2026 on a Mac Studio (M5 Ultra, 256 GB).
Two passes:

1. **Build:** can the model build a small scene through theprototype's agent tools?
2. **Speed, memory and power:** each model server measured directly, without the app.

**Read this first.** Every number here was taken with the agent's *full* tool list, which costs about
64k prompt tokens on every request. A shorter tool list is on the roadmap. Expect local models to get
faster, and probably better at the build, once it lands; these numbers are the baseline it will be compared against.

## Short answer: which model

| your machine | pick | why |
|---|---|---|
| 24–32 GB Mac, or a 24 GB GPU | **Qwen3.8 27B**, 4-bit, thinking **off** | the only small model that built the whole scene; 15 GB |
| same, and speed matters more | **Qwen3.6 35B-A3B**, 4-bit, thinking **on** | built the whole scene; 2–3x faster than Qwen3.8; 20 GB |
| 192 GB+ Mac | **DeepSeek V4.1 Flash**, Q2 via ds4 | built the whole scene, steady 55 tok/s even at 100k |
| anything, best result | Claude (Haiku is enough for this task) | richest builds, under a minute |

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
- **A 24 GB GPU** holds the 15–20 GB models with a short context. These numbers are from the Mac. A GPU run
  has not been done, so a GPU's speed will differ.

## Not yet measured

- Builds and speed with the shorter tool list (after it ships).
- Any Windows or Linux GPU machine.
- More than one build run per model: a second run could move any score by a point.
