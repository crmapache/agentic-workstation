#!/usr/bin/env bash
# Страница артефакта для публичной ссылки (ADR 0279): та же сборка artifact-kit, что внутри IDE,
# кладётся в apps/cloud/page - оттуда её отдаёт облако. Зовёт её выкладка; отдельно - для проверки
# публичных страниц на локальном облаке (pnpm --filter @agentic-workstation/cloud dev).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
KIT="$ROOT/packages/artifact-kit"
PAGE="$ROOT/apps/cloud/page"

(cd "$KIT" && pnpm exec vite build --logLevel warn)
rm -rf "$PAGE"
mkdir -p "$PAGE"
cp -R "$KIT/dist/assets" "$KIT/dist/site.html" "$PAGE/"
# Части страницы, которые есть только внутри IDE, публичной не нужны.
rm -f "$PAGE"/assets/ide-* "$PAGE"/assets/local-* "$PAGE"/assets/canvas-*
echo "страница собрана: $PAGE"
