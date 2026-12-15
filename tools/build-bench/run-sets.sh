#!/bin/bash
# run-sets.sh <out-dir> <model-id> <base-url> [more bench.cjs arguments]
# The edit and commands sets on two app versions, 3 runs per task, then the tables and the tool errors.
# Set NEW_CORE / NEW_URL and OLD_CORE / OLD_URL to the two checkouts and where each one's dev server is served,
# NEW_LABEL / OLD_LABEL to their names (default v2.0.0 / v1.99.1). SETS="edit" or RUNS=1 narrow the run.
# Example: NEW_CORE=~/core-2.0.0 NEW_URL=https://localhost:5173/ OLD_CORE=~/core-1.99.1 OLD_URL=https://localhost:5174/ \
#          tools/build-bench/run-sets.sh out/sets qwen3.8-27b http://127.0.0.1:8080/v1 --no-think 1
set -u
here=$(cd "$(dirname "$0")" && pwd)
out=$1; model=$2; base=$3; shift 3
mkdir -p "$out"
for set in ${SETS:-edit commands}; do
	for side in NEW OLD; do
		core_var=${side}_CORE; url_var=${side}_URL; label_var=${side}_LABEL
		core=${!core_var}; url=${!url_var}
		[ "$side" = NEW ] && label=${NEW_LABEL:-v2.0.0} || label=${OLD_LABEL:-v1.99.1}
		echo "== $model $set $label"
		APP_URL=$url node "$here/bench.cjs" "$core" --preset custom --base-url "$base" --model "$model" --add-cors 1 \
			--set "$set" --turn-min 10 --runs "${RUNS:-3}" --out "$out/$model-$set-$label" --label "$label" "$@" \
			> "$out/$model-$set-$label.log" 2>&1
		echo "   rc=$? rows: $(grep -c '^ROW ' "$out/$model-$set-$label.log")"
		node "$here/summarize.cjs" "$out/$model-$set-$label"
	done
done
node "$here/errors.cjs" "$out"/"$model"-*-*/ 2>/dev/null || true
