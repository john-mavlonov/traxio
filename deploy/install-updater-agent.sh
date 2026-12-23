#!/usr/bin/env bash
set -euo pipefail

# TRAXIO 1-Click Browser Updater Agent Installer
# Installs systemd service `traxio-updater.service` listening ONLY on internal Docker bridge (port 9912).

INSTALL_DIR="${TRAXIO_APP_DIR:-/opt/traxio-src}"
AGENT_DEST="/usr/local/bin/traxio-updater-agent.py"
SERVICE_FILE="/etc/systemd/system/traxio-updater.service"
ENV_FILE="${INSTALL_DIR}/.env"
PORT="9912"

if [ "$(id -u)" -ne 0 ]; then
  echo "Запустите с sudo: sudo bash $0"
  exit 1
fi

if [ ! -f "${INSTALL_DIR}/deploy/traxio-updater-agent.py" ]; then
  echo "Файл ${INSTALL_DIR}/deploy/traxio-updater-agent.py не найден. Сначала выполните sudo traxio update v1.0.27"
  exit 1
fi

cp "${INSTALL_DIR}/deploy/traxio-updater-agent.py" "${AGENT_DEST}"
chmod 750 "${AGENT_DEST}"

# Detect Docker bridge gateway IP so agent is reachable from traxio_backend via host.docker.internal
DOCKER_GW="$(ip -4 addr show docker0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1 | head -n1 || true)"
if [ -z "${DOCKER_GW}" ]; then
  DOCKER_GW="0.0.0.0"
fi

touch "${ENV_FILE}"
SECRET="$(grep -E '^UPDATER_SECRET=' "${ENV_FILE}" 2>/dev/null | head -n1 | cut -d= -f2- | tr -d '"' || true)"
if [ -z "${SECRET}" ]; then
  SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(24))')"
fi

sed -i '/^UPDATER_WEBHOOK_URL=/d' "${ENV_FILE}"
sed -i '/^UPDATER_SECRET=/d' "${ENV_FILE}"
{
  echo "UPDATER_WEBHOOK_URL=http://host.docker.internal:${PORT}/apply"
  echo "UPDATER_SECRET=${SECRET}"
} >> "${ENV_FILE}"

cat > "${SERVICE_FILE}" <<EOF
[Unit]
Description=TRAXIO 1-Click Host Updater Agent
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/python3 ${AGENT_DEST}
Restart=always
RestartSec=3
Environment=TRAXIO_AGENT_HOST=${DOCKER_GW}
Environment=TRAXIO_AGENT_PORT=${PORT}
Environment=TRAXIO_UPDATER_SECRET=${SECRET}
Environment=TRAXIO_CLI_PATH=/usr/local/bin/traxio
Environment=TRAXIO_APP_DIR=${INSTALL_DIR}
Environment=TRAXIO_AGENT_LOG=/var/log/traxio-updater.log

[Install]
WantedBy=multi-user.target
EOF

# Allow Docker containers to reach port 9912 on docker0 if ufw is active
if command -v ufw >/dev/null 2>&1; then
  ufw allow in on docker0 to any port "${PORT}" proto tcp >/dev/null 2>&1 || true
fi

systemctl daemon-reload
systemctl enable --now traxio-updater.service

cd "${INSTALL_DIR}"
docker compose up -d --no-deps backend

echo ""
echo "========================================================"
echo "  TRAXIO 1-Click Updater Agent установлен и запущен!"
echo "  Bind: http://${DOCKER_GW}:${PORT}"
echo "  Статус: systemctl status traxio-updater --no-pager"
echo "========================================================"
