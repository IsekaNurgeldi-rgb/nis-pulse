#!/usr/bin/env bash
# Runs our fine-tuned Qwen for the live NIS Pulse site from this Mac, for free:
#   mlx_lm.server (model + adapter) -> auth_proxy.py (secret) -> Cloudflare quick tunnel
# and tells the site the tunnel's address. The AI works while this runs and the Mac is awake.
#
#   cd ml && ./serve_site.sh            (stop with Ctrl+C)
#
# Needs ml/.ai-key: the registration secret whose SHA-256 is in src/server/ai/own-model.ts.
# No hosting settings to change: the site stores the address and a per-run token itself.
set -euo pipefail
cd "$(dirname "$0")"

SITE_URL="${SITE_URL:-https://nis-pulse-kappa.vercel.app}"
SIZE="${SIZE:-4b}"
BASE="models/qwen3.5-${SIZE}-4bit"
ADAPTERS="adapters/qwen3.5-${SIZE}"
PY=.venv/bin/python
LOGS=logs; mkdir -p "$LOGS" bin

[ -x "$PY" ] || { echo "Run 'make setup' first."; exit 1; }
[ -d "$BASE" ] || { echo "No base model in $BASE. Run 'make base' or 'make base-mlx'."; exit 1; }
# The first adapter (iter 200) overfit and loops on one refusal, so the plain base model is the default.
# USE_ADAPTER=1 ./serve_site.sh serves the adapter once a better one is trained.
ADAPTER_ARGS=()
if [ "${USE_ADAPTER:-0}" = 1 ]; then
  [ -f "$ADAPTERS/adapters.safetensors" ] || { echo "No trained adapter in $ADAPTERS. Run 'make train'."; exit 1; }
  ADAPTER_ARGS=(--adapter-path "$ADAPTERS")
fi

[ -s .ai-key ] || { echo "Missing ml/.ai-key (the registration secret)."; exit 1; }
KEY="$(tr -d '[:space:]' < .ai-key)"
# Fresh token for this run: the proxy demands it, the site gets it with the address.
umask 077; openssl rand -hex 32 > .run-token; TOKEN="$(cat .run-token)"

CF=bin/cloudflared
if [ ! -x "$CF" ]; then
  if command -v cloudflared >/dev/null; then CF="$(command -v cloudflared)"; else
    echo "Downloading cloudflared…"
    curl -fsSL -o bin/cloudflared.tgz https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-arm64.tgz
    tar -xzf bin/cloudflared.tgz -C bin && rm bin/cloudflared.tgz && chmod +x bin/cloudflared
  fi
fi

pids=()
cleanup() { kill "${pids[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

echo "Starting the model…"
.venv/bin/mlx_lm.server --model "$BASE" ${ADAPTER_ARGS[@]+"${ADAPTER_ARGS[@]}"} --host 127.0.0.1 --port 8080 \
  --chat-template-args '{"enable_thinking": false}' >"$LOGS/model.log" 2>&1 &
pids+=($!)
for _ in $(seq 1 120); do curl -fs http://127.0.0.1:8080/v1/models >/dev/null 2>&1 && break; sleep 1; done
curl -fs http://127.0.0.1:8080/v1/models >/dev/null || { echo "Model did not start, see $LOGS/model.log"; exit 1; }

"$PY" auth_proxy.py --listen 8787 --upstream 8080 --key-file .run-token >"$LOGS/proxy.log" 2>&1 &
pids+=($!)

echo "Opening the tunnel…"
"$CF" tunnel --no-autoupdate --url http://127.0.0.1:8787 >"$LOGS/tunnel.log" 2>&1 &
pids+=($!)
URL=""
for _ in $(seq 1 60); do
  URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOGS/tunnel.log" | head -1 || true)"
  [ -n "$URL" ] && break; sleep 1
done
[ -n "$URL" ] || { echo "Tunnel did not start, see $LOGS/tunnel.log"; exit 1; }

register() {
  curl -fsS -X POST "$SITE_URL/api/ai/endpoint" -H "authorization: Bearer $KEY" \
    -H "content-type: application/json" -d "{\"baseUrl\":\"$URL/v1\",\"token\":\"$TOKEN\"}" >/dev/null
}
for i in 1 2 3 4 5; do register && break || { echo "Site did not accept the address yet (try $i/5)"; sleep 10; }; done

echo
echo "Pulse AI is live on $SITE_URL through $URL"
echo "Keep this window open. The Mac stays awake while it runs. Ctrl+C to stop."
caffeinate -dimsu -w $$ &
pids+=($!)
# Re-register every 10 minutes in case the site lost the address.
while true; do sleep 600 & wait $!; register || echo "Could not reach the site, will retry"; done
