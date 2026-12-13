# 0191. Окно и телефон: сборка Vite, стили SCSS Modules, строки i18next на одном английском, тесты Vitest

- **Статус:** Принято
- **Дата:** 2026-10-16
- **Источник:** восстановлено 2026-12-13 по коммитам 2036bfcc, aa7c859b и файлам на коммите 39027ba3: apps/desktop/package.json, apps/phone/package.json, apps/desktop/src/renderer/src/app/i18n.ts, apps/desktop/src/renderer/src/locales/, .claude/rules/renderer.md, docs/adr/0001-electron-shell.md, docs/adr/0002-monorepo-and-boundaries.md, docs/adr/0003-ipc-contract-and-state.md, docs/adr/0010-claude-code-acc-parity.md

## Контекст

ADR 0001 выбрал Electron и интерфейс на React, ADR 0002 - монорепо и запрет текста без i18n,
ADR 0003 - Zustand и React Query. Чем окно собирается, как пишутся стили, какой библиотекой идут
строки и на чём тесты, в журнал не попало: всё это стоит с первого коммита (2036bfcc).

## Варианты

Из чего выбирали, в истории не записано.

## Решение

- Окно IDE собирает electron-vite (`dev`, `build`, `preview` в `apps/desktop/package.json`),
  клиент телефона - Vite.
- Стили - SCSS Modules: у компонента файл `Name.module.scss`, значения только токенами
  (`.claude/rules/renderer.md`, строки 30 и 72).
- Строки интерфейса - i18next и react-i18next. Язык один, `en`
  (`app/i18n.ts`: `lng: 'en'`); в `locales/` лежат только `en*.json`. По комментарию в
  `i18n.ts` новый язык - это файл в `locales/` с теми же ключами и строка в `resources`.
- Тесты - Vitest. Тестам, которым нужен DOM, - happy-dom (добавлен 2026-10-20, aa7c859b).

Почему выбраны именно они, не записано.

## Факты и замеры

Замера не было.

## Последствия

- Интерфейс английский. ADR 0010 так и пишет, почему из ACC не переносятся десять языков:
  «интерфейс IDE английский».
- Новый компонент - папка с `.tsx` и `.module.scss`, строки через `t('...')`.
- Условие пересмотра не записано.
