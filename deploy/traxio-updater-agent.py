#!/usr/bin/env python3
"""
TRAXIO Host Updater Webhook Agent (zero external dependencies, stdlib Python 3).
Listens ONLY on the local Docker bridge / host-gateway address (never public internet),
verifies X-Traxio-Updater-Secret with constant-time HMAC comparison, validates tag/action,
and asynchronously executes `/usr/local/bin/traxio update|rollback <tag>` with live logs.
"""

import hmac
import json
import os
import re
import subprocess
import sys
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BIND_HOST = os.environ.get("TRAXIO_AGENT_HOST", "172.17.0.1")
BIND_PORT = int(os.environ.get("TRAXIO_AGENT_PORT", "9912"))
SECRET = os.environ.get("TRAXIO_UPDATER_SECRET", "").strip()
TRAXIO_CLI = os.environ.get("TRAXIO_CLI_PATH", "/usr/local/bin/traxio")
APP_DIR = os.environ.get("TRAXIO_APP_DIR", "/opt/traxio-src")
LOG_FILE = os.environ.get("TRAXIO_AGENT_LOG", "/var/log/traxio-updater.log")

SAFE_TAG_RE = re.compile(r"^[a-zA-Z0-9._/\-]{1,64}$")
ANSI_RE = re.compile(r"\x1b\[[0-9;]*[a-zA-Z]")

LOCK = threading.Lock()
RUN_LOG = deque(maxlen=120)
STATE = {
    "running": False,
    "action": None,
    "tag": None,
    "startedAt": None,
    "finishedAt": None,
    "exitCode": None,
}


def append_line(line: str) -> None:
    clean = ANSI_RE.sub("", line).rstrip("\r\n")
    if not clean:
        return
    with LOCK:
        RUN_LOG.append(clean)


def run_traxio_async(action: str, tag: str) -> None:
    env = os.environ.copy()
    env["HOME"] = "/root"
    env["PATH"] = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
    env["GIT_TERMINAL_PROMPT"] = "0"

    header = f"=== [{time.strftime('%Y-%m-%d %H:%M:%S UTC', time.gmtime())}] traxio {action} {tag} ==="
    append_line(header)

    exit_code = -1
    try:
        os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)
        with open(LOG_FILE, "a", encoding="utf-8") as logf:
            logf.write("\n" + header + "\n")
            logf.flush()

            proc = subprocess.Popen(
                [TRAXIO_CLI, action, tag],
                cwd=APP_DIR if os.path.isdir(APP_DIR) else None,
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
            )
            assert proc.stdout is not None
            for raw_line in proc.stdout:
                logf.write(raw_line)
                logf.flush()
                append_line(raw_line)

            exit_code = proc.wait(timeout=600)
            footer = f"=== Завершено с кодом {exit_code} ==="
            logf.write(footer + "\n")
            logf.flush()
            append_line(footer)
    except Exception as exc:
        err_line = f"[AGENT ERROR] {exc}"
        append_line(err_line)
        try:
            with open(LOG_FILE, "a", encoding="utf-8") as logf:
                logf.write(err_line + "\n")
        except Exception:
            pass
    finally:
        with LOCK:
            STATE["exitCode"] = exit_code
            STATE["finishedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
            STATE["running"] = False


class UpdaterHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        sys.stdout.write(f"[traxio-agent] {self.address_string()} - {fmt % args}\n")
        sys.stdout.flush()

    def _send_json(self, status: int, body: dict) -> None:
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _check_auth(self) -> bool:
        if not SECRET:
            return False
        provided = self.headers.get("X-Traxio-Updater-Secret", "").strip()
        return hmac.compare_digest(provided, SECRET)

    def do_GET(self) -> None:
        path = self.path.rstrip("/")
        if path == "/health":
            with LOCK:
                self._send_json(200, {
                    "status": "ok",
                    "running": STATE["running"],
                    "last_tag": STATE["tag"],
                    "last_exit_code": STATE["exitCode"],
                })
            return

        if path not in ("/status", ""):
            self._send_json(404, {"error": "not found"})
            return
        if not self._check_auth():
            self._send_json(403, {"error": "invalid updater secret"})
            return
        with LOCK:
            snapshot = dict(STATE)
            lines = list(RUN_LOG)
            snapshot["logs"] = lines
            snapshot["logLines"] = lines
            snapshot["online"] = True
            snapshot["connected"] = True
        self._send_json(200, snapshot)

    def do_POST(self) -> None:
        if self.path.rstrip("/") not in ("/apply", ""):
            self._send_json(404, {"error": "not found"})
            return
        if not self._check_auth():
            self._send_json(401, {"error": "unauthorized"})
            return

        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0 or length > 8192:
            self._send_json(400, {"error": "invalid content length"})
            return

        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self._send_json(400, {"error": "invalid json"})
            return

        action = str(body.get("action", "update")).strip().lower()
        tag = str(body.get("tag", "")).strip()
        if action not in ("update", "rollback"):
            self._send_json(400, {"error": "invalid action"})
            return
        if not SAFE_TAG_RE.match(tag) or ".." in tag or tag.startswith("-"):
            self._send_json(400, {"error": "invalid tag format"})
            return

        with LOCK:
            if STATE["running"]:
                self._send_json(409, {
                    "error": f"Обновление уже выполняется ({STATE['action']} {STATE['tag']}). Дождитесь завершения.",
                    "state": dict(STATE),
                })
                return
            RUN_LOG.clear()
            STATE["running"] = True
            STATE["action"] = action
            STATE["tag"] = tag
            STATE["startedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
            STATE["finishedAt"] = None
            STATE["exitCode"] = None

        t = threading.Thread(target=run_traxio_async, args=(action, tag), daemon=True)
        t.start()
        self._send_json(202, {"ok": True, "action": action, "tag": tag})


def main() -> None:
    if not SECRET:
        sys.stderr.write("ERROR: TRAXIO_UPDATER_SECRET env var is required\n")
        sys.exit(1)
    server = ThreadingHTTPServer((BIND_HOST, BIND_PORT), UpdaterHandler)
    sys.stdout.write(f"[traxio-agent] Listening on http://{BIND_HOST}:{BIND_PORT}\n")
    sys.stdout.flush()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
