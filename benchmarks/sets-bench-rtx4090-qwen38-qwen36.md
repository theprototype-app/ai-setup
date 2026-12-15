# Edit and commands sets on an RTX 4090: Qwen3.8 27B and Qwen3.6 35B-A3B, app 2.0.0 vs 1.99.1

The new [edit and commands sets](../tools/build-bench/README.md#edit-and-commands-sets) of the build bench: short
tasks on a fixed start scene, through the app's own assistant, scored from the scene state and the app's own log of
tool calls (never from the model's words). Same models, server and settings as the
[build bench on this card](build-bench-rtx4090-qwen38-qwen36.md).

- Builds: core tags `v2.0.0` and `v1.99.1`, each on its own dev server. 3 runs per cell: 10 tasks x 3 runs x 2 apps x 2 models = 120 runs, plus the village set below.
- Models (llama.cpp b12969 Linux CUDA build, `--jinja`, flash attention, 64k context):
  - Qwen3.8 27B, UD-Q4_K_M, all layers on the card, thinking **off**.
  - Qwen3.6 35B-A3B, UD-Q4_K_M, 8 expert layers on the CPU, thinking **on**.
- Both apps give a local model the same short list of 14 tools plus a help tool that names the rest; the person's
  tools (select, Play) are reached through the help tool.
- Select and Play ask the person first, on their screen. The harness answers "This time", as the person would.
- The browser that renders the scene shares the card. Wall times are indicative.
- A cell shows the median score of 3 runs, then (lowest - highest). Totals add the task medians.

## Edit set

| task | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.6-35b-a3b v1.99.1 | qwen3.6-35b-a3b v2.0.0 |
|---|---|---|---|---|
| move | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| rename | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) |
| recolor | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) | 3/3 (2-3) |
| logic | 5/5 (4-5) | 5/5 (3-5) | 5/5 (2-5) | 5/5 (3-5) |
| swap | 3/4 (3-4) | 4/4 (4-4) | 4/4 (4-4) | 4/4 (4-4) |
| **sum of task medians** | 16/17 | 17/17 | 17/17 | 17/17 |
| **runs at full marks** | 12/15 | 14/15 | 14/15 | 13/15 |
| **tool calls (all runs)** | 31 | 48 | 23 | 29 |
| **tool errors (all runs)** | 0 | 3 | 0 | 1 |
| **median wall s per task** | 6.6 | 6.6 | 12.6 | 11 |
| **median tokens in / out per task** | 41k / 168 | 41k / 173 | 41k / 543 | 41k / 372 |

All four cells are at or next to full marks: these five edits (move, rename, recolour, logic on an existing scene,
swap a part) are easy for both models on both apps. The misses are flow logic (a graph with a wiring mistake the
app's own check finds) and one 1.99.1 swap that left the new part out of the group.

## Commands set

| task | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.6-35b-a3b v1.99.1 | qwen3.6-35b-a3b v2.0.0 |
|---|---|---|---|---|
| play | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) | 3/3 (3-3) |
| undo | 5/5 (5-5) | 5/5 (5-5) | 4/5 (3-5) | 5/5 (5-5) |
| photo | 2/3 (2-2) | 2/3 (2-2) | 3/3 (2-3) | 2/3 (2-2) |
| list | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| select | 0/2 (0-1) | 2/2 (1-2) | 1/2 (0-1) | 1/2 (1-1) |
| **sum of task medians** | 12/15 | 14/15 | 13/15 | 13/15 |
| **runs at full marks** | 9/15 | 11/15 | 9/15 | 9/15 |
| **tool calls (all runs)** | 70 | 30 | 43 | 26 |
| **tool errors (all runs)** | 6 | 0 | 1 | 1 |
| **median wall s per task** | 13.6 | 9.6 | 25.6 | 15.6 |
| **median tokens in / out per task** | 57k / 78 | 93k / 165 | 40k / 416 | 57k / 692 |

- **select** is the task that moves. On 1.99.1 the select call in the shape its own error text asks for (`uuids` beside
  `action`) was run as a delete: in all 3 Qwen3.8 runs and 1 of 3 Qwen3.6 runs the Chair and the Table were removed.
  The model then undid it or rebuilt them as new objects (2 Qwen3.8 runs and the Qwen3.6 run end with copies, so
  "nothing else changed" fails too). 2.0.0 takes the fields inside `select: {...}` and never deleted anything, but select
  is not in the short list: Qwen3.6 never found it through the help tool (0 select calls in 3 runs); Qwen3.8 found it in 2 of 3.
- **photo** cannot pass on either app with these text-only models. 2.0.0 has no photo tool in the app's own assistant
  (it moved to the connector's `screenshot`); on 1.99.1 `take_photo` works, but its answer reaches a text-only model as
  about 560k tokens of text and overflows the 64k context. So photo scores the rename only.
- **play** and **undo** pass everywhere (undo: the assistant's own two last changes taken back with its undo tool,
  then the undo history read). **list** (count the crates, write the count on the Sign) passes everywhere: the app
  sends a scene summary with every prompt, so no listing call is needed.
- 2.0.0 was faster on commands for both models (median 9.6 vs 13.6 s per task for Qwen3.8, 15.6 vs 25.6 s for Qwen3.6),
  mostly because 1.99.1 spent calls repairing the deleted objects.

## Extension: a bigger scene and worked examples (Qwen3.8 27B)

Qwen3.8 27B was the better of the two (full marks on more runs, about twice as fast), so it got two extensions:

1. **More scene, more objects.** The `village` set: about 50 objects, nested groups (3 houses, 6 trees, a well, a cart,
   4 street lamps), parts that share a name in different groups (each house has a Door and a Roof), and 7 tasks:
   move a whole house, recolour the three house roofs but not the well's, rename one of three doors, swap the cart's
   four wheels for spheres, key logic that moves a group, count the trees, select the three doors.
2. **More tool examples in its prompt.** Ten worked tool-call examples before the task
   ([examples-2.0.0.txt](../tools/build-bench/examples-2.0.0.txt)): move, rename and recolour in one call, find by
   name, reparent, replace a part, look up node types, flow logic as text, select, Play, undo. Two versions: the first
   said only "call again with its confirmId" for a question to the person; the second says to repeat the same call with
   all the same arguments.

| task | qwen3.8-27b v1.99.1 | qwen3.8-27b v2.0.0 | qwen3.8-27b v2.0.0 + examples (first version) |
|---|---|---|---|
| move-house | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| roofs | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| rename-door | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| wheels | 3/3 (3-3) | 3/3 (3-3) | 3/3 (2-3) |
| logic-cart | 4/4 (2-4) | 4/4 (4-4) | 4/4 (4-4) |
| count | 2/2 (2-2) | 2/2 (2-2) | 2/2 (2-2) |
| select-doors | 0/2 (0-0) | 2/2 (1-2) | 1/2 (1-1) |
| **sum of task medians** | 15/17 | 17/17 | 16/17 |
| **runs at full marks** | 17/21 | 20/21 | 17/21 |
| **tool calls (all runs)** | 109 | 75 | 138 |
| **tool errors (all runs)** | 5 | 23 | 79 |
| **median wall s per task** | 13.6 | 13.2 | 14.2 |
| **median tokens in / out per task** | 71k / 143 | 71k / 144 | 72k / 143 |

- The bigger scene did not make Qwen3.8 worse on 2.0.0: full marks by median on every task, 20 of 21 runs at full
  marks. Parts that share a name (three Doors, four Roofs) were found through their groups every time.
- On 1.99.1 every `select-doors` run ran the select call as a delete again (all 3 doors removed, then rebuilt as new
  objects), and one `logic-cart` run moved the cart with a Script node instead of flow nodes.
- **Examples did not help, and their wording mattered.** With the first examples the score fell by one point (select)
  and tool errors rose from 23 to 79: the model followed the example line "call again with its confirmId" and repeated
  the select call without its `uuids`. The second examples (repeat with all the same arguments) were stopped after 6 of
  21 runs to free the card for a release test: those 6 (one run of each task but select) all scored full marks with no
  tool error; their wall times are not comparable (the card was shared). The rest is listed below as left to run.
- Tokens per task are the same with and without examples (about 72k in): the examples add a few hundred tokens to a
  prompt that is mostly the app's own tool list and scene summary.

## Which tool and argument the models get wrong (2.0.0)

Every run now logs each tool call with its arguments and its error (`calls.jsonl`, grouped by `errors.cjs`).
On the edit and commands sets the error rate was low (3.8 % of calls on 2.0.0, 4.2 % on 1.99.1). The most frequent
2.0.0 mistakes over all sets of this page, the build set included (3 more Qwen3.8 runs of game, logic, prop on 2.0.0):

| calls | runs | tool | argument keys sent | error (first words) |
|---|---|---|---|---|
| 16 | 1 | show | action,select | select |
| 8 | 4 | create_flow_nodes | graph,text | could not read the graph text |
| 5 | 5 | describe_node_types | group | no node group "…" |
| 4 | 4 | list_scene | flow | no flow graph "…": use "…" or an object uuid that has a flow |
| 1 | 1 | show | action,select | show camera takes its fields inside its own object |
| 1 | 1 | show | action,confirmId,wait | select |
| 1 | 1 | set_light | ambient,shadowQuality,sun | sun |
| 1 | 1 | create_behaviour | name,source | the behaviour was NOT applied |
| 1 | 1 | create_flow_nodes | graph,text | nothing was created |
| 1 | 1 | edit_behaviour | name,source | the behaviour was NOT applied |

What they mean, most frequent first:

1. **A question to the person, repeated without its arguments.** Select asks the person first; the model then calls
   `show` again with only `confirmId` (or `select: {mode}`) and leaves out the `uuids`, gets an error and keeps trying
   until the app paces it. The answer already says "the same arguments plus confirmId". 17 of the 39 errors.
2. **Flow graph text.** Wires written as node data (`{ toggle: o }`), a backwards arrow (`<-`), a JSON edge list
   inside `text`, an unquoted word where a number or string is expected.
3. **Guessed node groups.** `describe_node_types {group: "Motion"}` or `"Actions"`; the app's groups are named
   differently (Animation, Scene, ...).
4. **Reading a graph that does not exist yet.** `list_scene {flow: <uuid>}` on an object before its graph is made.
5. Single cases: a sun direction pointing up in `set_light`; a behaviour script with lint issues.

The first and third point at small text changes in the tools' answers (keep the asked call's arguments, accept
common group names); the second at a clearer example of the graph text format.

## Run it

```
NEW_CORE=/path/to/core-2.0.0 NEW_URL=https://localhost:5173/ OLD_CORE=/path/to/core-1.99.1 OLD_URL=https://localhost:5174/ \
  tools/build-bench/run-sets.sh out/sets qwen3.8-27b http://127.0.0.1:8080/v1 --no-think 1
SETS=village RUNS=3 ... tools/build-bench/run-sets.sh ...   # the bigger scene
```

## Left to run

- The rest of the second-examples village cell (select-doors and runs 2 and 3; stopped to free the card for a release test).
- The same sets on the Mac models (Qwen3.8 27B 4-bit, Nemotron 3.5 Super, GLM-5.3-Flash), with `run-sets.sh`.
