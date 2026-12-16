#!/bin/bash
# wave2.sh <out-dir> <model-id> <base-url> [more bench.cjs arguments]
# The whole wave 2 recipe in one command: every set (or the ones in SETS), both app versions, the same seed and task order
# on both sides, a warm-up call, fixed temperature, pictures + quality checks + process metrics, then the tables.
#   NEW_CORE / OLD_CORE  checkouts of the two app versions        NEW_URL / OLD_URL   where each dev server is served
#   NEW_LABEL / OLD_LABEL  names (default v2.0.0 / v1.99.1)         SETS  default "edit commands village heldout build"
#   SIDES (default "NEW OLD"; "NEW" for a smoke)   RUNS (3; 5 for the best two models)   SEED (default: one number for the whole recipe)   TEMPERATURE (default 0.3)
#   BUILDS  narrow to some task ids (e.g. "move,hide")              RAW_DIR  raw model logs, OUTSIDE the repo (default ~/.cache/bench-raw)
#   WRAP  a command that starts a dev server around the run; @TREE@ and @PORT@ are replaced (the Mac uses mac-slot there)
#   MODEL_FILE / LLAMA_BUILD / MODEL_NOTE  pinned versions (see versions.cjs)   PRICE_REF  a name in prices.json
# Example (PC): NEW_CORE=~/core-2.0.0 NEW_URL=https://localhost:5173/ OLD_CORE=~/core-1.99.1 OLD_URL=https://localhost:5174/ \
#   MODEL_FILE=~/models/q.gguf tools/build-bench/wave2.sh out/w2-qwen38 qwen3.8-27b http://127.0.0.1:8080/v1 --no-think 1
# The picture step needs a GPU browser: on the PC run it from the remote 4090 slot (BUILD_BENCH_REMOTE_ONLY=1 refuses a local slot).
set -u
here=$(cd "$(dirname "$0")" && pwd)
out=$1; model=$2; base=$3; shift 3
mkdir -p "$out"
SEED=${SEED:-$(( $(date +%s) % 1000000000 ))}
echo "$SEED" > "$out/seed.txt"
safe=$(echo "$model" | tr '/ ' '__')
for set in ${SETS:-edit commands village heldout build}; do
	for side in ${SIDES:-NEW OLD}; do
		core_var=${side}_CORE; url_var=${side}_URL
		core=${!core_var}; url=${!url_var}
		[ "$side" = NEW ] && label=${NEW_LABEL:-v2.0.0} || label=${OLD_LABEL:-v1.99.1}
		port=${url##*:}; port=${port%/}
		d="$out/$safe-$set-$label"
		[ -f "$d/done" ] && continue
		if [ -z "${NO_HEALTH:-}" ] && ! curl -sf -m 10 "${base%/}/models" >/dev/null; then
			echo "ABORT: model server at $base does not answer /models; no cell started" >&2; exit 3
		fi
		echo "== $model $set $label seed $SEED"
		args=(--preset custom --base-url "$base" --model "$model" --add-cors 1 --set "$set" --turn-min 10 --runs "${RUNS:-3}"
			--out "$d" --label "$label" --seed "$SEED" --temperature "${TEMPERATURE:-0.3}" --warmup 1 --shots 1 --play-smoke 1
			--raw-dir "${RAW_DIR:-$HOME/.cache/bench-raw}" ${PRICE_REF:+--price-ref "$PRICE_REF"}
			${MODEL_FILE:+--model-file "$MODEL_FILE"} ${LLAMA_BUILD:+--llama-build "$LLAMA_BUILD"} ${MODEL_NOTE:+--model-note "$MODEL_NOTE"}
			${BUILDS:+--builds "$BUILDS"} "$@")
		cmd=(env APP_URL=$url node "$here/bench.cjs" "$core" "${args[@]}")
		if [ -n "${WRAP:-}" ]; then
			pre=${WRAP//@TREE@/$core}; pre=${pre//@PORT@/$port}
			eval "$pre -- \"\${cmd[@]}\"" > "$d.log" 2>&1
		else "${cmd[@]}" > "$d.log" 2>&1; fi
		echo "   rc=$? rows: $(grep -c '^ROW ' "$d.log")"
		if [ -z "${NO_HEALTH:-}" ] && ! curl -sf -m 10 "${base%/}/models" >/dev/null; then
			echo "ABORT: model server down after $set $label; cell NOT marked done (discard $d)" >&2; exit 3
		fi
		touch "$d/done"
		node "$here/summarize.cjs" "$d" > "$d/summary.md" 2>&1; head -3 "$d/summary.md"
	done
done
node "$here/errors.cjs" "$out"/"$safe"-*-*/ 2>/dev/null || true
echo "wave2 done: $out (seed $SEED). Tables: $out/*/summary.md  Pictures + quality: $out/*/<task>-r<n>/"
