#!/usr/bin/env bash
# Copies the checkpoint signing key into the volume the containers share.
#
# The key is never generated inside a container: a key that appears on its own
# also reappears on its own when the volume is empty, and every checkpoint
# signed with the previous one silently stops verifying. So it is created once
# on the host by `pnpm keys:init` and installed here, deliberately.
set -euo pipefail

KEY="${CHECKPOINT_KEY_PATH:-.sakshya/checkpoint-key.pem}"

if [[ ! -f "$KEY" ]]; then
  echo "No key at $KEY. Run 'pnpm keys:init' first." >&2
  exit 1
fi

for service in web worker; do
  if docker compose ps --status running --services 2>/dev/null | grep -qx "$service"; then
    docker compose exec -T "$service" sh -c 'mkdir -p /app/.sakshya && cat > /app/.sakshya/checkpoint-key.pem && chmod 600 /app/.sakshya/checkpoint-key.pem' < "$KEY"
    echo "installed into $service"
  else
    echo "$service is not running — start it, then re-run this" >&2
  fi
done

docker compose exec -T web sh -c 'ls -l /app/.sakshya/checkpoint-key.pem'
