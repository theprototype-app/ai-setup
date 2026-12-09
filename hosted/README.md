# Chat models for the app (hosted providers)

Which cloud models can drive the assistant in theprototype.app (AI window ▸ Assistant), tested on
**8 December 2026** with the app's real request: an empty scene, then *"Hello, can you create a cube?"*.
A model "works" when the cube appears in the scene.

**Results change often.** Providers retire models, rename aliases and change free quotas from week to week.
Treat this as a snapshot and press **Test** in Settings ▸ AI ▸ Chat providers before you rely on a model.

## Which to pick

- **Free:** Gemini (Google) with **`gemini-3.5-flash-lite`**. The cube appeared in 10–12 s, 4 times out of 4.
- **Fastest, paid:** Claude Haiku 5.5. About 1–2.5 s per step through the API; usable in the app once it has an
  Anthropic provider (see the Claude note below).
- **Not Groq's free tier**: every model there is too large for its per-minute limit (see below).

## The table

Time = from pressing Send to the cube in the scene (Gemini, Groq, in the app). Claude: per step through the
API, see the note.

| provider | model | free tier? | works with the app's tools | time to the cube | why it failed |
|---|---|---|---|---|---|
| Gemini | `gemini-3.5-flash-lite` | yes | **Y** | 10–12 s | – |
| Gemini | `gemini-flash-lite-latest` (alias) | yes | **Y** | 9 s | – |
| Gemini | `gemini-3-flash-preview` | yes | **Y** | 9 s | – |
| Gemini | `gemini-4-hydrogen` | yes | **Y** | 12 s | – |
| Gemini | `gemini-3.7-flash` | yes | **Y**, slow | 43 s | – (41 s before the first word) |
| Gemini | `gemini-flash-latest` (alias) | yes | **Y**, very slow | 79 s | – (77 s before the first word; once no answer at all within 2 minutes) |
| Gemini | `gemini-3.5-flash`, `gemini-3.6-flash`, `gemini-3.8-flash` | yes | N (that day) | – | **busy**: "high demand", may work later |
| Gemini | `gemini-3.1-flash-lite`, `gemini-3.1-flash-lite-preview` | yes | N (that day) | – | **busy** |
| Gemini | `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-pro`, `gemini-4-argon` | – | N | – | **retired** for new keys |
| Gemini | `gemini-pro-latest`, `gemini-3.1-pro-preview`, `gemini-4-carbon`, `gemini-4-neon`, `gemini-omni-*`, `gemma-4-26b-a4b-it`, `gemma-4-31b-it` | no | N | – | **no free quota** (needs billing on the key) |
| Gemini | `antigravity-preview-*` | – | N | – | **no tool support** |
| Gemini | `genie-4`, `deep-research-*`, `gemini-3.5-transcribe`, `gemini-decision-1` | – | N | – | not chat models for this use (other APIs, or no quota) |
| Groq | `qwen/qwen3.8-27b` | yes | N on free | – | **too large for the free tier**: about 80,000 tokens, the free limit is 7,000 a minute |
| Groq | `openai/gpt-oss-120b`, `openai/gpt-oss-20b` | yes | N on free | – | **too large for the free tier** (about 65,000 tokens vs 8,000 a minute) |
| Groq | `allam-2-7b` | yes | N | – | **no tool support** |
| Claude | `claude-haiku-5-5` | no (paid API) | **Y** (API) | 1–2.5 s per step, 2 steps | needs an Anthropic provider in the app |
| Claude | `claude-sonnet-5-5` | no (paid API) | **Y** (API) | 1–2.5 s per step, 2 steps | needs an Anthropic provider in the app |

What the failure words mean, and what to do:

| you see | meaning | do |
|---|---|---|
| 404 "no longer available to new users … use models/X" | **retired** | switch to the model the message names |
| 503 "high demand" | **busy** | try again in a minute, or pick another model |
| 429 "exceeded your current quota" | **no free quota** for this model | pick a Flash-Lite model, or add billing to the key |
| 400 "Function calling is not enabled" / "tool calling is not supported" | **no tool support**: it cannot build | pick another model |
| 413 "Request too large … Limit N, Requested M" (Groq) | **too large for the free tier** | another provider, or a paid Groq tier |

## How big one request is

The assistant sends its instructions and the description of every scene tool with each request: about
**80,000 tokens** today (app 1.96), and one command needs at least two requests (the build, then the reply).
That is why per-minute limits around 8,000 tokens can never work. A compact tool set is planned for app 1.97;
the Groq rows above may pass then. Free tiers with daily rather than per-minute limits (Gemini) are fine.

## Claude note

Claude is not a chat provider in the app before 1.97. Adding it as **Custom** with
`https://api.anthropic.com/v1` fails in the browser: the API refuses browser requests that do not send the
header `anthropic-dangerous-direct-browser-access: true`, and the app shows "Could not reach the server".
The Claude times above come from sending the app's exact request (same instructions, all tools, same text)
straight to the API: both models built the cube on the first step and replied on the second.

## How it was tested

- App 1.96.0 in headless Chromium, settings imported from a real export, one run per model (gemini-3.5-flash-lite: 4).
- Every Gemini model the key's model list offered, except image, speech, live and embedding models; the Groq
  chat models with tool support listed in the app.
- A model "works" when a box appears in the scene within 2 minutes.
