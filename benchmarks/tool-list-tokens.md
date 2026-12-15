# Tool-list size per request: 1.99.1 vs 2.0.0

What an MCP client pays in prompt tokens on every request just to hold the tool list (`tools/list`) plus the server instructions, counted with two local open tokenizers. No model was run; this is tokenizer counting only.

- Apps: core `tools/agent` at tag v1.99.1 and tag v2.0.0 (`mcp --static-tools --tools full|compact`, the real server over stdio, `initialize` + `tools/list`). Hosted list: the Worker catalog (`tools.json`) as deployed with 1.99.1 (catalog from core v1.98.0) and the 2.0 catalog resync of 14 Dec (resynced 14 Dec, the day before the tag; core 353 commits after 1.99.1).
- Tokenizers: **Qwen3.8** (`tokenizer.json` of Qwen3.8-27B) and **Nemotron** (NVIDIA Nemotron Nano 9B v2). Numbers are for the tools as JSON (name, description, input schema, annotations), compact separators, the way a client sends them. A chat template adds a little per tool on top (a few tokens each); it is not counted. Claude counts differ (its tokenizer is not open), so these are for local models.
- `list` = the whole `tools` array counted at once; `instr` = the server instructions text.

## Totals

| list | tools 1.99.1 | tools 2.0.0 | Qwen3.8 1.99.1 | Qwen3.8 2.0.0 | change | Nemotron 1.99.1 | Nemotron 2.0.0 | change |
|---|---|---|---|---|---|---|---|---|
| local connector, compact (default) | 51 | 46 | 32,309 | 26,126 | -19 % | 34,242 | 27,604 | -19 % |
| local connector, full | 139 | 128 | 75,669 | 58,017 | -23 % | 79,239 | 61,114 | -23 % |
| hosted connector (what claude.ai lists) | 37 | 36 | 28,998 | 24,490 | -16 % | 30,768 | 25,912 | -16 % |
| hosted, listed + fine tools behind the families | 135 | 128 | 77,075 | 71,747 | -7 % | 81,301 | 75,596 | -7 % |

Server instructions (text the client also receives once, at `initialize`): local 405 to 422 Qwen tokens, hosted 201 to 206. Small next to the list.

## Reading it

- The default local list (compact) drops from 32,309 to 26,126 Qwen tokens (-19 %) and from 51 to 46 tools. The full list drops 23 %.
- Both tokenizers agree within about 6 %, with Nemotron slightly higher; the change between versions is the same to within a point or two.
- 26k tokens is still a lot for a small local context: with a 32k window the compact list alone leaves little room for the conversation.
- The in-app assistant uses its own, shorter list (the chat profile), not these; its size is not counted here.
- The hosted Worker lists only the families (36 tools); the fine tools behind them are reached through the family's `action`, so they cost nothing until used. The last row shows what the hosted list would cost if every fine tool were listed.

## Heaviest tools (compact local list, Qwen3.8 tokens)

| tool | 1.99.1 | 2.0.0 |
|---|---|---|
| set_look | 3369 | 1286 |
| edit_shape | 2529 | 1497 |
| create_shape | 2342 | 1579 |
| show | 2023 | 1167 |
| screenshot | 1647 | 1032 |
| create_objects | 1621 | 913 |
| update_objects | 982 | 1300 |
| run | 1228 | - |
| status | 518 | 1111 |
| game_setup | 1051 | 1051 |
| scene | 737 | 955 |
| files | 850 | 850 |
| effects | 833 | 833 |
| list_scene | 776 | 818 |
| rig | 807 | 809 |

Per-tool counts for every list and both tokenizers: [tool-list-tokens.csv](tool-list-tokens.csv).

## Method, to repeat it

1. Extract `tools/agent` at each tag; `npm ci`.
2. Start `node src/cli.js mcp --static-tools --tools compact|full` with an empty home directory, send `initialize` and `tools/list` over stdio, save the answer.
3. For the hosted list, compile the Worker's `catalog/tools.json` with its own `compileCatalog`, and take `tools` (listed) and `tools` plus `members` (fine).
4. Encode each tool object (and the whole array) with the `tokenizers` library and the model's own `tokenizer.json`.
