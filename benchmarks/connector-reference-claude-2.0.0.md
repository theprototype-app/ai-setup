# Claude connector reference row (2.0.0)

A REFERENCE row, not a ranked entry. The agent is a Claude Code window (Sonnet class, medium effort, a different model
class from the local models in the other tables) working through the app's own connector, on the 2.0.0 release
candidate (2.0.0-next, same tool names as 2.0.0). Use it to see what the 2.0 tool list can do with a strong model, not
to rank local models against it.

How it ran: one interactive window, one run per task, a second page joined the session and scored the same checklists
as the local-model runs (`tools/build-bench/connector.cjs --set ... --builds ...`). Tokens come from the window's
transcript.

| Set | Task | Level | Score | Model calls | Tool calls | Wall (s) | Tokens in (all calls, cache reads included) | Tokens out |
|---|---|---|---|---|---|---|---|---|
| build | game | hard | 6/7 | 19 | 26 | 58 | 1,912,160 | 5,656 |
| build | logic | medium | 5/7 (see note 1) | 10 | 13 | 18 | 1,211,211 | 1,987 |
| build | prop | medium | 7/7 | 5 | 3 | 14 | 651,034 | 1,458 |
| edit | move | easy | 2/2 | 4 | 2 | 4 | 534,035 | 386 |
| edit | recolor | easy | 3/3 | 4 | 2 | 5 | 543,778 | 519 |
| edit | swap | hard | 4/4 | 7 | 5 | 8 | 970,755 | 876 |
| commands | photo | easy | 3/3 | 5 | 3 | 6 | 746,192 | 470 |
| commands | list | easy | 2/2 | 5 | 2 | 4 | 757,835 | 402 |
| village | move-house | medium | 2/2 | 5 | 3 | 6 | 805,245 | 500 |
| village | wheels | hard | 3/3 | 5 | 5 | 9 | 827,205 | 1,156 |
| village | count | easy | 2/2 | 6 | 4 | 8 | 1,013,006 | 795 |

Not in the table: the commands `undo` row. Its first run had nothing to undo (note 2), so its 5/5 is not a result.

## Notes

1. The logic score is not clean: nodes of the earlier game build were still in the scene graph after the harness reset
   (the app's clear did not remove them), so "nodes only" and "graph errors" failed for reasons that are not the model's.
   Treat the build rows as one run each, in a scene that was not fresh.
2. `connector.cjs` did not run a task's `extraSetup` (the assistant steps that make the mistakes an undo task takes
   back). Fixed in this change; the undo row is left to re-run.
3. The token column sums every model call of the window, and the window carries its own long context, so nearly all of
   it is cache reads. It is the window's cost, not the task's: do not compare it with the local models' per-task tokens.
4. The play and select tasks need state that lives in the person's own tab, so they are not scored in connector mode.
5. One run per task, one window: no spread. The transcript's tool-error counter reads 0 for a row where one update
   failed inside an otherwise successful call (a per-item error), so "tool errors" undercounts in this mode.
