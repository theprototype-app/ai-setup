# Claude through the API: what we measured (Dec 2026)

Four measurements taken 12-13 Dec 2026 while preparing theprototype 2.0, all with
`claude-sonnet-5-5` on a project API key. They answer: how much does one build cost, why did a
newer model score lower than an older one, and what do a shorter tool list and prompt caching buy.

Further API runs are paused for now; the next round (on a 2.x release) will be added here with
before/after tables.

## 1. Build cost on 1.99.1 (the yardstick)

Three fixed builds through the app's own AI assistant, 3 runs each, with the build bench
([tools/build-bench](https://github.com/theprototype-app/ai-setup/pull/20)). Median (lowest - highest).

| build | score (of 7) | time (s) | model calls | tool calls | tokens in | tokens out | cost (USD) |
|---|---|---|---|---|---|---|---|
| small game | 6 (6 - 6) | 48.5 (42.1 - 56.5) | 8 (8 - 14) | 19 (18 - 22) | 968k (951k - 1,701k) | 4,635 | 3.0 (2.9 - 5.2) |
| game logic (flow nodes) | 6 (6 - 6) | 17.3 (13.6 - 18.2) | 4 (3 - 4) | 5 (4 - 5) | 463k (343k - 463k) | 765 | 1.4 (1.0 - 1.4) |
| 3D prop | 7 (7 - 7) | 29.3 (22.6 - 29.9) | 3 (3 - 4) | 4 (3 - 7) | 342k (342k - 462k) | 2,578 | 1.1 (1.1 - 1.4) |

Almost all of the cost is input: each model call re-sends the tool list (next section), so a build
with many calls costs most.

## 2. Where the input tokens go

One request with the app's full tool profile, empty scene:

| part | tokens | share |
|---|---|---|
| tool list (117 tools: descriptions + JSON schemas) | 107,710 | 93.7% |
| system prompt | 7,230 | 6.3% |
| scene summary (empty scene) | ~15 | ~0% |
| **first request in total** | **~115,000** | |

The five heaviest tools alone are about 27.7k tokens (26% of the list).

## 3. Prompt caching

Two `cache_control` marks (end of the tool list, end of the system prompt) and a byte-stable
request prefix (tools and system text identical from call to call; the changing scene goes last).

| | without | with |
|---|---|---|
| cache hit rate, whole chat | 0% | 87% |
| cache hit rate after the first request | 0% | 99.7% |
| input cost from the 2nd request on | 100% | 18-25% (75-82% lower) |
| time to answer, per call | 2.3 s | 1.6 s |

Lesson: anything that changes inside the prefix (a timestamp, the scene, tool order) breaks the cache
for everything after it. Keep stable content first.

## 4. Arguments sent as text: the biggest single effect

`claude-sonnet-5-5` often sends list and object arguments as JSON **text** (`"[1,2,3]"` instead of
`[1,2,3]`). A strict schema check refuses these calls (`expected array, got string`) and the model
retries, so builds take longer and many fail.

Agent build score, 23 tasks, 10 runs each:

| | score (of 23) | calls refused |
|---|---|---|
| earlier baseline (app 1.72, older Claude model) | 18.65 | |
| `claude-sonnet-5-5`, strict check | 9.40 | 39.5% |
| `claude-sonnet-5-5`, check accepts text that parses to the right type | **20.15** (sd 1.5) | 3.2% |

The fix: when an argument should be a list or object and arrives as a string, parse it; accept it
only if the parsed value has the right type, otherwise refuse as before. If you run your own MCP
server or tool layer for Claude, check how often your calls are refused for this reason.

## 5. A shorter tool list

Trimming the tool descriptions (49 tools, 123 KB to 108 KB; help text moved to a "what can you do"
tool, safety and consent sentences kept word for word):

| | full | trimmed |
|---|---|---|
| right tool chosen (of 162) | 126.0 | 132.2 |
| agent build score (of 23, 3 runs, before the fix in section 4) | 9.3 (sd 0.5) | 10.5 (sd 1.2) |

Shorter was not worse and picked tools a little better. One task (a hit sound) needed twice the
calls with the trim; the others were equal or cheaper.

## How these were run

- Model `claude-sonnet-5-5`, project API key, app versions 1.99.0 / 1.99.1.
- Build bench: three builds x 3 runs; agent score: 23 tasks x 10 runs; tool choice: a 162-point test.
- Scores check what was built (scene contents), not how it plays.
- Cost is what the run reported; 1.99.1 has no prompt caching, so section 1 is uncached.
