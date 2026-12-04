#!/bin/zsh
# Double-click to start the Urdu + English transcriber on its own, at http://localhost:8766.
# Uses Gemini 3.5 Transcribe (GEMINI_API_KEY from the project's .env). Also starts
# the offline Whisper fallback (../whisper, port 8765), if installed and not running.
cd "${0:A:h}"
PY="${0:A:h:h}/.venv/bin/python"
[[ -x "$PY" ]] || { echo "Run ../../start.command once first (it sets up Python)."; read -k1 "?Press any key to close."; exit 1; }
if ! curl -s -o /dev/null http://127.0.0.1:8765/ && "$PY" -c "import importlib.util, sys; sys.exit(importlib.util.find_spec('mlx_whisper') is None)"; then
  echo "Starting the offline fallback transcriber (takes ~10 s)…"
  "$PY" ../whisper/web/server.py 2> >(grep -v -i warning >&2) &
  FALLBACK_PID=$!
  trap 'kill $FALLBACK_PID 2>/dev/null' EXIT INT TERM
fi
(until curl -s -o /dev/null http://localhost:8766/health; do sleep 0.5; done; open http://localhost:8766/) &
"$PY" web/server.py
