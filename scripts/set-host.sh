#!/usr/bin/env bash
#
# Points SAKSHYA at the address other machines will use.
#
#   pnpm host:set              detect this machine's LAN address
#   pnpm host:set 192.168.1.10 use a specific address
#   pnpm host:set sakshya.lan  use a hostname the network can resolve
#   pnpm host:set localhost    back to single-machine
#
# Two things have to agree or single sign-on fails in a way that reads as a
# code fault rather than a configuration one:
#
#   The issuer. Keycloak stamps `iss` into every token from KC_HOSTNAME, and
#   the application validates it against KEYCLOAK_ISSUER. Both derive from
#   SAKSHYA_HOST here so they cannot drift.
#
#   The redirect URIs. Keycloak refuses to send a user back to an address the
#   client has not registered — correctly, since that check is what stops an
#   attacker redirecting an authorisation code to themselves. Those live inside
#   the realm and cannot be interpolated at import, so this updates them
#   through the admin API. Existing entries are kept, so the demo continues to
#   work on localhost as well.
set -euo pipefail

cd "$(dirname "$0")/.."

ENV_FILE=".env"
REQUESTED="${1:-}"

detect_host() {
  # The address on the interface that carries the default route — the one
  # other machines on this network can actually reach.
  ip -4 route get 1.1.1.1 2>/dev/null | grep -oP 'src \K[0-9.]+' | head -1 ||
    hostname -I 2>/dev/null | awk '{print $1}' ||
    echo localhost
}

HOST="${REQUESTED:-$(detect_host)}"
if [[ -z "$HOST" ]]; then
  echo "Could not determine a LAN address. Pass one: pnpm host:set 192.168.1.10" >&2
  exit 1
fi

PORT="${SAKSHYA_PORT:-3000}"
KC_PORT="${KEYCLOAK_PORT:-8081}"

# --- record it, so compose and every later command agree ---------------------
touch "$ENV_FILE"
if grep -q '^SAKSHYA_HOST=' "$ENV_FILE"; then
  sed -i "s|^SAKSHYA_HOST=.*|SAKSHYA_HOST=$HOST|" "$ENV_FILE"
else
  {
    echo "# The address other machines use to reach SAKSHYA. Set by pnpm host:set."
    echo "SAKSHYA_HOST=$HOST"
  } >> "$ENV_FILE"
fi

echo "SAKSHYA_HOST=$HOST"
echo
echo "  application  http://$HOST:$PORT"
echo "  keycloak     http://$HOST:$KC_PORT"
echo
echo "  Postgres, MinIO, Ollama and the OCR sidecar stay bound to loopback."
echo "  They hold the evidence and the credentials, and nothing off this host"
echo "  needs them — every document byte streams through the application."
echo

# --- apply -------------------------------------------------------------------
if ! docker compose ps --status running --services 2>/dev/null | grep -qx keycloak; then
  echo "Keycloak is not running. Start the stack, then re-run this:"
  echo "  docker compose up -d && pnpm host:set $HOST"
  exit 0
fi

echo "Recreating web and keycloak with the new address…"
docker compose up -d web keycloak >/dev/null 2>&1 || true

echo -n "Waiting for Keycloak"
until curl -sf -o /dev/null "http://127.0.0.1:$KC_PORT/realms/sakshya/.well-known/openid-configuration" -m 3 2>/dev/null; do
  echo -n "."
  sleep 3
done
echo " ready"

kc() { docker compose exec -T keycloak /opt/keycloak/bin/kcadm.sh "$@"; }

kc config credentials --server http://localhost:8080 --realm master \
  --user "${KEYCLOAK_ADMIN:-admin}" --password "${KEYCLOAK_ADMIN_PASSWORD:-admin}" >/dev/null

CLIENT_ID=$(kc get clients -r sakshya -q clientId=sakshya-web --fields id 2>/dev/null |
  grep -oE '"[a-f0-9-]{36}"' | tr -d '"' | head -1)

if [[ -z "$CLIENT_ID" ]]; then
  echo "Could not find the sakshya-web client in the realm." >&2
  exit 1
fi

# Merge rather than replace: the localhost entries keep working, so a demo can
# be driven from this machine and from the network at the same time.
EXISTING=$(kc get "clients/$CLIENT_ID" -r sakshya --fields redirectUris 2>/dev/null |
  grep -oE 'http[^"]+' || true)

REDIRECTS=$(printf '%s\n%s\n' "$EXISTING" \
  "http://$HOST:$PORT/api/auth/callback/keycloak" | sort -u | grep . |
  sed 's/.*/"&"/' | paste -sd, -)

ORIGINS="\"http://$HOST:$PORT\",\"http://localhost:$PORT\""

kc update "clients/$CLIENT_ID" -r sakshya \
  -s "redirectUris=[$REDIRECTS]" \
  -s "webOrigins=[$ORIGINS]" \
  -s "attributes.\"post.logout.redirect.uris\"=http://$HOST:$PORT/*##http://localhost:$PORT/*" >/dev/null

echo "Keycloak redirect URIs updated:"
kc get "clients/$CLIENT_ID" -r sakshya --fields redirectUris 2>/dev/null |
  grep -oE 'http[^"]+' | sed 's/^/  /'

echo
echo "Open http://$HOST:$PORT from any machine on this network."
