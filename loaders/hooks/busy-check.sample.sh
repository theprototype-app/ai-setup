#!/usr/bin/env bash
# Sample busy check for AI_MODEL_BUSY_CMD. ai-model refuses to pull, start or stop when this exits non-zero
# (exit code 3, message "the busy check says this machine is in use"). Copy it, edit the test, and point
# AI_MODEL_BUSY_CMD at your copy. Example: refuse while a timing run asked the machine to stay quiet.
HOLD="${AI_MODEL_HOLD_FILE:-$HOME/.local/state/ai-model/hold}"
[ -e "$HOLD" ] && { echo "hold file present: $HOLD" >&2; exit 1; }
exit 0
