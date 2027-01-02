---
paths:
  - 'apps/desktop/src/main/project-harness/**'
  - 'apps/desktop/src/main/claude/isolation/**'
  - 'apps/desktop/src/main/codex/isolation/**'
  - 'apps/desktop/src/main/providers/**'
  - 'apps/desktop/src/main/harness/**'
  - 'apps/desktop/src/main/claude/conversation/spawn.ts'
  - 'apps/desktop/src/main/codex/codex-service.ts'
  - 'apps/desktop/src/shared/project-harness.ts'
  - 'apps/desktop/src/renderer/src/features/harness/**'
---

# Проект «только проектный харнес» (ADR 0319)

- **Запуск либо без личного уровня, либо отказ.** Тихого возврата к полному нет: сбой записи настроек,
  чтения MCP или чистки журнала - `HarnessRefusal` с кодом (`orRefuse`). Не глотать его в `catch` и не
  подставлять `null`. Битая `projects.json` - отказ всем проектам, а не «выключено».
- **Каждый путь запуска называет проект.** Чат и прогон - `ClaudeIsolation.prepare` или
  `CodexIsolation.open`, разовый вопрос - поле `projectPath` у `AskOnce` (вопрос IDE ни о каком проекте -
  `null`). Сам решать по `cwd` нельзя: у очереди и копии папка другая, исходный проект находит
  `ProjectHarness.policyOf`.
- **Новый провайдер** по умолчанию в таком проекте выключен (`holdsProjectHarness`). Включать - только после
  прогона меток.
- **Меняет настройку только человек** - канал `harness:setProjectOnly`, и только пока ИИ не держит экран
  (`isActing`). Инструмента ИИ не заводить.
- **Подтверждений в таком проекте нет** (ADR 0321): ни у `HARNESS.md`, ни у хуков Codex - не возвращать. Хукам
  доверяет IDE, записью `hooks.state` в чистый профиль перед каждым ходом (`IsolatedCodexServer.trustHooks`); ключ
  `--dangerously-bypass-hook-trust` app-server молча пропускает.
- **Хуки Codex на карточке - по скриптам** (ADR 0320): условие - именами инструментов, само правило - в подсказке.
- **Слои настроек Claude, которые IDE читает сама** (режим по умолчанию, команды «/», копии для отката), - через
  `settings/setting-layers.ts`, а не своим чтением `~/.claude/settings.json`.
- **Флагов мало: личное лежит и в журнале разговора.** Claude Code хранит вложения и запросы к API, Codex -
  `developer`-сообщения. Списки оставляемого - `transcript-context.ts` и `rollout-context.ts`: незнакомое
  вычищается. В журнале Codex длина строки не меняется: форки ссылаются на него байтовым смещением.
- **Вход Codex в чистом профиле не хранится.** Ни копии, ни ссылки на `auth.json`: Codex заменяет файл целиком и
  настоящий вход устаревает. Токен отдаёт `codex-tokens.ts`, обновляет его только обычный профиль.
- **Открытый разговор не трогать посреди хода.** Перемена настройки перезапускает процессы после хода
  (`restartIn`), строка в ленте - `harness-changed`.
- **Вид Harness говорит правду:** отрезанное помечается `project-only` или `provider-off` одним правилом
  (`harness/scan/project-only.ts`) для всех провайдеров, а не в каждом адаптере.
- **Поменял здесь что-то или вышла новая версия CLI** - прогон меток на настоящих Claude Code и Codex во
  временном доме, без сети и без входов человека: из `apps/desktop`
  `AGENTIC_WORKSTATION_HARNESS_LIVE=1 npx vitest run src/main/project-harness/harness-marks.live.test.ts`.
