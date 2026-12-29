#!/usr/bin/env bash
#
# Окно IDE для проверки агентом - отдельная копия со своим профилем, которая не
# мешает ни dev, ни установленной IDE человека и не трогает их состояние.
#
#   bash apps/desktop/scripts/agent-window.sh start [папка-проекта ...]
#   node apps/desktop/scripts/cdp.mjs screenshot .screenshots/<что>.png
#   bash apps/desktop/scripts/agent-window.sh stop
#
# start собирает текущий код в ~/.agentic-workstation-agent, открывает в окне переданные
# папки как проекты (первая - активная) и ждёт порт отладки 5316. stop гасит окно и
# удаляет папку целиком. Изменил код - stop и снова start.
#
# Свои флаги Chromium копии - в AGENTIC_WORKSTATION_AGENT_ARGS через пробел. Например, микрофон
# из файла для голосового звонка (ADR 0104): --disable-features=AudioServiceSandbox
# --use-fake-ui-for-media-stream --use-fake-device-for-media-stream
# --use-file-for-fake-audio-capture=/путь/речь.wav%noloop (без снятия песочницы звука файл не
# читается).

set -euo pipefail

DESKTOP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
# Вторая копия рядом с первой (две IDE говорят друг с другом, ADR 0309): AGENTIC_WORKSTATION_AGENT_COPY=2 -
# своя папка и порт 5324; cdp.mjs ходит к ней с AGENTIC_WORKSTATION_CDP_PORT=5324.
COPY="${AGENTIC_WORKSTATION_AGENT_COPY:-1}"
WORK_DIR="$HOME/.agentic-workstation-agent$([ "$COPY" = 2 ] && echo -2 || true)"
CDP_PORT=$([ "$COPY" = 2 ] && echo 5324 || echo 5316)
# Вход в IDE снаружи (ADR 0090) - свой порт копии: 4462 у dev человека, 4461 у установленной IDE.
OUTSIDE_PORT="${AGENTIC_WORKSTATION_OUTSIDE_PORT:-$([ "$COPY" = 2 ] && echo 4473 || echo 4472)}"
ASIDE=$([ "${AGENTIC_WORKSTATION_AGENT_VISIBLE:-}" = 1 ] && echo 1 || echo hidden)

stop() {
  # Со слешем: папка первой копии - начало имени второй.
  pkill -f "$WORK_DIR/out" 2>/dev/null || true
  for _ in $(seq 1 25); do
    pgrep -f "$WORK_DIR/out" >/dev/null || break
    sleep 0.2
  done
  # Не вышла сама (висит на системном окне, зависла) - насильно: иначе она осталась бы на экране
  # человека, а скрипт сказал бы «погашено».
  if pgrep -f "$WORK_DIR/out" >/dev/null; then
    pkill -9 -f "$WORK_DIR/" 2>/dev/null || true
    sleep 0.5
  fi
  rm -rf "$WORK_DIR"
}

start() {
  if lsof -nP -iTCP:"$CDP_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Порт $CDP_PORT занят - окно уже запущено? Сначала stop." >&2
    exit 1
  fi

  stop
  mkdir -p "$WORK_DIR/profile/user-data"

  cd "$DESKTOP_DIR"
  # VITE_SHOWCASE=1 - в копии есть витрина дизайн-системы (действие в поиске везде),
  # как в dev. Релизная сборка флага не получает, и витрины в ней нет.
  VITE_SHOWCASE=1 pnpm exec electron-vite build --outDir "$WORK_DIR/out" >"$WORK_DIR/build.log" 2>&1 ||
    { echo "Сборка упала: $WORK_DIR/build.log" >&2; exit 1; }

  # Вне репозитория рантайм-зависимости главного процесса не находятся сами.
  ln -s "$DESKTOP_DIR/node_modules" "$WORK_DIR/out/node_modules"
  sed 's|"main": "./out/main/index.js"|"main": "./main/index.js"|' package.json \
    >"$WORK_DIR/out/package.json"

  node -e '
    const [file, ...roots] = process.argv.slice(1)
    const projects = roots.map((rootPath, index) => ({
      id: `p${index + 1}`,
      name: require("node:path").basename(rootPath),
      rootPath: require("node:path").resolve(rootPath),
    }))
    require("node:fs").writeFileSync(file, JSON.stringify({ projects, activeProjectId: projects[0]?.id ?? null }))
  ' "$WORK_DIR/profile/user-data/workspace.json" "$@"

  # Окно копии встаёт сбоку (AGENTIC_WORKSTATION_WINDOW_ASIDE): на мониторе, где нет курсора
  # человека, сначала на встроенном экране ноутбука, и без фокуса - проверки агента не
  # выскакивают поверх его работы. Там оно видно, и кадры идут. Монитор один - копия встаёт за
  # окнами человека, а закрытое окно Chromium не рисует: кадры стоят, страница считает себя
  # скрытой, и всё, что ждёт кадра (показ разницы, покадровые замеры), молчит. Против этого -
  # флаг ниже, а снимок экрана через CDP рисует кадр сам.
  # По умолчанию окна не видно вовсе (ASIDE=hidden, просьба владельца 2026-12-29). Нужна настоящая
  # мышь или снимок окна Shotter - AGENTIC_WORKSTATION_AGENT_VISIBLE=1.
  AGENTIC_WORKSTATION_PROFILE_DIR="$WORK_DIR/profile" AGENTIC_WORKSTATION_CDP_PORT="$CDP_PORT" \
    AGENTIC_WORKSTATION_OUTSIDE_PORT="$OUTSIDE_PORT" AGENTIC_WORKSTATION_WINDOW_ASIDE="$ASIDE" \
    nohup ./node_modules/electron/dist/Electron.app/Contents/MacOS/Electron "$WORK_DIR/out" \
    --disable-backgrounding-occluded-windows ${AGENTIC_WORKSTATION_AGENT_ARGS:-} >"$WORK_DIR/app.log" 2>&1 &

  for _ in $(seq 1 60); do
    curl -s "http://127.0.0.1:$CDP_PORT/json" >/dev/null 2>&1 && { sleep 2; echo "Окно готово, порт $CDP_PORT"; return; }
    sleep 0.5
  done

  echo "Окно не поднялось, журнал: $WORK_DIR/app.log" >&2
  exit 1
}

case "${1:-}" in
  start) shift; start "$@" ;;
  stop) stop; echo "Окно погашено, $WORK_DIR удалена" ;;
  *) echo "Команды: start [папка-проекта ...] | stop" >&2; exit 1 ;;
esac
