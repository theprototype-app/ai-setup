# Edit and commands sets on a Mac: Qwen3.8 27B 4-bit, app 2.0.0 vs 1.99.1

The [edit and commands sets](../tools/build-bench/README.md#edit-and-commands-sets) of the build bench, run on an
Apple Silicon Mac with the same model as the [Mac build bench](build-bench-local-models-2.0.0.md). Same method as the
[RTX 4090 page](sets-bench-rtx4090-qwen38-qwen36.md): short tasks on a fixed start scene, scored from the scene state
and the app's own tool log. Select and Play ask the person first; the harness answers "This time".

- Builds: core tags `v2.0.0` and `v1.99.1`, each on its own dev server. 3 runs per cell, 10 tasks x 3 runs x 2 apps = 60 runs.
- Model: Qwen3.8 27B, MLX 4-bit (mlx_lm server), thinking **off**, local short list of 14 tools plus the help tool.
- A cell shows the median score of 3 runs, then (lowest - highest). Totals add the task medians.
- Only this model: it was the best of the three Mac models in the build bench, so the others were not run here.

## Edit set

| task | v1.99.1 | v2.0.0 |
|---|---|---|
| move | 2/2 (2-2) | 2/2 (2-2) |
| rename | 3/3 (3-3) | 3/3 (3-3) |
| recolor | 3/3 (3-3) | 3/3 (3-3) |
| logic | 5/5 (5-5) | 3/5 (1-5) |
| swap | 4/4 (4-4) | 4/4 (4-4) |
| **sum of task medians** | 17/17 | 15/17 |
| **runs at full marks** | 15/15 | 13/15 |
| **tool calls (all runs)** | 49 | 79 |

The two lost runs are both "add logic". In one 2.0.0 run the model sent `create_flow_nodes` a text the app could not
read, 14 times, and stopped at 1/5 after 122 s (36 model calls). The other 2.0.0 runs of that task took 7 and 4 tool calls.

## Commands set

| task | v1.99.1 | v2.0.0 |
|---|---|---|
| play | 3/3 (3-3) | 3/3 (3-3) |
| undo history | 5/5 (5-5) | 5/5 (5-5) |
| screenshot | 2/3 (2-2) | 2/3 (2-2) |
| list | 2/2 (2-2) | 2/2 (2-2) |
| select | 0/2 (0-0) | 2/2 (2-2) |
| **sum of task medians** | 12/15 | 14/15 |
| **runs at full marks** | 9/15 | 12/15 |
| **tool calls (all runs)** | 152 | 90 |

- Select: on 1.99.1 all 3 runs scored 0 with 24 to 36 model calls each; the model kept retrying select (the 4090 page
  traces this on 1.99.1 to select calls being re-routed to a delete; not checked separately here). On 2.0.0 select takes 2 tool calls and 29 to 40 s.
- Screenshot: 1.99.1 took 431 to 439 s per run (the picture reaches a text-only model as a very large message and the
  request fails); 2.0.0 answers in 5 to 6 s in 2 of 3 runs (the third took 80 s and 35 tool calls). Both score 2/3.
- Wall time of the whole commands set: 2.0.0 took 7.9 min, 1.99.1 took 36 min.

## Tool errors (all 60 runs)

19 of 289 tool calls answered with an error (6.6 %). 14 of them are the one `create_flow_nodes` run above; the rest are
single `undo_last` calls with a redo or an empty history and one `list_scene` note lookup.

## Reading

On this model 2.0.0 is better on commands (select works, the screenshot no longer stalls) and equal on three of four
edit tasks, with one weak spot: one of three "add logic" runs lost its way in the graph text syntax. Three runs per
cell is small; the 4090 page has the same tasks with a different model server.
