#!/bin/zsh
# macOS launcher: double-click in Finder (or run ./start.command) to start the
# demo at http://localhost:3000. Uses Node from ~/.local/node if it isn't on PATH,
# installs packages on first run, starts speech recognition (transcriber/: Gemini
# 3.5 Transcribe, with offline Whisper as an optional fallback) and opens the form.
cd "${0:A:h}"
[[ -x "$HOME/.local/node/bin/node" ]] && export PATH="$HOME/.local/node/bin:$PATH"
if ! command -v node >/dev/null; then
  echo "Node.js not found. Install it from https://nodejs.org (LTS) and try again."
  read -k1 "?Press any key to close."; exit 1
fi
[[ -d node_modules/sherpa-onnx-darwin-arm64 || -d node_modules/sherpa-onnx-darwin-x64 ]] || npm install || exit 1

# Speech recognition, from this folder's transcriber/ (each skipped if already running):
#   port 8766  Gemini 3.5 Transcribe (transcriber/gemini): the main transcriber
#   port 8765  offline Whisper (transcriber/whisper): optional fallback if Gemini is unavailable
T="$PWD/transcriber"; PY="$T/.venv/bin/python"
if [[ ! -x "$PY" ]]; then
  echo "First run: setting up speech recognition (a small Python environment)…"
  UV=$(command -v uv || echo "$T/.tools/uv")
  if [[ -x "$UV" ]]; then
    "$UV" venv -q --python 3.12 "$T/.venv" && "$UV" pip install -q --python "$PY" -r "$T/requirements.txt"
  elif command -v python3 >/dev/null; then
    python3 -m venv "$T/.venv" && "$PY" -m pip install -q -r "$T/requirements.txt"
  fi
fi
PIDS=()
if [[ -x "$PY" ]] && "$PY" -c "import numpy" 2>/dev/null; then
  if "$PY" -c "import importlib.util, sys; sys.exit(importlib.util.find_spec('mlx_whisper') is None)"; then
    if ! curl -s -o /dev/null http://127.0.0.1:8765/; then
      echo "Starting the fallback speech recognizer (loading the model takes ~10 s)…"
      "$PY" "$T/whisper/web/server.py" 2> >(grep -v -i warning >&2) &
      PIDS+=($!)
    fi
  else
    echo "(Optional offline fallback not installed: run transcriber/whisper/install.command to add it.)"
  fi
  if ! curl -s -o /dev/null http://127.0.0.1:8766/health; then
    echo "Starting speech recognition (Gemini 3.5 Transcribe)…"
    "$PY" "$T/gemini/web/server.py" &
    PIDS+=($!)
  fi
  trap 'kill ${PIDS[@]} 2>/dev/null' EXIT INT TERM
else
  echo "Speech recognition could not be set up (it needs uv or python3) — Ayesha will only understand typed messages."
fi

PORT=${PORT:-3000}
(until curl -s -o /dev/null "http://localhost:$PORT/"; do sleep 1; done; open "http://localhost:$PORT/form.html") &
node server.js
