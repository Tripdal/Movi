#!/bin/bash
# Runs an art script with Blender's Python and hides its chatter.
cd "$(dirname "$0")"
"${MOVI_BLENDER_PYTHON:-/home/user/blender/venv/bin/python}" -W ignore "$@" 2>&1 | grep -v "^Fra\|Saved:\|^$\|INFO:\|Draco\|MeshOptimizer\|^Info"
exit "${PIPESTATUS[0]}"
