# TRAXIO — Production TDS Tracker

Высоконагруженный TDS-трекер с клоакингом, локальными ZIP-лендингами, аналитикой на ClickHouse и автоматическим SSL (Caddy On-Demand TLS).

## Стек
- **Click & Cloaking Engine + Admin API:** Go 1.23 (`backend/`)
- **OLTP (конфиги, кампании, потоки, словари):** PostgreSQL 16
- **OLAP (клики, конверсии, 55+ метрик, отчёты):** ClickHouse 24
- **Кэш уникальности и капов:** Redis 7
- **Auto-SSL для доменов:** Caddy 2 (On-Demand TLS)
- **Админ-панель:** React + TypeScript + Tailwind CSS (`frontend/`)

## Быстрый запуск (Production)

1. Скопируйте `.env.example` в `.env` и поменяйте пароли и `JWT_SECRET`:
   ```bash
   cp .env.example .env
   ```
2. Поднимите весь стек одной командой:
   ```bash
   docker compose up -d --build
   ```
3. Откройте админку: `http://localhost` (или ваш IP/домен).
   - Логин по умолчанию: `admin`
   - Пароль по умолчанию: `admin123`

## Базы GeoIP (опционально, для максимальной точности)
Положите файлы MaxMind `GeoLite2-City.mmdb` и `GeoLite2-ASN.mmdb` в volume `/app/storage/geoip/` (без них трекер работает через заголовки `CF-IPCountry` / встроенную базу дата-центров + `__unknown__`).

## Основные эндпоинты движка
- Трекинг-ссылка кампании: `https://<домен>/t/<alias>` (или `https://<припаркованный-домен>/<alias>`)
- Входящий S2S Postback: `https://<домен>/postback?subid={subid}&status=sale&payout=42&tid=123`
- PHP-клиент API: `GET /api/click?token=<campaign_token>`
- Live Logs SSE: `GET /api/logs/stream?token=<jwt>`
