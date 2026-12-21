#!/usr/bin/env bash
# Prepara Salesforce CLI y autentica la org "validpersan" en sesiones en la nube.
# Requiere la variable de entorno SF_AUTH_URL (force://...), configurada en el entorno cloud.
# Nunca imprime el valor de SF_AUTH_URL.
set -euo pipefail

export SF_AUTOUPDATE_DISABLE=true SF_DISABLE_TELEMETRY=true

if ! command -v sf >/dev/null 2>&1; then
  echo "Instalando Salesforce CLI..."
  # En sesiones cloud NO_PROXY puede incluir registry.npmjs.org y npm intenta resolverlo directo
  # (ENOTFOUND). Se fuerza el paso por el proxy de la sesión, que aplica la política de red.
  if ! NO_PROXY="localhost,127.0.0.1" no_proxy="localhost,127.0.0.1" npm_config_noproxy="" \
    npm install --global @salesforce/cli >/tmp/sf-install.log 2>&1; then
    echo "No se pudo instalar Salesforce CLI. Ultimas lineas del log:" >&2
    tail -5 /tmp/sf-install.log >&2
    exit 1
  fi
fi

if [ -z "${SF_AUTH_URL:-}" ]; then
  echo "SF_AUTH_URL no esta definida: se omite el login en la org." >&2
  exit 0
fi

tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
printf '%s' "$SF_AUTH_URL" > "$tmp"
sf org login sfdx-url --sfdx-url-file "$tmp" --alias validpersan --set-default >/dev/null
sf org display --target-org validpersan --json | grep -o '"connectedStatus": *"[^"]*"' || true
