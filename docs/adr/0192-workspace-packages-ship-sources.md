# 0192. Пакеты рабочего пространства отдают исходники TypeScript, своей сборки у них нет

- **Статус:** Принято
- **Дата:** 2026-10-16
- **Источник:** восстановлено 2026-12-13 по коммитам 2036bfcc, 5ddc8516, f052a2a0 и файлам на коммите 39027ba3: packages/*/package.json, packages/cloud-protocol/tsconfig.json, packages/voice-audio/tsconfig.json, apps/relay/package.json, apps/relay/tsconfig.json, apps/cloud/package.json, apps/cloud/tsconfig.json, apps/desktop/package.json, apps/desktop/src/main/packaging.test.ts, docs/adr/0002-monorepo-and-boundaries.md, docs/adr/0041-remote-control-ide-level.md

## Контекст

ADR 0002 завёл монорепо с дизайн-системой отдельным пакетом, но не сказал, в каком виде пакеты
отдают код. С первого коммита (2036bfcc) `packages/ui` экспортирует `./src/...` напрямую, и так
устроены все пакеты, появившиеся позже.

## Варианты

Из чего выбирали, в истории не записано.

## Решение

- Пакеты `@agentic-workstation/*` отдают исходники: `exports` ведёт в `./src/*.ts` (у `ui` - в
  `./src/components/*/*.tsx`, токены и миксины). Шага сборки у пакетов нет.
- В IDE их вшивает сборщик, поэтому в `apps/desktop` они стоят только в `devDependencies`.
  Рабочие зависимости IDE - `koffi`, `node-pty` и `semver`.
- Релей и облако запускаются `node src/index.ts` без сборки (для релея это записано и в
  ADR 0041). `erasableSyntaxOnly` стоит в `tsconfig.json` релея, облака, `cloud-protocol` и
  `voice-audio` (с 2026-11-12, 5ddc8516).

Почему пакеты без сборки, не записано.

## Факты и замеры

Правило о `devDependencies` пришло из поломки (f052a2a0, 2026-11-21): трекер положил
`cloud-protocol` в рабочие зависимости, сборщик главного процесса оставил его внешним `require`
сырого TypeScript, и собранная IDE падала при запуске окном ошибки. Поймал её `update:e2e`.

## Последствия

- Тест `packaging.test.ts` не пускает `@agentic-workstation/*` в `dependencies` IDE.
- Там, где стоит `erasableSyntaxOnly`, - только синтаксис TypeScript, который Node умеет
  стереть при запуске.
- Условие пересмотра не записано.
