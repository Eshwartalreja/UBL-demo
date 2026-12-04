#!/usr/bin/env bash
# Online server: the speech transcriber and the website together. If either
# stops, the whole container stops and the host starts it again.
python3 transcriber/gemini/web/server.py &
node server.js &
trap 'kill $(jobs -p) 2>/dev/null; wait; exit 0' TERM INT
wait -n
kill $(jobs -p) 2>/dev/null
exit 1
