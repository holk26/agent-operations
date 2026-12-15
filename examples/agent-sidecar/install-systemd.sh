#!/usr/bin/env bash
# Install the Agent Operations sidecar as a systemd user service (auto-start + auto-restart).
# Usage:
#   CONTROL_PLANE_URL=https://ops.example.com AGENT_TOKEN=... AGENT_COMMAND='hermes chat -q "$TASK_PROMPT" --oneshot' \
#     ./examples/agent-sidecar/install-systemd.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/agent-operations"
ENV_FILE="$ENV_DIR/sidecar.env"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT_FILE="$UNIT_DIR/agent-operations-sidecar.service"

PNPM_BIN="$(command -v pnpm || true)"
if [[ -z "$PNPM_BIN" ]]; then
  echo "error: pnpm not found in PATH" >&2
  exit 1
fi

if [[ ! -f "$ENV_FILE" ]]; then
  if [[ -z "${AGENT_TOKEN:-}" || -z "${CONTROL_PLANE_URL:-}" ]]; then
    echo "Set CONTROL_PLANE_URL and AGENT_TOKEN on first install (AGENT_COMMAND is optional)." >&2
    exit 1
  fi
  mkdir -p "$ENV_DIR"
  umask 077
  {
    printf 'CONTROL_PLANE_URL=%s\n' "$CONTROL_PLANE_URL"
    printf 'AGENT_TOKEN=%s\n' "$AGENT_TOKEN"
    if [[ -n "${AGENT_COMMAND:-}" ]]; then printf 'AGENT_COMMAND=%s\n' "$AGENT_COMMAND"; fi
    if [[ -n "${AGENT_INSTRUCTIONS:-}" ]]; then printf 'AGENT_INSTRUCTIONS=%s\n' "$AGENT_INSTRUCTIONS"; fi
  } > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "Wrote $ENV_FILE (mode 600)"
fi

mkdir -p "$UNIT_DIR"
cat > "$UNIT_FILE" <<UNIT
[Unit]
Description=Agent Operations sidecar
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$REPO_ROOT
EnvironmentFile=$ENV_FILE
ExecStart=$PNPM_BIN --filter @ao/agent-sidecar-example start
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
UNIT

systemctl --user daemon-reload
systemctl --user enable --now agent-operations-sidecar.service
echo "Installed and started agent-operations-sidecar.service"
echo "Logs:   journalctl --user -u agent-operations-sidecar.service -f"
echo "Tip:    run 'sudo loginctl enable-linger $USER' once to keep it running after logout."
