#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# TRAXIO TDS — One-Click Production Installer & Updater Bootstrap
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/john-mavlonov/traxio/main/install.sh | sudo bash
# ==============================================================================

REPO="john-mavlonov/traxio"
BRANCH="${TRAXIO_BRANCH:-main}"
INSTALL_DIR="/opt/traxio"
CLI_BIN="/usr/local/bin/traxio"

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

log()  { echo -e "${BLUE}[TRAXIO]${NC} $1"; }
ok()   { echo -e "${GREEN}[OK]${NC} $1"; }
warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
err()  { echo -e "${RED}[ERROR]${NC} $1"; exit 1; }

if [ "${EUID:-$(id -u)}" -ne 0 ]; then
  err "Запустите установщик от root (sudo bash)."
fi

log "Начинаем установку TRAXIO TDS в ${INSTALL_DIR}..."

# 1. Install Docker & Compose plugin if missing
if ! command -v docker >/dev/null 2>&1; then
  log "Устанавливаем Docker..."
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker || true
  ok "Docker установлен."
else
  ok "Docker уже установлен: $(docker --version)"
fi

if ! docker compose version >/dev/null 2>&1; then
  err "Docker Compose v2 не найден. Установите docker-compose-plugin."
fi

# 2. Prepare directories
mkdir -p "${INSTALL_DIR}/deploy" "${INSTALL_DIR}/backups"
cd "${INSTALL_DIR}"

# 3. Download production compose, Caddyfile, and management CLI
RAW_BASE="https://raw.githubusercontent.com/${REPO}/${BRANCH}"
CURL_AUTH=()
if [ -n "${GITHUB_TOKEN:-}" ]; then
  CURL_AUTH=(-H "Authorization: token ${GITHUB_TOKEN}")
  log "Авторизуемся в ghcr.io с переданным GITHUB_TOKEN..."
  echo "${GITHUB_TOKEN}" | docker login ghcr.io -u "${REPO%%/*}" --password-stdin >/dev/null
  ok "Вход в ghcr.io выполнен."
fi

log "Загружаем конфигурации с GitHub (${REPO}@${BRANCH})..."
curl -fsSL "${CURL_AUTH[@]}" "${RAW_BASE}/docker-compose.prod.yml" -o "${INSTALL_DIR}/docker-compose.yml"
curl -fsSL "${CURL_AUTH[@]}" "${RAW_BASE}/deploy/Caddyfile" -o "${INSTALL_DIR}/deploy/Caddyfile"
curl -fsSL "${CURL_AUTH[@]}" "${RAW_BASE}/deploy/traxio.sh" -o "${CLI_BIN}"
chmod +x "${CLI_BIN}"
ok "CLI-утилита установлена: ${CLI_BIN}"

# 4. Generate secure .env if not present
if [ ! -f "${INSTALL_DIR}/.env" ]; then
  PG_PASS="$(openssl rand -hex 16 2>/dev/null || head -c 24 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' | head -c 24)"
  CH_PASS="$(openssl rand -hex 16 2>/dev/null || head -c 24 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' | head -c 24)"
  JWT_SEC="$(openssl rand -hex 32 2>/dev/null || head -c 48 /dev/urandom | base64 | tr -dc 'a-zA-Z0-9' | head -c 48)"
  ADM_PASS="traxio_$(openssl rand -hex 4 2>/dev/null || echo '2026')"

  cat > "${INSTALL_DIR}/.env" <<EOF
TRAXIO_VERSION=latest
POSTGRES_DB=traxio
POSTGRES_USER=traxio
POSTGRES_PASSWORD=${PG_PASS}
CLICKHOUSE_DB=traxio
CLICKHOUSE_USER=traxio
CLICKHOUSE_PASSWORD=${CH_PASS}
JWT_SECRET=${JWT_SEC}
ADMIN_LOGIN=admin
ADMIN_PASSWORD=${ADM_PASS}
GITHUB_TOKEN=${GITHUB_TOKEN:-}
EOF
  chmod 600 "${INSTALL_DIR}/.env"
  ok "Сгенерирован .env со случайными паролями."
else
  ok "Найден существующий .env — сохраняем ваши настройки."
fi

# 5. Pull images & launch
log "Загружаем Docker-образы и запускаем TRAXIO..."
docker compose pull
docker compose up -d

SERVER_IP="$(curl -fsSL --max-time 4 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
ADM_LOGIN="$(grep '^ADMIN_LOGIN=' "${INSTALL_DIR}/.env" | cut -d= -f2)"
ADM_PASS="$(grep '^ADMIN_PASSWORD=' "${INSTALL_DIR}/.env" | cut -d= -f2)"

echo ""
echo -e "${GREEN}==============================================================${NC}"
echo -e "${GREEN}  TRAXIO TDS успешно установлен и запущен!${NC}"
echo -e "${GREEN}==============================================================${NC}"
echo -e "  Публичный сайт (LinkCut):  http://${SERVER_IP}/"
echo -e "  Админ-панель TRAXIO:       http://${SERVER_IP}/admin"
echo -e "  Логин:                     ${ADM_LOGIN}"
echo -e "  Пароль:                    ${ADM_PASS}"
echo ""
echo -e "  Управление одной командой:"
echo -e "    ${BLUE}sudo traxio${NC}                  — интерактивное меню"
echo -e "    ${BLUE}sudo traxio update${NC}           — обновить до последней версии (+ автобэкап БД)"
echo -e "    ${BLUE}sudo traxio update v1.1.0${NC}    — обновить до конкретной версии"
echo -e "    ${BLUE}sudo traxio rollback v1.0.0${NC}  — откатиться на предыдущую версию"
echo -e "    ${BLUE}sudo traxio backup${NC}           — создать резервную копию PostgreSQL"
echo -e "${GREEN}==============================================================${NC}"
