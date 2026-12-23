#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# TRAXIO TDS — Management CLI (Update / Rollback / Backup / Restore / Logs)
# Installed to /usr/local/bin/traxio
# ==============================================================================

INSTALL_DIR="/opt/traxio"
if [ -d "/opt/traxio-src/.git" ]; then
  INSTALL_DIR="/opt/traxio-src"
fi
BACKUP_DIR="${INSTALL_DIR}/backups"
ENV_FILE="${INSTALL_DIR}/.env"
REPO="john-mavlonov/traxio"
MAX_BACKUPS=5

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

log()  { echo -e "${BLUE}[TRAXIO]${NC} $1"; }
ok()   { echo -e "${GREEN}[OK]${NC} $1"; }
warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
err()  { echo -e "${RED}[ERROR]${NC} $1"; exit 1; }

require_root() {
  if [ "${EUID:-$(id -u)}" -ne 0 ]; then
    err "Запустите команду с sudo: sudo traxio $*"
  fi
}

load_env() {
  [ -d "${INSTALL_DIR}" ] || err "Директория ${INSTALL_DIR} не найдена."
  if [ -f "${ENV_FILE}" ]; then
    # shellcheck disable=SC1090
    source "${ENV_FILE}"
  fi
  cd "${INSTALL_DIR}"
}

set_env_version() {
  local ver="$1"
  if grep -q '^TRAXIO_VERSION=' "${ENV_FILE}"; then
    sed -i "s/^TRAXIO_VERSION=.*/TRAXIO_VERSION=${ver}/" "${ENV_FILE}"
  else
    echo "TRAXIO_VERSION=${ver}" >> "${ENV_FILE}"
  fi
}

cmd_backup() {
  load_env
  mkdir -p "${BACKUP_DIR}"
  local label="${1:-manual}"
  local ts
  ts="$(date +%Y%m%d_%H%M%S)"
  local file="${BACKUP_DIR}/pg_${label}_${ts}.sql.gz"

  log "Создаём бэкап PostgreSQL → ${file}..."
  docker exec traxio_postgres pg_dump -U "${POSTGRES_USER:-traxio}" "${POSTGRES_DB:-traxio}" | gzip > "${file}"
  ok "Бэкап сохранён: ${file} ($(du -h "${file}" | awk '{print $1}'))"

  # Prune old backups (keep latest MAX_BACKUPS)
  (ls -1t "${BACKUP_DIR}"/pg_*.sql.gz 2>/dev/null | tail -n +"$((MAX_BACKUPS + 1))" | xargs -r rm -f) || true
}

cmd_restore() {
  load_env
  local file="${1:-}"
  if [ -z "${file}" ]; then
    echo "Доступные бэкапы:"
    ls -1t "${BACKUP_DIR}"/pg_*.sql.gz 2>/dev/null || echo "  (бэкапов нет)"
    err "Укажите файл: sudo traxio restore /opt/traxio/backups/<file>.sql.gz"
  fi
  [ -f "${file}" ] || err "Файл не найден: ${file}"

  warn "Восстанавливаем PostgreSQL из ${file}..."
  gunzip -c "${file}" | docker exec -i traxio_postgres psql -U "${POSTGRES_USER:-traxio}" -d "${POSTGRES_DB:-traxio}"
  docker compose restart backend
  ok "База данных восстановлена и backend перезапущен."
}

fetch_latest_tag() {
  local auth=()
  if [ -n "${GITHUB_TOKEN:-}" ]; then
    auth=(-H "Authorization: token ${GITHUB_TOKEN}")
  fi
  curl -fsSL "${auth[@]}" "https://api.github.com/repos/${REPO}/releases/latest" 2>/dev/null \
    | grep '"tag_name":' | head -n 1 | sed -E 's/.*"([^"]+)".*/\1/' || echo "latest"
}

cmd_update() {
  load_env
  local target="${1:-}"
  if [ -z "${target}" ]; then
    target="$(fetch_latest_tag)"
    log "Последний релиз на GitHub: ${target}"
  fi

  local prev="${TRAXIO_VERSION:-latest}"
  log "Текущая версия: ${prev} → Целевая версия: ${target}"

  # Always create DB backup before updating
  cmd_backup "before_${target}"

  # Source-based install (/opt/traxio-src with .git)
  if [ -d "${INSTALL_DIR}/.git" ]; then
    git config --global --add safe.directory "${INSTALL_DIR}" >/dev/null 2>&1 || true
    export GIT_TERMINAL_PROMPT=0
    log "Обновляем исходники из Git (${target})..."
    git fetch --all --tags --prune </dev/null
    if [ -n "$(git status --porcelain)" ]; then
      warn "Обнаружены локальные изменения — сохраняю в git stash..."
      git stash push -u -m "traxio-auto-stash-$(date -u +%Y%m%d-%H%M%S)" >/dev/null 2>&1 || true
    fi
    if [ "${target}" = "latest" ]; then
      git checkout -f main
      git pull --ff-only origin main || git reset --hard origin/main
    elif git rev-parse -q --verify "refs/tags/${target}" >/dev/null 2>&1; then
      git checkout -f "tags/${target}"
    elif git rev-parse -q --verify "refs/remotes/origin/${target}" >/dev/null 2>&1; then
      git checkout -B "${target}" "origin/${target}"
    else
      git checkout -f "${target}"
    fi
    set_env_version "${target}"
    log "Пересобираем и перезапускаем backend, frontend и caddy..."
    docker compose build --build-arg "APP_VERSION=${target}" backend frontend
    docker compose up -d --no-deps backend frontend
    docker compose up -d --force-recreate --no-deps caddy || true
    if [ -f "${INSTALL_DIR}/deploy/traxio.sh" ]; then
      cp "${INSTALL_DIR}/deploy/traxio.sh" /usr/local/bin/traxio.tmp
      chmod +x /usr/local/bin/traxio.tmp
      mv -f /usr/local/bin/traxio.tmp /usr/local/bin/traxio
    fi
    if [ -f /etc/systemd/system/traxio-updater.service ] && [ -f "${INSTALL_DIR}/deploy/traxio-updater-agent.py" ]; then
      cp "${INSTALL_DIR}/deploy/traxio-updater-agent.py" /usr/local/bin/traxio-updater-agent.py
      chmod 750 /usr/local/bin/traxio-updater-agent.py
      nohup bash -c 'sleep 3; systemctl daemon-reload; systemctl restart traxio-updater.service' >/dev/null 2>&1 &
    fi
    ok "TRAXIO успешно обновлён до версии ${target}!"
    echo -e "  Для отката выполните: ${YELLOW}sudo traxio rollback ${prev}${NC}"
    return
  fi

  # GHCR image-based install
  set_env_version "${target}"
  log "Скачиваем образы версии ${target}..."
  if ! docker compose pull backend frontend; then
    warn "Не удалось скачать версию ${target}, возвращаем ${prev}..."
    set_env_version "${prev}"
    err "Обновление отменено."
  fi

  log "Перезапускаем сервисы (простой ~2 сек)..."
  docker compose up -d --no-deps backend frontend caddy
  ok "TRAXIO успешно обновлён до версии ${target}!"
  echo -e "  Для отката выполните: ${YELLOW}sudo traxio rollback ${prev}${NC}"
}

cmd_rollback() {
  load_env
  local target="${1:-}"
  if [ -z "${target}" ]; then
    echo "Последние релизы на GitHub:"
    curl -fsSL "https://api.github.com/repos/${REPO}/releases?per_page=8" 2>/dev/null \
      | grep '"tag_name":' | sed -E 's/.*"([^"]+)".*/  - \1/' || true
    err "Укажите тег для отката: sudo traxio rollback v1.0.0"
  fi

  log "Откатываем TRAXIO на версию ${target}..."
  if [ -d "${INSTALL_DIR}/.git" ]; then
    git config --global --add safe.directory "${INSTALL_DIR}" >/dev/null 2>&1 || true
    export GIT_TERMINAL_PROMPT=0
    git fetch --all --tags --prune </dev/null
    if [ -n "$(git status --porcelain)" ]; then
      git stash push -u -m "traxio-auto-stash-$(date -u +%Y%m%d-%H%M%S)" >/dev/null 2>&1 || true
    fi
    git checkout -f "${target}"
    set_env_version "${target}"
    docker compose build --build-arg "APP_VERSION=${target}" backend frontend
    docker compose up -d --no-deps backend frontend
    docker compose up -d --force-recreate --no-deps caddy || true
  else
    set_env_version "${target}"
    docker compose pull backend frontend
    docker compose up -d --no-deps backend frontend
  fi
  ok "Откат на версию ${target} выполнен!"
  echo ""
  echo "Если нужно также откатить базу PostgreSQL, выберите бэкап:"
  ls -1t "${BACKUP_DIR}"/pg_*.sql.gz 2>/dev/null | head -n 5 || echo "  (бэкапов нет)"
  echo "Команда восстановления: sudo traxio restore <путь_к_файлу>"
}

cmd_install_agent() {
  load_env
  if [ ! -f "${INSTALL_DIR}/deploy/install-updater-agent.sh" ]; then
    err "Скрипт ${INSTALL_DIR}/deploy/install-updater-agent.sh не найден."
  fi
  bash "${INSTALL_DIR}/deploy/install-updater-agent.sh"
}

cmd_status() {
  load_env
  echo -e "${BLUE}TRAXIO версия:${NC} ${TRAXIO_VERSION:-latest}"
  docker compose ps
}

cmd_logs() {
  load_env
  local svc="${1:-backend}"
  docker compose logs -f --tail=100 "${svc}"
}

show_menu() {
  load_env
  echo ""
  echo -e "${BLUE}=== TRAXIO TDS — Меню управления (${TRAXIO_VERSION:-latest}) ===${NC}"
  echo "  1) Обновить до последней версии (с автобэкапом БД)"
  echo "  2) Обновить / переключиться на конкретный тег (vX.Y.Z)"
  echo "  3) Откатиться на предыдущую версию"
  echo "  4) Создать бэкап PostgreSQL"
  echo "  5) Восстановить бэкап PostgreSQL"
  echo "  6) Статус контейнеров"
  echo "  7) Логи backend"
  echo "  0) Выход"
  echo ""
  read -rp "Выберите действие [0-7]: " choice
  case "${choice}" in
    1) cmd_update ;;
    2) read -rp "Введите тег (например v1.1.0): " t; cmd_update "${t}" ;;
    3) read -rp "Введите тег для отката (например v1.0.0): " t; cmd_rollback "${t}" ;;
    4) cmd_backup "manual" ;;
    5)
      ls -1t "${BACKUP_DIR}"/pg_*.sql.gz 2>/dev/null || true
      read -rp "Введите полный путь к файлу бэкапа: " f
      cmd_restore "${f}"
      ;;
    6) cmd_status ;;
    7) cmd_logs backend ;;
    0) exit 0 ;;
    *) warn "Неверный выбор" ;;
  esac
}

ACTION="${1:-menu}"
shift || true

case "${ACTION}" in
  update)        require_root "$@"; cmd_update "$@" ;;
  rollback)      require_root "$@"; cmd_rollback "$@" ;;
  install-agent) require_root "$@"; cmd_install_agent ;;
  backup)        require_root "$@"; cmd_backup "$@" ;;
  restore)       require_root "$@"; cmd_restore "$@" ;;
  status)        cmd_status ;;
  logs)          cmd_logs "$@" ;;
  restart)       require_root "$@"; load_env; docker compose restart backend frontend caddy; ok "Перезапущено." ;;
  menu)          require_root; show_menu ;;
  *)
    echo "Использование: sudo traxio {update [tag]|rollback <tag>|install-agent|backup|restore <file>|status|logs [svc]|restart}"
    exit 1
    ;;
esac
