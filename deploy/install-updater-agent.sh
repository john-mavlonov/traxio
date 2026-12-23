#!/usr/bin/env bash
set -euo pipefail

# TRAXIO 1-Click Browser Updater Agent Installer
# Installs systemd service `traxio-updater.service` listening ONLY on the local Docker bridge (port 9912),
# never exposed to the public internet, with UFW rule allowing 172.16.0.0/12 -> gateway:9912 and
# automatic connectivity self-check from inside the `traxio_backend` container.

INSTALL_DIR="${TRAXIO_APP_DIR:-/opt/traxio-src}"
if [ ! -d "${INSTALL_DIR}" ] && [ -d "/opt/traxio" ]; then
  INSTALL_DIR="/opt/traxio"
fi
AGENT_DEST="/usr/local/bin/traxio-updater-agent.py"
CLI_DEST="/usr/local/bin/traxio"
SERVICE_FILE="/etc/systemd/system/traxio-updater.service"
ENV_FILE="${INSTALL_DIR}/.env"
PORT="9912"

if [ "$(id -u)" -ne 0 ]; then
  echo "Запустите с sudo: sudo bash $0"
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Ошибка: требуется python3 (apt install -y python3)"
  exit 1
fi

if [ ! -f "${INSTALL_DIR}/deploy/traxio-updater-agent.py" ]; then
  echo "Файл ${INSTALL_DIR}/deploy/traxio-updater-agent.py не найден. Сначала обновите репозиторий."
  exit 1
fi

cp "${INSTALL_DIR}/deploy/traxio-updater-agent.py" "${AGENT_DEST}"
chmod 750 "${AGENT_DEST}"

if [ -f "${INSTALL_DIR}/deploy/traxio.sh" ]; then
  cp "${INSTALL_DIR}/deploy/traxio.sh" "${CLI_DEST}"
  chmod +x "${CLI_DEST}"
fi

git config --global --add safe.directory "${INSTALL_DIR}" >/dev/null 2>&1 || true

# Detect Docker bridge gateway IP so agent is reachable from traxio_backend via host.docker.internal (NOT public internet)
DOCKER_GW="$(ip -4 addr show docker0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1 | head -n1 || true)"
if [ -z "${DOCKER_GW}" ]; then
  DOCKER_GW="$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}' 2>/dev/null || echo '172.17.0.1')"
fi

touch "${ENV_FILE}"
SECRET="$(grep -E '^UPDATER_SECRET=' "${ENV_FILE}" 2>/dev/null | head -n1 | cut -d= -f2- | tr -d '"\r' || true)"
if [ -z "${SECRET}" ]; then
  SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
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
Requires=docker.service

[Service]
Type=simple
User=root
WorkingDirectory=${INSTALL_DIR}
ExecStart=/usr/bin/python3 ${AGENT_DEST}
Restart=always
RestartSec=3
Environment=HOME=/root
Environment=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
Environment=GIT_TERMINAL_PROMPT=0
Environment=TRAXIO_AGENT_HOST=${DOCKER_GW}
Environment=TRAXIO_AGENT_PORT=${PORT}
Environment=TRAXIO_UPDATER_SECRET=${SECRET}
Environment=TRAXIO_CLI_PATH=${CLI_DEST}
Environment=TRAXIO_APP_DIR=${INSTALL_DIR}
Environment=TRAXIO_AGENT_LOG=/var/log/traxio-updater.log

[Install]
WantedBy=multi-user.target
EOF

# Allow ALL Docker Compose bridge networks (172.16.0.0/12 -> gateway:9912) if UFW is active (never opens public interface)
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -qi "Status: active"; then
  ufw allow from 172.16.0.0/12 to "${DOCKER_GW}" port "${PORT}" proto tcp >/dev/null 2>&1 || true
fi

systemctl daemon-reload
systemctl enable --now traxio-updater.service
systemctl restart traxio-updater.service

cd "${INSTALL_DIR}"
docker compose up -d --no-deps --no-build backend

# Self-verify connectivity from inside traxio_backend -> host.docker.internal:9912/health
sleep 2
echo ""
if docker exec traxio_backend wget -qO- -T 3 "http://host.docker.internal:${PORT}/health" >/dev/null 2>&1; then
  echo "========================================================"
  echo "  [OK] TRAXIO 1-Click Updater Agent запущен и проверен!"
  echo "  Связь traxio_backend -> ${DOCKER_GW}:${PORT} подтверждена."
  echo "  Обновления в 1 клик из браузера теперь активны!"
  echo "========================================================"
else
  echo "========================================================"
  echo "  [WARN] Агент запущен на ${DOCKER_GW}:${PORT}, но контейнер"
  echo "  traxio_backend не смог достучаться до /health."
  echo "  Проверьте локальный firewall для 172.16.0.0/12 -> ${DOCKER_GW}:${PORT}"
  echo "  Статус сервиса: systemctl status traxio-updater --no-pager"
  echo "========================================================"
fi
