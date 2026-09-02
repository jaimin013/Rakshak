#!/usr/bin/env bash
# Pulls the models SAKSHYA needs into the running Ollama container.
#
# Defaults match .env.example: a 3b generation model because the target machine
# is CPU-only, and bge-m3 for 1024-dimension multilingual embeddings.
set -euo pipefail

CHAT_MODEL="${OLLAMA_CHAT_MODEL:-qwen2.5:3b-instruct}"
EMBED_MODEL="${OLLAMA_EMBED_MODEL:-bge-m3}"

if docker compose ps --status running --services 2>/dev/null | grep -qx ollama; then
  run() { docker compose exec -T ollama ollama "$@"; }
  echo "pulling into the ollama container"
elif command -v ollama >/dev/null 2>&1; then
  run() { ollama "$@"; }
  echo "pulling with the local ollama binary"
else
  echo "error: neither a running ollama container nor a local ollama binary was found" >&2
  echo "       start the stack first: docker compose up -d ollama" >&2
  exit 1
fi

for model in "$CHAT_MODEL" "$EMBED_MODEL"; do
  echo "--- $model"
  run pull "$model"
done

run list
